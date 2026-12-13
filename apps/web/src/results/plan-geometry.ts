// Drawing helpers for plan views: lon/lat to local metres around the plot (north up, y down for SVG) and SVG paths.
// For placing marks on a drawing only; every area shown comes from the engine.
import type { LonLat } from '@massing/contracts';

export type Polys = [number, number][][][];
export type Project = (p: number[]) => [number, number];

/** Local metres around the plot's vertex average, y down. */
export function projector(plot: LonLat[]): Project {
  const lon0 = plot.reduce((s, p) => s + p[0], 0) / plot.length;
  const lat0 = plot.reduce((s, p) => s + p[1], 0) / plot.length;
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111_320, ky = 110_540;
  return (p) => [(p[0] - lon0) * kx, -(p[1] - lat0) * ky];
}

export const ringPath = (ring: [number, number][]) => `M${ring.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}Z`;

export const polysPath = (polys: Polys, at: Project) => polys.map((poly) => poly.map((ring) => ringPath(ring.map((p) => at(p)))).join('')).join('');

/** Where to write a label in a polygon: the area centroid of its outer ring, in drawing coordinates. */
export function labelPoint(polys: Polys, at: Project): [number, number] | null {
  const ring = polys[0]?.[0]?.map((p) => at(p));
  if (!ring?.length) return null;
  let a = 0, cx = 0, cy = 0;
  ring.forEach(([x0, y0], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length];
    const k = x0 * y1 - x1 * y0;
    a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
  });
  return a ? [cx / (3 * a), cy / (3 * a)] : ring[0];
}

/** Bounds of drawn points: [minX, minY, maxX, maxY]. */
export function bounds(points: [number, number][]): [number, number, number, number] {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
