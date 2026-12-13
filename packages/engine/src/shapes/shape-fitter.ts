// Fits a footprint template into a buildable area: the largest size up to a target floor area that fits at one of
// the site's natural angles, placed where the designer asked (centre, front, back or a corner).
import { centroidOf, isEmpty, MultiPoly, placements, pointInPolygon, rotate, simplifyInside, translate, XY } from '@massing/geometry';
import { solveSize, type ShapeParams, type Template } from './templates';

export type Placement = 'centre' | 'front' | 'back' | 'corner';

/** How the site is oriented: angles a building squares itself to, its middle, and the middle of its street front. */
/** A road edge of the plot: its ends, and the unit direction from it into the plot. */
export interface RoadLine { a: XY; b: XY; inward: XY }
export interface SiteFrame { angles: number[]; centroid: XY; front: XY | null; roads: RoadLine[] }

/** A template with its data, and a key that names the pair for caching. */
export interface ShapeRef { key: string; template: Template; params: ShapeParams }

/** The largest size that fits is searched to within this many metres (about 1% of a 50 m shape's area), in at
 * most this many rounds. */
const SIZE_TOLERANCE_M = 0.25;
const SIZE_ROUNDS = 10;
/** Kept between a footprint and the edge of its buildable area, so rounding never puts it over a setback; the area
 * is also simplified within this distance, as fitting costs grow with its vertex count (curved setbacks). */
const EDGE_MARGIN_M = 0.05;

const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** What is known per shape and angle: the largest size seen to fit (0: none) and the smallest seen not to. */
interface Bounds { fits: number; fails: number }

/** Per buildable area: its simplified copy, and per shape and angle the size bounds and the free positions. */
interface RegionCache { inner: MultiPoly; bounds: Map<string, Bounds>; free: Map<string, MultiPoly> }

export class ShapeFitter {
  private readonly regions = new WeakMap<MultiPoly, RegionCache>();

  constructor(private readonly frame: SiteFrame) {}

  fit(region: MultiPoly, shape: ShapeRef, targetM2: number, placement: Placement): MultiPoly | null {
    const target = solveSize(shape.template, shape.params, targetM2);
    if (target === null || isEmpty(region)) return null;
    const rc = this.cache(region);
    // the target size at the first angle that takes it (the street first); otherwise the largest size that fits
    let best: { L: number; angle: number } | null = null;
    for (const angle of this.frame.angles) {
      const L = this.fitsAt(rc, shape, angle, target) ? target : this.maxL(rc, shape, angle, target);
      if (L > 0 && (!best || L > best.L + 1e-6)) best = { L, angle };
      if (L >= target) break;
    }
    if (!best) return null;
    const free = this.free(rc, shape, best.L, best.angle);
    if (!free.length) return null;

    const built = rotate(shape.template.build(best.L, shape.params), best.angle);
    const pull = centroidOf(built); // where the shape's middle sits relative to its reference point
    // the free area's corners, and its middle when that lies inside it (the middle of an L-shaped area does not)
    const candidates: XY[] = free.flatMap((poly) => { const c = centroidOf([poly]); return pointInPolygon(c, poly) ? [...poly[0], c] : poly[0]; });
    const score = (c: XY) => this.score([c[0] + pull[0], c[1] + pull[1]], placement);
    const at = candidates.reduce((m, c) => (score(c) > score(m) ? c : m));
    return translate(built, at);
  }

  private cache(region: MultiPoly): RegionCache {
    let rc = this.regions.get(region);
    if (!rc) { rc = { inner: simplifyInside(region, EDGE_MARGIN_M), bounds: new Map(), free: new Map() }; this.regions.set(region, rc); }
    return rc;
  }

  /** Where the shape's reference point can stand at size L and an angle, keyed to the centimetre. */
  private free(rc: RegionCache, { key, template, params }: ShapeRef, L: number, angle: number): MultiPoly {
    const k = `${key}|${angle.toFixed(4)}|${Math.round(L * 100)}`;
    let f = rc.free.get(k);
    if (!f) { f = placements(rc.inner, template.parts(L, params).map((q) => rotate([[q]], angle)[0][0])); rc.free.set(k, f); }
    return f;
  }

  private bounds(rc: RegionCache, shape: ShapeRef, angle: number): Bounds {
    const k = `${shape.key}|${angle.toFixed(4)}`;
    let b = rc.bounds.get(k);
    if (!b) { b = { fits: 0, fails: Infinity }; rc.bounds.set(k, b); }
    return b;
  }

  /** Whether size L fits somewhere at this angle. For a nested template (each size inside the next) a size below one
   * that fits also fits, and one above a size that does not, does not; others are tested at every size, and the
   * search for their largest size is a good guess rather than the best. */
  private fitsAt(rc: RegionCache, shape: ShapeRef, angle: number, L: number): boolean {
    if (shape.template.nested === false) return this.free(rc, shape, L, angle).length > 0;
    const b = this.bounds(rc, shape, angle);
    if (L <= b.fits) return true;
    if (L >= b.fails) return false;
    const ok = this.free(rc, shape, L, angle).length > 0;
    if (ok) b.fits = L; else b.fails = L;
    return ok;
  }

  /** The largest size below the cap that fits somewhere at this angle; 0 when even the smallest does not. */
  private maxL(rc: RegionCache, shape: ShapeRef, angle: number, cap: number): number {
    const lo0 = shape.template.minL(shape.params);
    if (!this.fitsAt(rc, shape, angle, lo0)) return 0;
    const b = this.bounds(rc, shape, angle);
    let lo = Math.max(lo0, b.fits), hi = Math.min(cap, b.fails);
    for (let i = 0; i < SIZE_ROUNDS && hi - lo > SIZE_TOLERANCE_M; i++) {
      const mid = (lo + hi) / 2;
      if (this.fitsAt(rc, shape, angle, mid)) lo = mid; else hi = mid;
    }
    return lo;
  }

  /** Higher is better: how well a footprint centred at p matches the placement. */
  private score(p: XY, placement: Placement): number {
    const { centroid, front } = this.frame;
    switch (placement) {
      case 'centre': return -dist(p, centroid);
      case 'front': return -dist(p, front ?? centroid);
      case 'back': return dist(p, front ?? centroid);
      case 'corner': return dist(p, centroid);
    }
  }
}
