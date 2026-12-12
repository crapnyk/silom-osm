// Stage: the legal envelope. At any height, the buildable slice is the plot minus a strip
// along each edge as wide as the binding setback there. Slices are cached by height.
import type { Band } from '@massing/contracts';
import { area, difference, isEmpty, MultiPoly, segmentStrips } from '@massing/geometry';
import type { ConstraintSet } from '@massing/rules';
import type { Plot, PlotEdge } from '../plot/plot';

/** Vertical sampling step: model resolution, not law. */
export const ENVELOPE_STEP_M = 3;

export interface Envelope { bands: Band[]; top: number; foot: number; vol: number }
export const EMPTY_ENVELOPE: Envelope = { bands: [], top: 0, foot: 0, vol: 0 };

export class EnvelopeBuilder {
  private readonly cache = new Map<number, MultiPoly>();

  constructor(
    private readonly plot: Plot,
    private readonly constraints: ConstraintSet,
    private readonly steps: number[], // heights where the envelope must step
    private readonly maxModelHeightM: number,
    readonly stepM = ENVELOPE_STEP_M,
  ) {}

  setbackAt(edge: PlotEdge, z: number): number {
    return this.constraints.distanceAt(edge, z);
  }

  /** Buildable area at height z. */
  slice(z: number): MultiPoly {
    const k = Math.round(z * 1000);
    const hit = this.cache.get(k);
    if (hit) return hit;
    const strips = segmentStrips(this.plot.edges.map((e) => ({ a: e.a, b: e.b, d: this.setbackAt(e, z) })));
    const s = strips.length ? difference(this.plot.polygon, strips) : this.plot.polygon;
    this.cache.set(k, s);
    return s;
  }

  /** Stacked bands up to the height cap, or until nothing is left to build on. */
  build(heightCapM: number): Envelope {
    const top = Math.min(heightCapM, this.maxModelHeightM);
    const marks = new Set<number>(this.steps);
    for (let z = this.stepM; z < top; z += this.stepM) marks.add(z);
    marks.add(top);
    const zs = [...marks].filter((z) => z > 0 && z <= top).sort((a, b) => a - b);
    const bands: Band[] = [];
    let z0 = 0, foot = 0, reached = 0, vol = 0;
    for (const z1 of zs) {
      const s = this.slice(z1 - 1e-6);
      if (isEmpty(s, 1)) break;
      if (!bands.length) foot = area(s);
      vol += area(s) * (z1 - z0);
      bands.push({ z0, z1, polys: this.plot.toLonLat(s) });
      reached = z1;
      z0 = z1;
    }
    return { bands, top: reached, foot, vol };
  }
}
