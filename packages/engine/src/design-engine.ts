// Runs the stages in order: plot -> rules -> envelope -> regimes -> schemes -> checks -> report.
// Rule kinds and design forms are plugins passed in, so neither is hardcoded here.
import type { DesignError, DesignResult, FloorPlanOption, FloorPlanSet, Footprint, FootprintPreview, LonLat, Regime, RegimeId, Scheme } from '@massing/contracts';
import type { ClassBoundary } from '@massing/rules';
import { area, difference, makeFrame, type MultiPoly, offset, toLocal, toLonLat, toRaiNganWah } from '@massing/geometry';
import { createDefaultRegistry, RuleKindRegistry, unitCount } from '@massing/rules';
import { SchemeChecker } from './checks/scheme-checker';
import { CompiledRules, RuleCompiler } from './compile/rule-compiler';
import { EnvelopeBuilder } from './envelope/envelope-builder';
import type { EngineInput } from './input';
import { Plot } from './plot/plot';
import { RegimePlanner, selectRegime } from './regimes/regime-planner';
import { buildRuleTable } from './report/rule-table';
import { SitePlanner } from './site/site-planner';
import { FloorStacker, truncateStack, type Stack } from './schemes/floor-stacker';
import { UsablePlates } from './schemes/usable-plates';
import { ClippedSlices } from './envelope/clipped-slices';
import { createDefaultGenerators, type SchemeGenerator } from './schemes';
import type { GeneratorContext } from './schemes/generator';
import { type Variant, VariantSpace } from './schemes/variant-space';
import { markTradeOffs, uniqueOptions } from './schemes/option-set';
import { ENGINE_VERSION } from './version';
import { customFootprintGenerators } from './schemes/custom-footprint';
import { FootprintBuilder } from './footprint/footprint-builder';
import { siteFrame } from './shapes/site-frame';
import { FloorPlanner } from './floorplan/floor-planner';
import type { Placement } from './shapes/shape-fitter';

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

/** Rounds of shrinking a footprint to make room for the required garden, and the smallest step per round. */
const SITE_FIT_ROUNDS = 12;
const SITE_FIT_MIN_STEP = 0.04;
const SITE_FIT_HALVINGS = 4;

/** A stable id suffix for a variant, e.g. "towerPlateM2-900_podiumFloors-4_h65". */
const variantKey = (v: Variant) => [...Object.entries(v.params).map(([k, x]) => `${k}-${x}`), ...(v.placement ? [v.placement] : []), `h${Math.round(v.heightShare * 100)}`].join('_');

