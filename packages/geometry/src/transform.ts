// Rigid transforms and fitting helpers for footprints, in local metres.
// @ts-ignore - clipper-lib ships no types
import ClipperLib from 'clipper-lib';
import { area, difference, isEmpty, MultiPoly, offset, union } from './clip';
import type { XY } from './geo';

const S = 1000; // same integer scale as clip.ts (1 unit = 1 mm)

export function rotate(mp: MultiPoly, radians: number, about: XY = [0, 0]): MultiPoly {
  const c = Math.cos(radians), s = Math.sin(radians);
  return mp.map((poly) => poly.map((ring) => ring.map(([x, y]) => {
    const dx = x - about[0], dy = y - about[1];
    return [about[0] + dx * c - dy * s, about[1] + dx * s + dy * c] as XY;
  })));
}

export const translate = (mp: MultiPoly, [dx, dy]: XY): MultiPoly => mp.map((poly) => poly.map((ring) => ring.map(([x, y]) => [x + dx, y + dy] as XY)));

/** Scales a shape by s about a point. */
export const scaleAbout = (mp: MultiPoly, s: number, [cx, cy]: XY): MultiPoly =>
  mp.map((poly) => poly.map((ring) => ring.map(([x, y]) => [cx + (x - cx) * s, cy + (y - cy) * s] as XY)));

/** Area-weighted centroid of a multipolygon (holes subtract). */
export function centroidOf(mp: MultiPoly): XY {
  let a = 0, cx = 0, cy = 0;
  for (const poly of mp) for (const ring of poly) {
    for (let i = 0; i < ring.length; i++) {
      const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length];
      const k = x0 * y1 - x1 * y0;
      a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
    }
  }
  return a ? [cx / (3 * a), cy / (3 * a)] : [0, 0];
}

const toPath = (r: XY[]) => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
const fromPaths = (paths: { X: number; Y: number }[][]): MultiPoly => paths.map((p) => [p.map((q) => [q.X / S, q.Y / S] as XY)]);

/** Convex hull of points (monotone chain), counter-clockwise. */
function hull(pts: XY[]): XY[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: XY[] = [], upper: XY[] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * Where a shape can be placed: the points c for which shape + c lies inside the region. The shape is given as convex
 * parts around its own reference point (0,0), which must lie inside it; their union is the filled shape. Computed as
 * the region less every placement where the shape would touch the region's boundary: each mirrored part swept
 * along each boundary edge (one convex hull per part and edge), plus the parts at one vertex of each ring (a whole
 * ring, a hole, inside the shape).
 */
export function placements(region: MultiPoly, parts: XY[][]): MultiPoly {
  const convex = parts.filter((q) => q.length >= 3);
  if (isEmpty(region) || !convex.length) return [];
  const mirrored = convex.map((q) => q.map(([x, y]) => [-x, -y] as XY));
  const at = (q: XY[], [dx, dy]: XY) => q.map(([x, y]) => [x + dx, y + dy] as XY);
  const pieces: XY[][] = [];
  for (const poly of region) for (const ring of poly) {
    for (const q of mirrored) {
      pieces.push(at(q, ring[0]));
      for (let i = 0; i < ring.length; i++) pieces.push(hull([...at(q, ring[i]), ...at(q, ring[(i + 1) % ring.length])]));
    }
  }
  const c = new ClipperLib.Clipper();
  for (const piece of pieces) {
    const path = toPath(piece);
    if (!ClipperLib.Clipper.Orientation(path)) path.reverse();
    c.AddPath(path, ClipperLib.PolyType.ptSubject, true);
  }
  const forbidden: { X: number; Y: number }[][] = [];
  c.Execute(ClipperLib.ClipType.ctUnion, forbidden, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  const free = difference(region, fromPaths(forbidden));
  return free.filter((poly) => area([poly]) > 1e-6);
}

/** Douglas-Peucker on an open chain: keeps the end points, and every point further than tol from the kept line. */
function simplifyChain(pts: XY[], tol: number): XY[] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  let worst = -1, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i];
    const d = len < 1e-12 ? Math.hypot(px - a[0], py - a[1]) : Math.abs(dx * (py - a[1]) - dy * (px - a[0])) / len;
    if (d > worst) { worst = d; at = i; }
  }
  if (worst <= tol) return [a, b];
  return [...simplifyChain(pts.slice(0, at + 1), tol).slice(0, -1), ...simplifyChain(pts.slice(at), tol)];
}

function simplifyRing(ring: XY[], tol: number): XY[] {
  if (ring.length < 4) return ring;
  // split the closed ring at its first point and the point furthest from it
  const p0 = ring[0];
  let far = 1;
  for (let i = 1; i < ring.length; i++) if (Math.hypot(ring[i][0] - p0[0], ring[i][1] - p0[1]) > Math.hypot(ring[far][0] - p0[0], ring[far][1] - p0[1])) far = i;
  const one = simplifyChain(ring.slice(0, far + 1), tol);
  const two = simplifyChain([...ring.slice(far), p0], tol);
  return [...one.slice(0, -1), ...two.slice(0, -1)];
}

/**
 * A simpler copy of an area that lies wholly inside it: inset by tol, then every boundary simplified within tol.
 * For fitting shapes into areas with many vertices (curved setbacks), where the work grows with the vertex count.
 */
export function simplifyInside(mp: MultiPoly, tolM: number): MultiPoly {
  const inset = offset(mp, -tolM);
  const simple = inset.map((poly) => poly.map((ring) => simplifyRing(ring, tolM)).filter((r) => r.length >= 3));
  return union(simple.filter((p) => p.length));
}
