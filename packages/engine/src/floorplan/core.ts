// A building core: lifts in one or two rows facing a lift lobby, with a stair at each end. Sized from the lift and
// stair counts, then placed at the most interior point of a floor plate, turned to line up with the plate's edges.
import { area, centroidOf, difference, intersection, isEmpty, type MultiPoly, offset, pointInPolygon, rotate, segLength, translate, type XY } from '@massing/geometry';
import type { Layout } from './layout';

export type CoreKind = 'lift' | 'stair' | 'lift-lobby';
export interface CorePart { kind: CoreKind; mp: MultiPoly }
export interface Core { parts: CorePart[]; outline: MultiPoly; centre: XY; angle: number; lifts: number; stairs: number }

export const rect = (u0: number, u1: number, v0: number, v1: number): MultiPoly => [[[[u0, v0], [u1, v0], [u1, v1], [u0, v1]]]];

/** The core's parts in its own frame, centred on (0, 0), u along its length: a stair at each end (at most two), lifts
 * between them in one bank of one or two rows facing a lobby, or in two such banks back to back when that keeps the
 * core closer to square (towers with many lifts). */
export function coreParts(lifts: number, stairs: number, L: Layout): { parts: CorePart[]; lengthM: number; depthM: number } {
  const [sw, sd] = L.liftShaftM, [tw, td] = L.stairM;
  const ends = Math.min(stairs, 2);
  const shape = (banks: number) => {
    const rows = lifts >= 4 || banks > 1 ? 2 : lifts > 0 ? 1 : 0;
    const perRow = rows ? Math.ceil(lifts / (rows * banks)) : 0;
    const bankDepth = rows ? rows * sd + L.liftLobbyM : 0;
    const lengthM = perRow * sw + ends * tw, depthM = Math.max(bankDepth * banks, ends ? td : 0);
    return { banks, rows, perRow, bankDepth, lengthM, depthM };
  };
  const options = lifts >= 6 ? [shape(1), shape(2)] : [shape(1)];
  const k = options.reduce((m, o) => (Math.max(o.lengthM, o.depthM) < Math.max(m.lengthM, m.depthM) ? o : m));
  const u0 = -k.lengthM / 2, b0 = u0 + (ends >= 1 ? tw : 0);
  const parts: CorePart[] = [];
  if (ends >= 1) parts.push({ kind: 'stair', mp: rect(u0, u0 + tw, -td / 2, td / 2) });
  if (ends >= 2) parts.push({ kind: 'stair', mp: rect(k.lengthM / 2 - tw, k.lengthM / 2, -td / 2, td / 2) });
  let left = lifts;
  for (let b = 0; b < k.banks && k.rows; b++) {
    const v0 = -(k.bankDepth * k.banks) / 2 + b * k.bankDepth;
    for (let r = 0; r < k.rows; r++) {
      const vr = r === 0 ? v0 : v0 + sd + L.liftLobbyM;
      for (let i = 0; i < k.perRow && left > 0; i++, left--) parts.push({ kind: 'lift', mp: rect(b0 + i * sw, b0 + (i + 1) * sw, vr, vr + sd) });
    }
    parts.push({ kind: 'lift-lobby', mp: rect(b0, b0 + k.perRow * sw, v0 + sd, v0 + sd + L.liftLobbyM) });
  }
  return { parts, lengthM: k.lengthM, depthM: k.depthM };
}

/** The deepest inset of a plate that still leaves floor: half the widest part of the plate. */
export function interiorRadius(plate: MultiPoly): number {
  let lo = 0, hi = 60;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (isEmpty(offset(plate, -mid), 0.05)) hi = mid; else lo = mid;
  }
  return lo;
}

/** A point well inside the plate: the centre of its deepest part. */
export function interiorPoint(plate: MultiPoly, radius = interiorRadius(plate)): XY {
  const deep = offset(plate, -radius * 0.85);
  const region = isEmpty(deep, 0.05) ? plate : deep;
  const c = centroidOf(region);
  return region.some((poly) => pointInPolygon(c, poly)) ? c : region[0][0][0];
}

/** Directions of the plate's longest edges and their right angles: candidates for lining up a core. */
export function edgeAngles(plate: MultiPoly): number[] {
  const edges = plate.flatMap((poly) => poly[0].map((a, i) => ({ a, b: poly[0][(i + 1) % poly[0].length] })))
    .sort((x, y) => segLength(y.a, y.b) - segLength(x.a, x.b));
  const out: number[] = [];
  for (const { a, b } of edges) {
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const m = ((t % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    if (!out.some((o) => Math.abs(o - m) < 0.02)) out.push(m);
    if (out.length === 3) break;
  }
  return (out.length ? out : [0]).flatMap((m) => [m, m + Math.PI / 2]);
}

/** Places a core in a plate, at a point (its most interior point by default), at the angle that keeps most of it inside. */
export function placeCore(plate: MultiPoly, lifts: number, stairs: number, L: Layout, centre: XY = interiorPoint(plate)): Core {
  const { parts, lengthM, depthM } = coreParts(lifts, stairs, L);
  const box = rect(-lengthM / 2, lengthM / 2, -depthM / 2, depthM / 2);
  let angle = 0, best = Infinity;
  for (const a of edgeAngles(plate)) {
    const out = area(difference(translate(rotate(box, a), centre), plate));
    if (out < best - 0.01) { best = out; angle = a; }
  }
  const place = (mp: MultiPoly) => intersection(translate(rotate(mp, angle), centre), plate);
  return {
    parts: parts.map((p) => ({ kind: p.kind, mp: place(p.mp) })).filter((p) => !isEmpty(p.mp, 0.1)),
    outline: place(box), centre, angle, lifts, stairs: Math.min(stairs, 2),
  };
}

/** Points for k cores, spread out: the plate's most interior point first, then each next the deep point farthest from
 * those already chosen. */
export function spreadPoints(plate: MultiPoly, k: number): XY[] {
  const r = interiorRadius(plate);
  const first = interiorPoint(plate, r);
  if (k <= 1) return [first];
  const deep = offset(plate, -r * 0.5);
  const candidates = deep.flatMap((poly) => poly[0].flatMap((p, i) => {
    const q = poly[0][(i + 1) % poly[0].length];
    return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as XY];
  }));
  const chosen = [first];
  while (chosen.length < k && candidates.length) {
    const far = candidates.reduce((m, c) => (Math.min(...chosen.map((x) => segLength(c, x))) > Math.min(...chosen.map((x) => segLength(m, x))) ? c : m));
    chosen.push(far);
  }
  return chosen;
}

/** A lone fire-escape stair centred on a point, turned to the given angle, kept inside the plate. */
export function stairAt(point: XY, angle: number, plate: MultiPoly, L: Layout): MultiPoly {
  const [tw, td] = L.stairM;
  return intersection(translate(rotate(rect(-tw / 2, tw / 2, -td / 2, td / 2), angle), point), plate);
}
