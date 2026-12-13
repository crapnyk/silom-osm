// Lays out one floor plate around its cores: units (or open office space) along the facade at the planned depth, a
// corridor behind them, and whatever the plate holds deeper in (a hall, a light well, services). Then it checks escape:
// where any point of the floor is farther from a stair than the rules allow, it adds a stair against the facade there.
import type { SpaceKind } from '@massing/contracts';
import type { EscapeDemand } from '@massing/rules';
import {
  area, centroidOf, difference, intersection, isEmpty, type MultiPoly, offset, pointInPolygon, rings, rotate, segLength, translate, union, type XY,
} from '@massing/geometry';
import { type Core, interiorRadius, rect, stairAt } from './core';
import type { Layout } from './layout';

export interface LocalSpace { kind: SpaceKind; mp: MultiPoly }

/** What a plate's layout gives: its spaces, units and escape figures. */
export interface PlateLayout {
  spaces: LocalSpace[];
  units: number; // whole units laid out (0 for open office space)
  netM2: number; // units or office space
  stairs: number; // stairs that serve this plate
  maxTravelM: number; // farthest point of the plate from its nearest stair, straight line
}

export interface PlateSpec {
  unitM2: number | null; // null: open office space instead of units
  unitDepthM: number;
  corridorWidthM: number;
  demand: EscapeDemand | null;
}

const MIN_M2 = 0.5;
const SAMPLE_STEP_M = 4; // spacing of the points along the facade that escape distance is measured from
const MAX_EXTRA_STAIRS = 4;
/** A deep leftover no bigger than this (or half the core) is a hall off the corridor, not a light well. */
const HALL_MAX_M2 = 25;

const nonEmpty = (s: LocalSpace) => !isEmpty(s.mp, MIN_M2);

/** Points along every ring of the plate, every few metres: where escape distance is worst. */
function facadePoints(plate: MultiPoly): XY[] {
  const pts: XY[] = [];
  for (const ring of rings(plate)) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = segLength(a, b);
    const n = Math.max(1, Math.ceil(len / SAMPLE_STEP_M));
    for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return pts;
}

const nearest = (p: XY, qs: XY[]) => Math.min(Infinity, ...qs.map((q) => segLength(p, q)));

/**
 * Stairs that serve a plate: those of its cores, plus stairs against the facade until the plate has as many as the
 * rules ask and no point is farther from one than they allow. Returns the added stairs and the distance reached.
 */
export function escapeStairs(plate: MultiPoly, coreStairs: MultiPoly[], angle: number, demand: EscapeDemand | null, L: Layout): { added: MultiPoly[]; maxTravelM: number } {
  const samples = facadePoints(plate);
  const centres = coreStairs.map(centroidOf);
  const travel = () => (centres.length ? Math.max(...samples.map((p) => nearest(p, centres))) : Infinity);
  // stairs go against the facade: their centres sit half a stair in from it
  const spots = rings(offset(plate, -L.stairM[1] / 2)).flat();
  const added: MultiPoly[] = [];
  let worst = travel();
  while (demand && spots.length && added.length < MAX_EXTRA_STAIRS && (centres.length < demand.stairs || worst > demand.maxTravelM)) {
    // the facade point farthest from any stair, and the spot nearest it
    const far = centres.length ? samples.reduce((m, p) => (nearest(p, centres) > nearest(m, centres) ? p : m)) : samples[0];
    const spot = spots.reduce((m, q) => (segLength(q, far) < segLength(m, far) ? q : m));
    const stair = stairAt(spot, angle, plate, L);
    if (isEmpty(stair, MIN_M2)) break;
    added.push(stair);
    centres.push(centroidOf(stair));
    worst = travel();
  }
  return { added, maxTravelM: worst };
}

/** A facade corner sharper than this splits units with a mitre; gentler bends (a round tower) run on. */
const CORNER_RAD = 0.35;

/**
 * Cuts a band of units into units about `frontM` wide: a mitre on the bisector at every corner, then cuts square to
 * the facade spaced evenly along each straight run between corners. Corner units come out a little larger.
 */
