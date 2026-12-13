// Thin wrapper over Clipper (integer geometry). 1 unit = 1 mm.
// @ts-ignore - clipper-lib ships no types
import ClipperLib from 'clipper-lib';
import type { XY } from './geo';

const S = 1000;
type IP = { X: number; Y: number };
type Path = IP[];
/** A multipolygon: list of polygons, each polygon = [outer, ...holes]. Rings are open. */
export type MultiPoly = XY[][][];

const toPath = (r: XY[]): Path => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
const fromPath = (p: Path): XY[] => p.map((q) => [q.X / S, q.Y / S]);

function flatten(mp: MultiPoly): Path[] {
  const out: Path[] = [];
  for (const poly of mp) for (const ring of poly) out.push(toPath(ring));
  return out;
}

function treeToMulti(tree: any): MultiPoly {
  const ex = ClipperLib.JS.PolyTreeToExPolygons(tree) as { outer: Path; holes: Path[] }[];
  return ex.map((e) => [fromPath(e.outer), ...e.holes.map(fromPath)]);
}

function boolOp(type: number, subj: MultiPoly, clip: MultiPoly): MultiPoly {
  const c = new ClipperLib.Clipper();
  c.AddPaths(flatten(subj), ClipperLib.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(flatten(clip), ClipperLib.PolyType.ptClip, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(type, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return treeToMulti(tree);
}

export const difference = (a: MultiPoly, b: MultiPoly) => boolOp(ClipperLib.ClipType.ctDifference, a, b);
export const intersection = (a: MultiPoly, b: MultiPoly) => boolOp(ClipperLib.ClipType.ctIntersection, a, b);
export const union = (a: MultiPoly, b: MultiPoly = []) => boolOp(ClipperLib.ClipType.ctUnion, a, b);

export function area(mp: MultiPoly): number {
  let s = 0;
  for (const poly of mp) for (const ring of poly) s += ClipperLib.Clipper.Area(toPath(ring));
  return Math.abs(s) / (S * S);
}

export const isEmpty = (mp: MultiPoly, minArea = 0.5) => !mp.length || area(mp) < minArea;

/**
 * Strips of width d around each segment (round ends = true distance-to-segment), unioned.
 * The arc tolerance (1 cm) keeps the cut within 1 cm of the exact distance.
 */
export function segmentStrips(segs: { a: XY; b: XY; d: number }[]): MultiPoly {
  // Group segments by distance: one offset call per group (Clipper unions within a call).
  const groups = new Map<number, Path[]>();
  for (const s of segs) {
    if (s.d <= 0) continue;
    const k = Math.round((s.d + 0.01) * S); // +1 cm so chords never sit inside the true distance
    const g = groups.get(k) || [];
    g.push(toPath([s.a, s.b]));
    groups.set(k, g);
  }
  if (!groups.size) return [];
  const c = new ClipperLib.Clipper();
  for (const [k, paths] of groups) {
    const co = new ClipperLib.ClipperOffset(2, 10);
    co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenRound);
    const sol: Path[] = [];
    co.Execute(sol, k);
    c.AddPaths(sol, ClipperLib.PolyType.ptSubject, true);
  }
  const tree = new ClipperLib.PolyTree();
  c.Execute(ClipperLib.ClipType.ctUnion, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return treeToMulti(tree);
}

/** Offset a polygon by delta metres (negative shrinks). Mitred joins keep straight building edges. */
export function offset(mp: MultiPoly, delta: number): MultiPoly {
  const co = new ClipperLib.ClipperOffset(2, 10);
  co.AddPaths(flatten(mp), ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
  const tree = new ClipperLib.PolyTree();
  co.Execute(tree, delta * S);
  return treeToMulti(tree);
}

/** Rounds a polygon's convex corners to radius r: inset by r, then grown back with round joins. Parts narrower than
 * 2r disappear. */
export function roundCorners(mp: MultiPoly, r: number): MultiPoly {
  if (r <= 0) return mp;
  const inset = offset(mp, -r);
  if (!inset.length) return [];
  const co = new ClipperLib.ClipperOffset(2, 0.08 * S); // arcs within 8 cm: smooth on a plan, few vertices
  co.AddPaths(flatten(inset), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const tree = new ClipperLib.PolyTree();
  co.Execute(tree, r * S);
  return treeToMulti(tree);
}

/** Remove parts narrower than w (morphological opening), clipped back to the original. */
export function openingWidth(mp: MultiPoly, w: number): MultiPoly {
  const shrunk = offset(mp, -w / 2);
  if (isEmpty(shrunk)) return [];
  return intersection(offset(shrunk, w / 2), mp);
}

/** Shrink inward until the area is at most target. Keeps the original shape. */
export function shrinkToArea(mp: MultiPoly, target: number): MultiPoly {
  if (area(mp) <= target) return mp;
  // the inset to a tenth of a millimetre: Clipper rounds to whole millimetres (scale S), so finer steps change nothing
  let lo = 0, hi = 60;
  while (hi - lo > 0.1 / S) {
    const mid = (lo + hi) / 2;
    const q = offset(mp, -mid);
    if (isEmpty(q) || area(q) < target) hi = mid;
    else lo = mid;
  }
  const q = offset(mp, -hi);
  return isEmpty(q) ? offset(mp, -lo) : q;
}

export const rings = (mp: MultiPoly): XY[][] => mp.flat();