/** Ground floors that differ by less than this (area in one and not the other) are the same footprint. */
const SAME_GROUND_M2 = 1;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class DesignEngine {
  private readonly compiler: RuleCompiler;

  constructor(
    registry: RuleKindRegistry = createDefaultRegistry(),
    private readonly generators: SchemeGenerator[] = createDefaultGenerators(),
    private readonly variants: VariantSpace = new VariantSpace(),
    private readonly footprints: FootprintBuilder = new FootprintBuilder(),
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

  /** Floor plans of one option of a run made with the same input: its cores, units, corridors and ground floor. */
  floorPlans(input: EngineInput, option: FloorPlanOption): FloorPlanSet | DesignError {
    const p = this.prepare(input);
    if ('ok' in p) return p;
    return new FloorPlanner(p.plot, input.program, p.compiled, input.buildingType, p.highrise.value).plan(option);
  }

  /** The designer's shapes as the engine will build them, for the map to show while drawing. */
  previewFootprint(shapes: Footprint): FootprintPreview | DesignError {
    const frame = makeFrame(shapes.flatMap((s) => s.points));
    const mp = this.footprints.build(shapes, (p) => toLocal(frame, p));
    if ('ok' in mp) return mp;
    const round = (v: number) => Math.round(v * 1e8) / 1e8;
    const polys = mp.map((poly) => poly.map((r) => r.map((p) => toLonLat(frame, p).map(round) as LonLat)));
    return { polys, areaM2: area(mp), parts: mp.length };
  }

  run(input: EngineInput): DesignResult | DesignError {
    const t0 = now();
    const p = this.prepare(input);
    if ('ok' in p) return p;
    const { plot, compiled, highrise } = p;
    const c = compiled.constraints;

    const { program } = input;
    // the designer's own footprint, when drawn, joins the forms for this run only
    let generators = this.generators;
    if (input.footprint) {
      const built = this.footprints.build(input.footprint, (p) => toLocal(plot.frame, p));
      if ('ok' in built) return built;
      const custom = customFootprintGenerators(built, program.minPlateM2);
      if (!Array.isArray(custom)) return custom;
      generators = [...custom, ...generators];
    }
    const envelope = new EnvelopeBuilder(plot, c, [highrise.value, ...c.envelopeSteps()], program.maxModelHeightM);
    const plan = p.planner.plan(envelope, input.regime);

    // Options: every form that suits each eligible regime, the selected regime first.
    const selected = plan.selected;
    const checker = new SchemeChecker(plot, compiled, envelope, highrise.value, program);
    const site = new SitePlanner(plot, program);
    const frame = siteFrame(plot);
    const plates = new UsablePlates(); // plates recur across forms, variants and fitting rounds: test each once
    const grounds = new Map<Scheme, MultiPoly>(); // each option's ground floor in the local frame, to tell shapes apart
    const optional = new Set(this.generators.filter((g) => g.optional).map((g) => g.id));
    const ordered = plan.regimes.filter((r) => r.eligible).sort((a, b) => Number(b.id === selected?.id) - Number(a.id === selected?.id));
    const explored: Scheme[] = ordered.flatMap((regime) => {
      const high = regime.id === 'high';
      const needs = c.openSpace.map((n) => n.needM2(regime.gfaCapM2, high));
      const coverMax = Math.max(0, plot.areaM2 - Math.max(0, ...needs));
      const heightCap = Math.min(plan.heightLimit(regime.id), input.maxHeightM ?? Infinity);
      // a high-rise variant's height runs from the high-rise threshold up to the form's full height; a low-rise one from the ground
      const floorM = high ? Math.min(highrise.value, heightCap) : 0;
      // ground the rules keep clear (a fire lane) is kept clear on every floor, so options comply by construction
      const reserveM = c.groundReserveM(regime.id);
      const slices = reserveM > 0 ? new ClippedSlices(envelope, offset(plot.polygon, -reserveM)) : envelope;
      const fit = (gen: SchemeGenerator, vp: typeof program, capM: number, placement?: Placement) => {
        const stacker = new FloorStacker(slices, vp, capM, regime.gfaCapM2, plates);
        const ctx = { program: vp, coverMax, plateBudgetM2: high ? Infinity : stacker.plateBudget(), highRegime: high, frame, placement };
        return this.fitSite(gen, stacker, ctx, site, reserveM, c);
      };
      return generators
        .filter((gen) => !gen.regimes || gen.regimes.includes(regime.id))
        .flatMap((gen) => {
          // high-rise: a lower variant is the full-height stack cut lower (it needs less garden, so it still fits);
          // low-rise: each height spreads the floor-area cap differently, so each is stacked on its own
          const fullHeight = new Map<string, Stack>();
          return this.variants.variants(gen, regime.id, program).map((v) => {
            const vp = { ...program, ...v.params };
            let stack: Stack;
            if (high) {
              // a share of the height this form actually reaches, above the high-rise threshold
              const key = JSON.stringify([v.params, v.placement]);
              let full = fullHeight.get(key);
              if (!full) { full = fit(gen, vp, heightCap, v.placement); fullHeight.set(key, full); }
              stack = truncateStack(full, floorM + v.heightShare * Math.max(0, full.heightM - floorM));
            } else stack = fit(gen, vp, v.heightShare * heightCap, v.placement);
            const s = this.scheme(gen, regime, v, stack, checker, site, reserveM, plot, program);
            grounds.set(s, stack.floors[0]?.mp ?? []);
            return s;
          });
        });
    });
    const sameGround = (a: Scheme, b: Scheme) => {
      const ga = grounds.get(a) ?? [], gb = grounds.get(b) ?? [];
      return area(difference(ga, gb)) + area(difference(gb, ga)) < SAME_GROUND_M2;
    };
    const listed = explored.filter((s) => s.floors.length || !optional.has(s.generator.id));
    const schemes = markTradeOffs(uniqueOptions(listed, sameGround));
    const best = schemes.filter((s) => s.pass).reduce<Scheme | null>((m, s) => (!m || s.gfaM2 > m.gfaM2 ? s : m), null);

    return {
      ok: true, engineVersion: ENGINE_VERSION, rulesetHash: compiled.ruleset.hash, packs: compiled.ruleset.packs, program,
      plotAreaM2: plot.areaM2, plotThai: toRaiNganWah(plot.areaM2),
      widestRoadM: plot.facts.widestRoadM, frontageOnWidestM: plot.facts.frontageOnWidestM,
      rules: buildRuleTable(compiled.valid, plot.facts, selected, program), ignoredRules: compiled.ignored,
      regimes: plan.regimes, selectedRegime: selected?.id ?? null, schemes, recommended: best?.id ?? null, ms: Math.round(now() - t0),
    };
  }

  /** Stacks a form, then shrinks its footprint until the site plan holds the garden the rules ask for. When a
   * shrink leaves no usable floor (thin plates on an odd plot), it tries half the step; it never trades a stack for none. */
  private fitSite(gen: SchemeGenerator, stacker: FloorStacker, ctx: GeneratorContext, site: SitePlanner, reserveM: number, c: CompiledRules['constraints']): Stack {
    let stack = stacker.stack(gen, ctx);
    for (let i = 0; i < SITE_FIT_ROUNDS && c.gardenNeeds.length && stack.floors.length; i++) {
      const shortfall = c.gardenNeedM2(stack.gfaM2) - site.plan(stack.floors[0].mp, reserveM).gardenM2;
      if (shortfall <= 1e-6) break;
      // freeing ground also moves the fire lane, so step by at least a few percent of the footprint
      const foot = stack.floors[0].a;
      let step = Math.max(shortfall, foot * SITE_FIT_MIN_STEP);
      let next: Stack | null = null;
      for (let k = 0; k < SITE_FIT_HALVINGS && !next; k++, step /= 2) {
        const tried = stacker.stack(gen, { ...ctx, coverMax: Math.max(0, foot - step) });
        if (tried.floors.length) next = tried;
      }
      // a form that ignores the cover limit (a footprint kept as drawn) cannot be shrunk: stop
      if (!next || Math.abs(next.floors[0].a - foot) < 1e-6) break;
      stack = next;
    }
    return stack;
  }

  /** One option: a stack of floors with its figures and checklist. */
  private scheme(gen: SchemeGenerator, regime: Regime, variant: Variant, stack: Stack, checker: SchemeChecker, site: SitePlanner, reserveM: number, plot: Plot, program: EngineInput['program']): Scheme {
    const foot = stack.floors.length ? stack.floors[0].a : 0;
    const sellable = stack.gfaM2 * program.efficiency;
    const ground = site.plan(stack.floors[0]?.mp ?? [], reserveM);
    const checks = checker.check(stack, regime.id !== 'high', ground);
    const { name, summary } = gen.label(regime.id);
    return {
      id: variant.base ? `${regime.id}-${gen.id}` : `${regime.id}-${gen.id}-${variantKey(variant)}`, regime: regime.id, name, summary, generator: { id: gen.id, version: gen.version, ...(gen.family ? { family: gen.family } : {}), ...(gen.shape ? { shape: gen.shape } : {}) },
      // a floor the stacker reused from the one below is sent as null: it is that floor
      floors: stack.floors.map((f, i) => ({ level: f.level, z0: f.z0, z1: f.z1, areaM2: f.a, polys: i > 0 && f.mp === stack.floors[i - 1].mp ? null : plot.toLonLat(f.mp) })),
      gfaM2: stack.gfaM2, heightM: stack.heightM, footprintM2: foot, openSpaceM2: plot.areaM2 - foot,
      openSpaceRatio: plot.areaM2 ? (plot.areaM2 - foot) / plot.areaM2 : 0, far: plot.areaM2 ? stack.gfaM2 / plot.areaM2 : 0,
      typicalFloorM2: typicalPlate(stack), sellableM2: sellable,
      units: unitCount(stack.gfaM2, program),
      site: {
        zones: ground.zones.map((z) => ({ kind: z.kind, areaM2: z.areaM2, polys: plot.toLonLat(z.mp) })),
        gardenM2: ground.gardenM2, minClearanceM: Number.isFinite(ground.minClearanceM) ? ground.minClearanceM : 0,
      },
      variant: { label: this.variants.label(variant), params: { ...variant.params }, heightShare: variant.heightShare, base: variant.base, ...(variant.placement ? { placement: variant.placement } : {}) },
      tradeOff: false, checks, pass: checks.every((x) => x.pass || x.advisory),
    };
  }
}