function splitUnits(band: MultiPoly, plate: MultiPoly, frontM: number, depth: number, wall: number): MultiPoly[] {
  const cuts: MultiPoly = [];
  const cut = (p: XY, dir: XY, len: number) => cuts.push(...translate(rotate(rect(-0.3, len, -wall / 2, wall / 2), Math.atan2(dir[1], dir[0])), p));
  for (const poly of plate) for (const ring of poly) {
    const n = ring.length;
    const dir = (i: number): XY => {
      const s = ring[((i % n) + n) % n], e = ring[(((i + 1) % n) + n) % n], len = segLength(s, e) || 1;
      return [(e[0] - s[0]) / len, (e[1] - s[1]) / len];
    };
    // which side of this ring the floor is on
    const t0 = dir(0), mid: XY = [(ring[0][0] + ring[1 % n][0]) / 2, (ring[0][1] + ring[1 % n][1]) / 2];
    const side = pointInPolygon([mid[0] - t0[1] * 0.05, mid[1] + t0[0] * 0.05], poly) ? 1 : -1;
    const inward = (i: number): XY => { const t = dir(i); return [-t[1] * side, t[0] * side]; };
    const turn = (i: number) => { const u = dir(i - 1), v = dir(i); return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); };
    const corners = ring.map((_, i) => i).filter((i) => turn(i) > CORNER_RAD);
    for (const i of corners) {
      const n1 = inward(i - 1), n2 = inward(i);
      let bis: XY = [n1[0] + n2[0], n1[1] + n2[1]];
      const bl = Math.hypot(bis[0], bis[1]);
      bis = bl > 1e-6 ? [bis[0] / bl, bis[1] / bl] : n2;
      cut(ring[i], bis, depth / Math.max(0.25, bis[0] * n2[0] + bis[1] * n2[1]) + 0.6);
    }
    // runs of facade between corners (the whole ring when it has none), cut evenly
    const starts = corners.length ? corners : [0];
    starts.forEach((s, k) => {
      const end = corners.length ? (k + 1 < starts.length ? starts[k + 1] : starts[0] + n) : n;
      const edges = Array.from({ length: end - s }, (_, j) => (s + j) % n);
      const lens = edges.map((i) => segLength(ring[i], ring[(i + 1) % n]));
      const total = lens.reduce((x, y) => x + y, 0);
      const count = Math.max(1, Math.round(total / frontM));
      const at = Array.from({ length: corners.length ? count - 1 : count }, (_, j) => ((j + (corners.length ? 1 : 0)) * total) / count);
      let base = 0, e = 0;
      for (const d of at) {
        while (e < edges.length - 1 && base + lens[e] < d) base += lens[e++];
        const i = edges[e], t = dir(i), q = d - base;
        cut([ring[i][0] + t[0] * q, ring[i][1] + t[1] * q], inward(i), depth + 0.6);
      }
    });
  }
  return difference(band, union(cuts)).map((poly) => [poly]);
}

/** Joins each piece too small to be a unit (a corner left by a mitre) to the unit beside it that shares most of its
 * edge, across the wall between them. A sliver with no unit beside it stays as it is. */
function joinSlivers(pieces: MultiPoly[], band: MultiPoly, minM2: number, wall: number): MultiPoly[] {
  const out = pieces.map((mp) => ({ mp, small: area(mp) < minM2 }));
  const walls = difference(band, union(pieces.flat()));
  for (const s of out.filter((x) => x.small)) {
    const reach = offset(s.mp, wall * 1.5);
    const next = out.filter((u) => !u.small && u.mp.length)
      .map((u) => ({ u, touch: area(intersection(reach, u.mp)) }))
      .reduce<{ u: typeof out[number]; touch: number } | null>((m, x) => (x.touch > (m?.touch ?? 0) ? x : m), null);
    if (!next) continue;
    const gap = intersection(intersection(walls, reach), offset(next.u.mp, wall * 1.5));
    next.u.mp = union(union(next.u.mp, s.mp), gap);
    s.mp = [];
  }
  return out.map((x) => x.mp).filter((mp) => mp.length);
}

