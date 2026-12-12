// Stage: a first test fit of an option's ground floor. It lays out the building, the fire lane the rules reserve,
// a driveway from the widest road, and counts what is left as garden. A test fit, not a design: it shows that the
// ground works and how much garden remains, and feeds the measured garden to the green-area check.
import type { Program, SiteZoneKind } from '@massing/contracts';
import {
  area, difference, intersection, isEmpty, MultiPoly, offset, openingWidth, pointSegDist, rings, segLength, signedArea, XY,
} from '@massing/geometry';
import type { Plot, PlotEdge } from '../plot/plot';

export interface LocalZone { kind: SiteZoneKind; mp: MultiPoly; areaM2: number }
export interface LocalSitePlan { zones: LocalZone[]; gardenM2: number; minClearanceM: number }

const EMPTY: MultiPoly = [];

export class SitePlanner {
  constructor(private readonly plot: Plot, private readonly program: Program) {}

  /** footprint: the ground-floor plate. fireLaneM: the reserved lane width for this option, 0 for none. */
  plan(footprint: MultiPoly, fireLaneM: number): LocalSitePlan {
    const plot = this.plot.polygon;
    const lane = fireLaneM > 0 && !isEmpty(footprint) ? difference(intersection(offset(footprint, fireLaneM), plot), footprint) : EMPTY;
    const driveway = difference(difference(this.driveway(footprint), footprint), lane);
    const open = difference(difference(difference(plot, footprint), lane), driveway);
    const garden = openingWidth(open, this.program.minGardenWidthM);
    const hardscape = difference(open, garden);
    const zones: LocalZone[] = ([['building', footprint], ['fire-lane', lane], ['driveway', driveway], ['garden', garden], ['hardscape', hardscape]] as const)
      .map(([kind, mp]) => ({ kind, mp, areaM2: area(mp) }))
      .filter((z) => z.areaM2 > 0.5);
    return { zones, gardenM2: area(garden), minClearanceM: this.clearance(footprint) };
  }

  /** Smallest distance from the building to any plot edge. */
  private clearance(footprint: MultiPoly): number {
    if (isEmpty(footprint)) return Infinity;
    const r = rings(footprint);
    return Math.min(...this.plot.edges.map((e) => this.distanceToEdge(r, e)));
  }

  private distanceToEdge(r: XY[][], e: PlotEdge): number {
    let d = Infinity;
    for (const ring of r) for (const p of ring) d = Math.min(d, pointSegDist(p, e.a, e.b));
    // a building edge can come closer than its corners do: also measure from the plot edge's ends
    for (const q of [e.a, e.b]) for (const ring of r) for (let i = 0; i < ring.length; i++) d = Math.min(d, pointSegDist(q, ring[i], ring[(i + 1) % ring.length]));
    return d;
  }

  /** A straight driveway from the middle of the longest edge on the widest road to the building. */
  private driveway(footprint: MultiPoly): MultiPoly {
    const road = this.mainRoadEdge();
    if (!road || isEmpty(footprint)) return EMPTY;
    const len = segLength(road.a, road.b);
    const t: XY = [(road.b[0] - road.a[0]) / len, (road.b[1] - road.a[1]) / len];
    const ccw = signedArea(this.plot.ring) > 0;
    const n: XY = ccw ? [-t[1], t[0]] : [t[1], -t[0]]; // into the plot
    const m: XY = [(road.a[0] + road.b[0]) / 2, (road.a[1] + road.b[1]) / 2];
    const r = rings(footprint);
    let reach = Infinity;
    for (const ring of r) for (let i = 0; i < ring.length; i++) reach = Math.min(reach, pointSegDist(m, ring[i], ring[(i + 1) % ring.length]));
    const depth = reach + 0.5; // overlap the building so the strip meets it
    const w = Math.min(this.program.drivewayWidthM, len) / 2;
    const at = (s: number, d: number): XY => [m[0] + t[0] * s + n[0] * d, m[1] + t[1] * s + n[1] * d];
    const rect: XY[] = [at(-w, 0), at(w, 0), at(w, depth), at(-w, depth)];
    return intersection([[signedArea(rect) > 0 ? rect : [...rect].reverse()]], this.plot.polygon);
  }

  private mainRoadEdge(): PlotEdge | null {
    const roads = this.plot.edges.filter((e) => e.type === 'road');
    if (!roads.length) return null;
    const widest = Math.max(...roads.map((e) => e.width));
    return roads.filter((e) => e.width === widest).reduce((m, e) => (segLength(e.a, e.b) > segLength(m.a, m.b) ? e : m));
  }
}
