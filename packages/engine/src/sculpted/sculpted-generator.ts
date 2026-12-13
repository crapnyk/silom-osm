// Sculpted forms: floor plates that change with height. Each kind is one class; the forms and their curves are data
// (sculpted.json). The road taper follows the plot's own road edges, so which faces curve back is decided by where
// the roads are; every plate is still cut to the legal envelope at its height, so the forms comply by construction.
import type { RegimeId } from '@massing/contracts';
import {
  area, centroidOf, difference, intersection, type MultiPoly, rotate, roundCorners, scaleAbout, shrinkToArea, type XY,
} from '@massing/geometry';
import { z } from 'zod';
import type { GeneratorContext, SchemeGenerator } from '../schemes/generator';
import type { VariedField } from '../schemes/variant-space';
import { ShapeFitter, type RoadLine, type SiteFrame } from '../shapes/shape-fitter';
import { TEMPLATES } from '../shapes/templates';
import data from './sculpted.json';

const Base = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/), label: z.string(), summary: z.string(), cornerRadiusM: z.number().min(0),
});
const FormSpec = z.discriminatedUnion('kind', [
  Base.extend({ kind: z.literal('road-taper'), role: z.literal('block'), curve: z.number().positive(), topShare: z.number().gt(0).max(1) }),
  Base.extend({ kind: z.literal('tower-taper'), role: z.literal('tower'), template: z.string(), curve: z.number().positive(), topScale: z.number().gt(0).max(1) }),
  Base.extend({ kind: z.literal('twist'), role: z.literal('tower'), template: z.string(), twistDegPerFloor: z.number() }),
]);
type FormSpec = z.infer<typeof FormSpec>;

/** Far enough to run past any plot: the length of the strips cut along a road. */
const FAR_M = 10_000;

/** How far up the building a floor starts, as a share of the height the form aims at (0 at the ground). */
function heightShare(i: number, ctx: GeneratorContext): number {
  const { groundFloorM, floorToFloorM } = ctx.program;
  const z0 = i === 0 ? 0 : groundFloorM + (i - 1) * floorToFloorM;
  return ctx.targetHeightM ? Math.min(1, z0 / ctx.targetHeightM) : 0;
}

/** Shared behaviour: the base plate is made (and its corners rounded) once per stack, then each floor is derived from it. */
abstract class SculptedGenerator<S extends FormSpec> implements SchemeGenerator {
  readonly id: string;
  readonly version = '1.0.0';
  readonly optional = true;
  readonly fullHeightOnly = true;
  readonly heightAware = true;
  readonly family: 'tower' | 'block';
  readonly shape: string;
  readonly regimes?: readonly RegimeId[];
  private readonly bases = new WeakMap<GeneratorContext, MultiPoly | null>();

  constructor(protected readonly spec: S) {
    this.id = `sculpted-${spec.id}`;
    this.family = spec.role;
    this.shape = spec.id;
    if (spec.role === 'tower') this.regimes = ['high'];
  }

  label() { return { name: this.spec.label, summary: this.spec.summary }; }

  varies(regime: RegimeId): VariedField[] {
    if (this.spec.role === 'tower') return ['towerPlateM2'];
    return regime === 'high' ? ['slabCoverage'] : [];
  }

  plate(i: number, env: MultiPoly, _below: MultiPoly | null, ctx: GeneratorContext): MultiPoly | null {
    // the base is made and rounded once per stack; rounding then carries through scaling and turning
    if (!this.bases.has(ctx)) {
      const base = i === 0 ? this.base(env, ctx) : null;
      this.bases.set(ctx, base && base.length ? roundCorners(base, this.spec.cornerRadiusM) : null);
    }
    const base = this.bases.get(ctx);
    if (!base || !base.length) return null;
    return intersection(this.shapeAt(base, i, ctx), env);
  }

  /** The ground-floor plate, before rounding. */
  protected abstract base(groundEnv: MultiPoly, ctx: GeneratorContext): MultiPoly | null;
  /** The plate of floor i, from the base. */
  protected abstract shapeAt(base: MultiPoly, i: number, ctx: GeneratorContext): MultiPoly;
}

/** Ground plates shrunk to a target area, per buildable area: the search is costly and repeats across passes. */
const shrunk = new WeakMap<MultiPoly, Map<number, MultiPoly>>();

/** A block whose road faces curve back with height: d(t) = depth · (1 − topShare) · t^curve, on every road edge. */
class RoadTaperGenerator extends SculptedGenerator<Extract<FormSpec, { kind: 'road-taper' }>> {
  protected base(env: MultiPoly, { program, coverMax, plateBudgetM2, highRegime }: GeneratorContext) {
    const share = highRegime ? program.slabCoverage * area(env) : Infinity;
    const target = Math.min(coverMax, plateBudgetM2, share, area(env));
    let byEnv = shrunk.get(env);
    if (!byEnv) { byEnv = new Map(); shrunk.set(env, byEnv); }
    const key = Math.round(target * 10);
    if (!byEnv.has(key)) byEnv.set(key, shrinkToArea(env, target));
    return byEnv.get(key)!;
  }

