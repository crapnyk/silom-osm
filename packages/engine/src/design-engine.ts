// Runs the stages in order: plot -> rules -> envelope -> regimes -> schemes -> checks -> report.
// Rule kinds and design forms are plugins passed in, so neither is hardcoded here.
import type { DesignError, DesignResult, Regime, RegimeId, Scheme } from '@massing/contracts';
import type { ClassBoundary } from '@massing/rules';
import { toRaiNganWah } from '@massing/geometry';
import { createDefaultRegistry, RuleKindRegistry, unitCount } from '@massing/rules';
import { SchemeChecker } from './checks/scheme-checker';
import { CompiledRules, RuleCompiler } from './compile/rule-compiler';
import { EnvelopeBuilder } from './envelope/envelope-builder';
import type { EngineInput } from './input';
import { Plot } from './plot/plot';
import { RegimePlanner, selectRegime } from './regimes/regime-planner';
import { buildRuleTable } from './report/rule-table';
import { FloorStacker, type Stack } from './schemes/floor-stacker';
import { createDefaultGenerators, type SchemeGenerator } from './schemes';
import { ENGINE_VERSION } from './version';

interface Prepared { plot: Plot; compiled: CompiledRules; highrise: ClassBoundary; planner: RegimePlanner }

/** A rules-only verdict, from DesignEngine.screen(). */
export interface ScreenResult {
  ok: true;
  plotAreaM2: number;
  widestRoadM: number;
  frontageOnWidestM: number;
  regimes: { id: RegimeId; name: string; eligible: boolean; reason: string; gfaCapM2: number | null }[];
  best: RegimeId | null;
  rulesetHash: string;
}

