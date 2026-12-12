// A design form made from a footprint shape in shapes.json: the shape is fitted to the buildable ground at the
// size the program asks for, placed on the plot, then stacked straight up (cut back wherever the envelope steps in).
import type { RegimeId } from '@massing/contracts';
import { area, intersection, type MultiPoly } from '@massing/geometry';
import { z } from 'zod';
import type { GeneratorContext, SchemeGenerator } from '../schemes/generator';
import type { VariedField } from '../schemes/variant-space';
import data from './shapes.json';
import { type Placement, ShapeFitter, type ShapeRef, type SiteFrame } from './shape-fitter';
import { TEMPLATES } from './templates';

export const PLACEMENTS: readonly Placement[] = ['centre', 'front', 'back', 'corner'];

const ShapeSpec = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  template: z.string().refine((t) => t in TEMPLATES, 'unknown template'),
  role: z.enum(['tower', 'block']),
  params: z.object({ depthM: z.number().positive(), aspect: z.number().positive(), armRatio: z.number().positive(), sides: z.number().int().min(3), gapM: z.number().positive() }).partial(),
  label: z.string(),
  summary: z.string(),
});
export type ShapeSpec = z.infer<typeof ShapeSpec>;

export function loadShapes(raw: unknown = data): ShapeSpec[] {
  return z.object({ shapes: z.array(ShapeSpec) }).parse(raw).shapes;
}

/** One fitter per site frame, and fitted ground plates cached per buildable area, size and position. */
const fitters = new WeakMap<SiteFrame, ShapeFitter>();
const fits = new WeakMap<MultiPoly, Map<string, MultiPoly | null>>();

export class ShapeGenerator implements SchemeGenerator {
  readonly id: string;
  readonly version = '1.0.0';
  readonly optional = true; // twelve shapes: list the ones that fit, not the ones that do not
  readonly fullHeightOnly = true; // the shape is the point; lower cuts of it add options, not choices
  readonly regimes?: readonly RegimeId[];
  readonly family: 'tower' | 'block';
  readonly shape: string;
  private readonly ref: ShapeRef;

  constructor(private readonly spec: ShapeSpec) {
    this.id = `shape-${spec.id}`;
    this.family = spec.role;
    this.shape = spec.id;
    this.ref = { key: spec.id, template: TEMPLATES[spec.template], params: spec.params };
    if (spec.role === 'tower') this.regimes = ['high'];
  }

  label() {
    return { name: this.spec.label, summary: this.spec.summary };
  }

  varies(regime: RegimeId): VariedField[] {
    if (this.spec.role === 'tower') return ['towerPlateM2'];
    return regime === 'high' ? ['slabCoverage'] : [];
  }

  placements(): readonly Placement[] {
    return this.spec.role === 'tower' ? PLACEMENTS : ['centre'];
  }

  plate(i: number, env: MultiPoly, below: MultiPoly | null, ctx: GeneratorContext): MultiPoly | null {
    if (i > 0 && below) return intersection(below, env);
    const { program, coverMax, plateBudgetM2, highRegime, frame, placement = 'centre' } = ctx;
    if (!frame) return null;
    const share = this.spec.role === 'tower' ? program.towerPlateM2 : highRegime ? program.slabCoverage * area(env) : Infinity;
    const target = Math.min(coverMax, plateBudgetM2, share, area(env));
    return this.ground(env, target, placement, frame);
  }

  private ground(env: MultiPoly, target: number, placement: Placement, frame: SiteFrame): MultiPoly | null {
    let byEnv = fits.get(env);
    if (!byEnv) { byEnv = new Map(); fits.set(env, byEnv); }
    const key = `${this.spec.id}|${Math.round(target)}|${placement}`;
    if (byEnv.has(key)) return byEnv.get(key)!;
    let fitter = fitters.get(frame);
    if (!fitter) { fitter = new ShapeFitter(frame); fitters.set(frame, fitter); }
    const mp = fitter.fit(env, this.ref, target, placement);
    byEnv.set(key, mp);
    return mp;
  }
}

/** One generator per shape in the library. */
export const createShapeGenerators = (specs: ShapeSpec[] = loadShapes()) => specs.map((s) => new ShapeGenerator(s));