  protected shapeAt(base: MultiPoly, i: number, ctx: GeneratorContext) {
    const t = heightShare(i, ctx);
    const roads = ctx.frame?.roads ?? [];
    if (!t || !roads.length) return base;
    const cut = roads.flatMap((r) => this.band(base, r, (1 - this.spec.topShare) * t ** this.spec.curve));
    return cut.length ? difference(base, cut) : base;
  }

  /** The strip along a road that a share of the base's depth from that road takes away. */
  private band(base: MultiPoly, road: RoadLine, share: number): MultiPoly {
    const pts = base.flatMap((poly) => poly[0]);
    const dist = (p: XY) => (p[0] - road.a[0]) * road.inward[0] + (p[1] - road.a[1]) * road.inward[1];
    const near = Math.min(...pts.map(dist)), far = Math.max(...pts.map(dist));
    const to = near + (far - near) * share;
    if (to <= near + 0.01) return [];
    const len = Math.hypot(road.b[0] - road.a[0], road.b[1] - road.a[1]) || 1;
    const along: XY = [(road.b[0] - road.a[0]) / len, (road.b[1] - road.a[1]) / len];
    const at = (s: number, d: number): XY => [road.a[0] + along[0] * s + road.inward[0] * d, road.a[1] + along[1] * s + road.inward[1] * d];
    const ring = [at(-FAR_M, -FAR_M), at(FAR_M, -FAR_M), at(FAR_M, to), at(-FAR_M, to)];
    return [[ring]];
  }
}

/** Fits a tower base from the footprint library's template at the tower size, centred on the plot. Fits are cached
 * per buildable area and size: a form is stacked several times (height passes, garden fitting) on the same ground. */
const fitters = new WeakMap<SiteFrame, ShapeFitter>();
const fits = new WeakMap<MultiPoly, Map<string, MultiPoly | null>>();
function towerBase(spec: { id: string; template: string }, env: MultiPoly, ctx: GeneratorContext): MultiPoly | null {
  if (!ctx.frame) return null;
  const target = Math.min(ctx.coverMax, ctx.plateBudgetM2, ctx.program.towerPlateM2, area(env));
  let byEnv = fits.get(env);
  if (!byEnv) { byEnv = new Map(); fits.set(env, byEnv); }
  const key = `${spec.template}|${Math.round(target)}`;
  if (!byEnv.has(key)) {
    let fitter = fitters.get(ctx.frame);
    if (!fitter) { fitter = new ShapeFitter(ctx.frame); fitters.set(ctx.frame, fitter); }
    byEnv.set(key, fitter.fit(env, { key: `sculpted-${spec.template}`, template: TEMPLATES[spec.template], params: {} }, target, 'centre'));
  }
  return byEnv.get(key)!;
}

/** A tower that narrows towards the top: linear scale 1 − (1 − topScale) · t^curve about its centre. */
class TowerTaperGenerator extends SculptedGenerator<Extract<FormSpec, { kind: 'tower-taper' }>> {
  protected base(env: MultiPoly, ctx: GeneratorContext) { return towerBase(this.spec, env, ctx); }
  protected shapeAt(base: MultiPoly, i: number, ctx: GeneratorContext) {
    const s = 1 - (1 - this.spec.topScale) * heightShare(i, ctx) ** this.spec.curve;
    return s < 1 ? scaleAbout(base, s, centroidOf(base)) : base;
  }
}

/** A tower that turns a few degrees every floor about its centre. */
class TwistGenerator extends SculptedGenerator<Extract<FormSpec, { kind: 'twist' }>> {
  protected base(env: MultiPoly, ctx: GeneratorContext) { return towerBase(this.spec, env, ctx); }
  protected shapeAt(base: MultiPoly, i: number) {
    return i ? rotate(base, (i * this.spec.twistDegPerFloor * Math.PI) / 180, centroidOf(base)) : base;
  }
}

const KINDS = { 'road-taper': RoadTaperGenerator, 'tower-taper': TowerTaperGenerator, twist: TwistGenerator } as const;

export function loadSculptedForms(raw: unknown = data): FormSpec[] {
  const forms = z.object({ forms: z.array(FormSpec) }).parse(raw).forms;
  for (const f of forms) if ('template' in f && !(f.template in TEMPLATES)) throw new Error(`Sculpted form ${f.id}: unknown template ${f.template}`);
  return forms;
}

export function createSculptedGenerators(forms: FormSpec[] = loadSculptedForms()): SchemeGenerator[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return forms.map((f) => new (KINDS[f.kind] as new (s: any) => SchemeGenerator)(f));
}
