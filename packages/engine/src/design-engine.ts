// Runs the stages in order: plot -> rules -> envelope -> regimes -> schemes -> checks -> report.
// Rule kinds and design forms are plugins passed in, so neither is hardcoded here.
import type { DesignError, DesignResult, Scheme } from '@massing/contracts';
import { toRaiNganWah } from '@massing/geometry';
import { createDefaultRegistry, RuleKindRegistry } from '@massing/rules';
import { SchemeChecker } from './checks/scheme-checker';
import { RuleCompiler } from './compile/rule-compiler';
import { EnvelopeBuilder } from './envelope/envelope-builder';
import type { EngineInput } from './input';
import { Plot } from './plot/plot';
import { RegimePlanner } from './regimes/regime-planner';
import { buildRuleTable } from './report/rule-table';
import { FloorStacker } from './schemes/floor-stacker';
import { createDefaultGenerators, type SchemeGenerator } from './schemes';
import { ENGINE_VERSION } from './version';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class DesignEngine {
  private readonly compiler: RuleCompiler;

  constructor(
    registry: RuleKindRegistry = createDefaultRegistry(),
    private readonly generators: SchemeGenerator[] = createDefaultGenerators(),
  ) {
    this.compiler = new RuleCompiler(registry);
  }

  run(input: EngineInput): DesignResult | DesignError {
    const t0 = now();
    const plot = Plot.analyse(input);
    if (!(plot instanceof Plot)) return plot;

    const compiled = this.compiler.compile(input, plot);
    const c = compiled.constraints;
    // the low/high-rise split comes only from the packs; no fallback values
    const highrise = c.classBoundary('highrise');
    const extraLarge = c.classBoundary('extra-large');
    if (!highrise || !extraLarge) {
      const missing = [!highrise && 'highrise', !extraLarge && 'extra-large'].filter(Boolean).join(' and ');
      return { ok: false, code: 'missing-rule', error: `The selected rule packs define no ${missing} threshold.` };
    }

    const { program } = input;
    const envelope = new EnvelopeBuilder(plot, c, [highrise.value, ...c.envelopeSteps()], program.maxModelHeightM);
    const plan = new RegimePlanner(plot, c, envelope, highrise, program.maxModelHeightM).plan(input.regime);

    const schemes: Scheme[] = [];
    const selected = plan.selected;
    if (selected) {
      const high = selected.id === 'high';
      const needs = c.openSpace.map((n) => n.needM2(selected.gfaCapM2, high));
      const coverMax = Math.max(0, plot.areaM2 - Math.max(0, ...needs));
      const stacker = new FloorStacker(envelope, program, plan.heightLimit(selected.id), selected.gfaCapM2);
      const checker = new SchemeChecker(plot, compiled, envelope, highrise.value);
      for (const gen of this.generators) {
        const stack = stacker.stack(gen, { program, coverMax, highRegime: high });
        const foot = stack.floors.length ? stack.floors[0].a : 0;
        const sellable = stack.gfaM2 * program.efficiency;
        const checks = checker.check(stack, !high);
        schemes.push({
          id: gen.key, name: gen.name, generator: { id: gen.id, version: gen.version },
          floors: stack.floors.map((f) => ({ level: f.level, z0: f.z0, z1: f.z1, areaM2: f.a, polys: plot.toLonLat(f.mp) })),
          gfaM2: stack.gfaM2, heightM: stack.heightM, footprintM2: foot, openSpaceM2: plot.areaM2 - foot, sellableM2: sellable,
          units: program.unitM2 ? Math.floor(sellable / program.unitM2) : null, checks, pass: checks.every((x) => x.pass),
        });
      }
    }

    return {
      ok: true, engineVersion: ENGINE_VERSION, rulesetHash: compiled.ruleset.hash, packs: compiled.ruleset.packs, program,
      plotAreaM2: plot.areaM2, plotThai: toRaiNganWah(plot.areaM2),
      widestRoadM: plot.facts.widestRoadM, frontageOnWidestM: plot.facts.frontageOnWidestM,
      rules: buildRuleTable(compiled.valid, plot.facts, selected), ignoredRules: compiled.ignored,
      regimes: plan.regimes, selectedRegime: selected?.id ?? null, schemes, ms: Math.round(now() - t0),
    };
  }
}
