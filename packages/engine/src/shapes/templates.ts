// Footprint templates: each builds a shape of overall size L (metres) around a reference point (0,0) that lies
// inside the shape. Wing depth and proportions come from the shape's data; L is solved for a target floor area.
// Every shape is a union of convex parts; the parts are what the fitter slides around the buildable area.
import { area, MultiPoly, rotate, union, XY } from '@massing/geometry';

export interface ShapeParams {
  depthM?: number; // wing or bar depth: daylight reaches every unit from a facade
  aspect?: number; // short side over long side
  armRatio?: number; // arm length over overall size, for U, T and H
  sides?: number; // for polygons
  gapM?: number; // between twin towers
}

export interface Template {
  /** The shape at size L: polygons with holes. */
  build(L: number, p: ShapeParams): MultiPoly;
  /** Convex parts whose union covers the shape (and what must stay clear around it), for finding where it fits. */
  parts(L: number, p: ShapeParams): XY[][];
  /** Smallest size at which the shape is still itself. */
  minL(p: ShapeParams): number;
  /** False when a smaller shape does not lie inside a larger one around (0,0) (a U's arms move inward as it
   * shrinks), so a size below one that fits need not fit. True when omitted. */
  nested?: boolean;
}

const rect = (x0: number, y0: number, x1: number, y1: number): XY[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const depth = (p: ShapeParams) => p.depthM ?? 18;

function regular(n: number, radius: number, ry = radius): XY[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n + (n % 2 ? Math.PI / 2 : Math.PI / n); // a flat edge at the bottom
    return [radius * Math.cos(a), ry * Math.sin(a)] as XY;
  });
}

/** A shape that is exactly the union of its convex parts. */
const ofParts = (parts: Template['parts'], minL: Template['minL'], nested = true): Template => ({
  parts, minL, nested, build: (L, p) => parts(L, p).reduce((m, q) => union(m, [[q]]), [] as MultiPoly),
});

const rotateRing = (ring: XY[], deg: number): XY[] => rotate([[ring]], (deg * Math.PI) / 180)[0][0];

export const TEMPLATES: Record<string, Template> = {
  bar: ofParts((L, p) => [rect(-L / 2, -depth(p) / 2, L / 2, depth(p) / 2)], (p) => depth(p)),
  rect: ofParts((L, p) => [rect(-L / 2, -(L * (p.aspect ?? 1)) / 2, L / 2, (L * (p.aspect ?? 1)) / 2)], () => 6),
  L: ofParts((L, p) => {
    const d = depth(p);
    return [rect(-d / 2, -d / 2, L - d / 2, d / 2), rect(-d / 2, -d / 2, d / 2, L - d / 2)];
  }, (p) => 2 * depth(p)),
  U: ofParts((L, p) => {
    const d = depth(p), a = (p.armRatio ?? 0.7) * L;
    return [rect(-L / 2, -d / 2, L / 2, d / 2), rect(-L / 2, -d / 2, -L / 2 + d, a - d / 2), rect(L / 2 - d, -d / 2, L / 2, a - d / 2)];
  }, (p) => 3 * depth(p), false),
  T: ofParts((L, p) => {
    const d = depth(p), a = (p.armRatio ?? 0.7) * L;
    return [rect(-L / 2, -d / 2, L / 2, d / 2), rect(-d / 2, -d / 2 - a, d / 2, d / 2)];
  }, (p) => 2 * depth(p)),
  H: ofParts((L, p) => {
    const d = depth(p), a = (p.armRatio ?? 0.8) * L;
    return [rect(-L / 2, -a / 2, -L / 2 + d, a / 2), rect(L / 2 - d, -a / 2, L / 2, a / 2), rect(-L / 2, -d / 2, L / 2, d / 2)];
  }, (p) => 3 * depth(p), false),
  plus: ofParts((L, p) => {
    const d = depth(p);
    return [rect(-L / 2, -d / 2, L / 2, d / 2), rect(-d / 2, -L / 2, d / 2, L / 2)];
  }, (p) => 2 * depth(p)),
  Y: ofParts((L, p) => {
    const d = depth(p);
    const wing = rect(0, -d / 2, L / 2, d / 2);
    return [regular(6, d / Math.sqrt(3)), ...[90, 210, 330].map((deg) => rotateRing(wing, deg))];
  }, (p) => 2 * depth(p)),
  courtyard: {
    build: (L, p) => {
      const d = depth(p), h = L * (p.aspect ?? 1);
      return [[rect(-L / 2, -h / 2, L / 2, h / 2), rect(-L / 2 + d, -h / 2 + d, L / 2 - d, h / 2 - d).reverse()]];
    },
    // the courtyard is part of the scheme: it stays on the plot with the building around it
    parts: (L, p) => [rect(-L / 2, -(L * (p.aspect ?? 1)) / 2, L / 2, (L * (p.aspect ?? 1)) / 2)],
    minL: (p) => (2 * depth(p) + 8) / Math.min(1, p.aspect ?? 1), // a courtyard at least 8 m across
  },
  ellipse: {
    build: (L, p) => [[regular(48, L / 2, (L / 2) * (p.aspect ?? 1))]],
    // a 16-sided polygon drawn around the curve: fitting costs grow with points, and this is 2.6% generous
    parts: (L, p) => { const k = 1 / Math.cos(Math.PI / 16); return [regular(16, (k * L) / 2, (k * L * (p.aspect ?? 1)) / 2)]; },
    minL: () => 8,
  },
  ngon: ofParts((L, p) => [regular(p.sides ?? 6, L / 2)], () => 8),
  twin: {
    build: (L, p) => {
      const g = p.gapM ?? 12, a = (L - g) / 2, h = a * (p.aspect ?? 1);
      return [[rect(-L / 2, -h / 2, -g / 2, h / 2)], [rect(g / 2, -h / 2, L / 2, h / 2)]];
    },
    // the two towers and the gap between them must all lie on the plot
    parts: (L, p) => { const g = p.gapM ?? 12, h = ((L - g) / 2) * (p.aspect ?? 1); return [rect(-L / 2, -h / 2, L / 2, h / 2)]; },
    minL: (p) => (p.gapM ?? 12) + 2 * 10,
  },
};

/** The size L at which a template's area reaches the target, or null if even its smallest size is too big. */
export function solveSize(t: Template, p: ShapeParams, targetM2: number): number | null {
  let lo = t.minL(p);
  if (area(t.build(lo, p)) > targetM2) return null;
  let hi = lo * 2;
  while (area(t.build(hi, p)) < targetM2 && hi < 2000) hi *= 2;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (area(t.build(mid, p)) < targetM2) lo = mid; else hi = mid;
  }
  return lo;
}