/** The most common upper-floor plate area (to the nearest m²); the ground floor when there is only one. */
function typicalPlate(stack: Stack): number {
  const upper = stack.floors.slice(1);
  if (!upper.length) return stack.floors[0]?.a ?? 0;
  const counts = new Map<number, number>();
  for (const f of upper) counts.set(Math.round(f.a), (counts.get(Math.round(f.a)) ?? 0) + 1);
  return [...counts].reduce((m, x) => (x[1] > m[1] ? x : m))[0];
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class DesignEngine {
  private readonly compiler: RuleCompiler;

  constructor(
    registry: RuleKindRegistry = createDefaultRegistry(),
    private readonly generators: SchemeGenerator[] = createDefaultGenerators(),
  ) {
    this.compiler = new RuleCompiler(registry);
  }

  /** Shared first stages: validate the plot, compile its rules, find the class boundaries. */
  private prepare(input: EngineInput): Prepared | DesignError {
    const plot = Plot.analyse(input);
    if (!(plot instanceof Plot)) return plot;
    const compiled = this.compiler.compile(input, plot);
    // the low/high-rise split comes only from the packs; no fallback values
    const highrise = compiled.constraints.classBoundary('highrise');
    const extraLarge = compiled.constraints.classBoundary('extra-large');
    if (!highrise || !extraLarge) {
      const missing = [!highrise && 'highrise', !extraLarge && 'extra-large'].filter(Boolean).join(' and ');
      return { ok: false, code: 'missing-rule', error: `The selected rule packs define no ${missing} threshold.` };
    }
    return { plot, compiled, highrise, planner: new RegimePlanner(plot, compiled.constraints, highrise, input.program.maxModelHeightM) };
  }

  /** Rules-only verdict for a site: which regimes are allowed and the floor area they permit. No geometry, so it is fast. */
  screen(input: EngineInput): ScreenResult | DesignError {
    const p = this.prepare(input);
    if ('ok' in p) return p;
    const regimes = p.planner.assess().map((r) => ({
      id: r.id, name: r.name, eligible: r.eligible, reason: r.reason, gfaCapM2: Number.isFinite(r.gfaCapM2) ? r.gfaCapM2 : null,
    }));
    const best = selectRegime(regimes.map((r) => ({ ...r, gfaCapM2: r.gfaCapM2 ?? Infinity })), input.regime);
    const { widestRoadM, frontageOnWidestM } = p.plot.facts;
    return { ok: true, plotAreaM2: p.plot.areaM2, widestRoadM, frontageOnWidestM, regimes, best: best?.id ?? null, rulesetHash: p.compiled.ruleset.hash };
  }

  run(input: EngineInput): DesignResult | DesignError {
    const t0 = now();
    const p = this.prepare(input);
    if ('ok' in p) return p;
    const { plot, compiled, highrise } = p;
    const c = compiled.constraints;

    const { program } = input;
    const envelope = new EnvelopeBuilder(plot, c, [highrise.value, ...c.envelopeSteps()], program.maxModelHeightM);
    const plan = p.planner.plan(envelope, input.regime);

    // Options: every form that suits each eligible regime, the selected regime first.
    const selected = plan.selected;
    const checker = new SchemeChecker(plot, compiled, envelope, highrise.value, program);
    const ordered = plan.regimes.filter((r) => r.eligible).sort((a, b) => Number(b.id === selected?.id) - Number(a.id === selected?.id));
    const schemes: Scheme[] = ordered.flatMap((regime) => {
      const high = regime.id === 'high';
      const needs = c.openSpace.map((n) => n.needM2(regime.gfaCapM2, high));
      const coverMax = Math.max(0, plot.areaM2 - Math.max(0, ...needs));
      const heightCap = Math.min(plan.heightLimit(regime.id), input.maxHeightM ?? Infinity);
      const stacker = new FloorStacker(envelope, program, heightCap, regime.gfaCapM2);
      return this.generators
        .filter((gen) => !gen.regimes || gen.regimes.includes(regime.id))
        .map((gen) => this.scheme(gen, regime, stacker.stack(gen, { program, coverMax, highRegime: high }), checker, plot, program));
    });
    const best = schemes.filter((s) => s.pass).reduce<Scheme | null>((m, s) => (!m || s.gfaM2 > m.gfaM2 ? s : m), null);

    return {
      ok: true, engineVersion: ENGINE_VERSION, rulesetHash: compiled.ruleset.hash, packs: compiled.ruleset.packs, program,
      plotAreaM2: plot.areaM2, plotThai: toRaiNganWah(plot.areaM2),
      widestRoadM: plot.facts.widestRoadM, frontageOnWidestM: plot.facts.frontageOnWidestM,
      rules: buildRuleTable(compiled.valid, plot.facts, selected, program), ignoredRules: compiled.ignored,
      regimes: plan.regimes, selectedRegime: selected?.id ?? null, schemes, recommended: best?.id ?? null, ms: Math.round(now() - t0),
    };
  }

  /** One option: a stack of floors with its figures and checklist. */
  private scheme(gen: SchemeGenerator, regime: Regime, stack: Stack, checker: SchemeChecker, plot: Plot, program: EngineInput['program']): Scheme {
    const foot = stack.floors.length ? stack.floors[0].a : 0;
    const sellable = stack.gfaM2 * program.efficiency;
    const checks = checker.check(stack, regime.id !== 'high');
    const { name, summary } = gen.label(regime.id);
    return {
      id: `${regime.id}-${gen.id}`, regime: regime.id, name, summary, generator: { id: gen.id, version: gen.version },
      floors: stack.floors.map((f) => ({ level: f.level, z0: f.z0, z1: f.z1, areaM2: f.a, polys: plot.toLonLat(f.mp) })),
      gfaM2: stack.gfaM2, heightM: stack.heightM, footprintM2: foot, openSpaceM2: plot.areaM2 - foot,
      openSpaceRatio: plot.areaM2 ? (plot.areaM2 - foot) / plot.areaM2 : 0, far: plot.areaM2 ? stack.gfaM2 / plot.areaM2 : 0,
      typicalFloorM2: typicalPlate(stack), sellableM2: sellable,
      units: unitCount(stack.gfaM2, program), checks, pass: checks.every((x) => x.pass || x.advisory),
    };
  }
}