/** How deep units can be: the planned depth, less where the core and its corridor would cut into them (never below
 * the shallowest unit), and less on a thin plate so units on both sides leave room for the corridor. */
function unitDepth(plate: MultiPoly, cores: Core[], r: number, spec: PlateSpec, L: Layout): number {
  const thin = Math.max(0, r - spec.corridorWidthM / 2);
  const max = Math.min(spec.unitDepthM, thin);
  const outlines = union(cores.flatMap((c) => c.outline));
  const fits = (d: number) => area(difference(outlines, offset(plate, -(d + spec.corridorWidthM)))) < 1;
  if (!cores.length || fits(max)) return max;
  const min = Math.min(L.minUnitDepthM, max);
  let lo = min, hi = max;
  for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  return lo;
}

/** The layout of one plate (one polygon of a floor) around the cores standing in it. */
export function layoutPlate(plate: MultiPoly, cores: Core[], spec: PlateSpec, L: Layout): PlateLayout {
  const coreAll = union(cores.flatMap((c) => c.parts.flatMap((p) => p.mp)));
  const coreSpaces: LocalSpace[] = cores.flatMap((c) => c.parts.map((p) => ({ kind: p.kind, mp: p.mp })));
  const angle = cores[0]?.angle ?? 0;
  const { added, maxTravelM } = escapeStairs(plate, coreSpaces.filter((s) => s.kind === 'stair').map((s) => s.mp), angle, spec.demand, L);
  const taken = union(coreAll, added.flat());

  // units along the facade, a corridor behind them; on a thin plate the depth shrinks to leave just the corridor
  const r = interiorRadius(plate);
  const depth = unitDepth(plate, cores, r, spec, L);
  const inner = depth > 0 ? offset(plate, -depth) : [];
  const deep = isEmpty(inner, MIN_M2) ? [] : offset(inner, -spec.corridorWidthM);
  let corridor = isEmpty(inner, MIN_M2) ? [] : difference(difference(inner, deep), taken);
  const band = difference(difference(plate, isEmpty(inner, MIN_M2) ? [] : inner), taken);

  // the deep middle: a hall when small, else a light well (homes) or services (offices), reached by a corridor across
  const spaces: LocalSpace[] = [];
  const rest = difference(deep, taken);
  const coreM2 = area(coreAll);
  if (!isEmpty(rest, MIN_M2)) {
    if (area(rest) <= Math.max(HALL_MAX_M2, coreM2 / 2)) corridor = union(corridor, rest);
    else if (spec.unitM2 === null) spaces.push({ kind: 'services', mp: rest });
    else {
      // corridors from the core across the light well, both ways, so every unit reaches a lift
      const bridges = cores.map((c) => translate(rotate(rect(-spec.corridorWidthM / 2, spec.corridorWidthM / 2, -r * 2, r * 2), c.angle), c.centre)).flat();
      const bridge = intersection(rest, bridges);
      corridor = union(corridor, bridge);
      spaces.push({ kind: 'light-well', mp: difference(rest, bridge) });
    }
  }

  let units = 0, netM2 = 0;
  if (spec.unitM2 === null) {
    spaces.push({ kind: 'workspace', mp: band });
    netM2 = area(band);
  } else {
    const d = depth || r * 2;
    const pieces = splitUnits(band, plate, spec.unitM2 / d, d, L.wallM).filter((x) => area(x) >= MIN_M2);
    for (const unit of joinSlivers(pieces, band, spec.unitM2 * L.minUnitShare, L.wallM)) {
      const a = area(unit);
      if (a >= spec.unitM2 * L.minUnitShare) { units++; netM2 += a; spaces.push({ kind: 'unit', mp: unit }); }
      else spaces.push({ kind: 'services', mp: unit });
    }
  }
  spaces.push({ kind: 'corridor', mp: corridor });
  spaces.push(...coreSpaces, ...added.map((mp) => ({ kind: 'stair' as const, mp })));
  return { spaces: spaces.filter(nonEmpty), units, netM2, stairs: coreSpaces.filter((s) => s.kind === 'stair').length + added.length, maxTravelM };
}
