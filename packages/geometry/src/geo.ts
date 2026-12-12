// Coordinates: lon/lat in, local metres out (ellipsoidal tangent frame at the plot centroid).
// The simulation showed a single-radius (spherical) frame overstates areas by ~0.6% in Bangkok.
export type LonLat = [number, number];
export type XY = [number, number];

const A = 6378137.0;
const E2 = 6.69437999014e-3;
const RAD = Math.PI / 180;

export interface Frame {
  lon0: number;
  lat0: number;
  kx: number; // metres per degree of longitude
  ky: number; // metres per degree of latitude
}

export function makeFrame(points: LonLat[]): Frame {
  const lon0 = points.reduce((s, p) => s + p[0], 0) / points.length;
  const lat0 = points.reduce((s, p) => s + p[1], 0) / points.length;
  const ph = lat0 * RAD;
  const w = 1 - E2 * Math.sin(ph) ** 2;
  const N = A / Math.sqrt(w); // prime vertical radius
  const M = (A * (1 - E2)) / w ** 1.5; // meridional radius
  return { lon0, lat0, kx: N * Math.cos(ph) * RAD, ky: M * RAD };
}

export const toLocal = (f: Frame, p: LonLat): XY => [(p[0] - f.lon0) * f.kx, (p[1] - f.lat0) * f.ky];
export const toLonLat = (f: Frame, p: XY): LonLat => [f.lon0 + p[0] / f.kx, f.lat0 + p[1] / f.ky];

export function signedArea(ring: XY[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/** Open ring (no repeated closing vertex). */
export function openRing<T extends number[]>(ring: T[]): T[] {
  if (ring.length > 1) {
    const a = ring[0], b = ring[ring.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) return ring.slice(0, -1);
  }
  return ring;
}

function segIntersect(a: XY, b: XY, c: XY, d: XY): boolean {
  const o = (p: XY, q: XY, r: XY) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0;
}

export function isSimple(ring: XY[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // adjacent edges
      if (segIntersect(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return false;
    }
  }
  return true;
}

export function pointSegDist(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Minimum distance between a set of rings (a polygon that does not cross the segment) and a segment. */
export function ringsSegDist(rings: XY[][], a: XY, b: XY): number {
  let d = Infinity;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      d = Math.min(d, pointSegDist(p, a, b), pointSegDist(a, p, q), pointSegDist(b, p, q));
    }
  }
  return d;
}

export const segLength = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Thai land units: 1 rai = 1,600 m2 = 4 ngan; 1 ngan = 100 square wah; 1 square wah = 4 m2. */
export function toRaiNganWah(m2: number): { rai: number; ngan: number; wah: number } {
  const wahTotal = m2 / 4;
  const rai = Math.floor(wahTotal / 400);
  const ngan = Math.floor((wahTotal - rai * 400) / 100);
  const wah = Math.round((wahTotal - rai * 400 - ngan * 100) * 10) / 10;
  return { rai, ngan, wah };
}

/** Ray casting: is the point inside the ring? Works on lon/lat or metres alike. */
export function pointInRing(p: [number, number], ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Inside the outer ring and outside every hole. */
export const pointInPolygon = (p: [number, number], polygon: number[][][]) =>
  pointInRing(p, polygon[0]) && !polygon.slice(1).some((hole) => pointInRing(p, hole));

/** Vertex average: the point the local frame is centred on. */
export function centroid(points: [number, number][]): [number, number] {
  const n = points.length;
  return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
}
