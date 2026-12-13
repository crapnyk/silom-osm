// How a plot is oriented, for placing a footprint: the angles a building squares itself to (its street, then its
// longest side, and the right angles to both), its middle, and the middle of its street front.
import { centroidOf, signedArea, type XY } from '@massing/geometry';
import type { Plot } from '../plot/plot';
import type { RoadLine, SiteFrame } from './shape-fitter';

/** Angles closer than this (mod 180°) are the same orientation. */
const SAME_ANGLE_RAD = (3 * Math.PI) / 180;

const angleOf = (a: XY, b: XY) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const mod = (x: number) => ((x % Math.PI) + Math.PI) % Math.PI;

export function siteFrame(plot: Plot): SiteFrame {
  const road = plot.mainRoadEdge();
  const ring = plot.ring;
  let longest: [XY, XY] = [ring[0], ring[1 % ring.length]];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.hypot(longest[1][0] - longest[0][0], longest[1][1] - longest[0][1])) longest = [a, b];
  }
  const raw = [road && angleOf(road.a, road.b), angleOf(...longest)].filter((x): x is number => x !== null);
  const angles: number[] = [];
  for (const a of raw.flatMap((x) => [x, x + Math.PI / 2])) {
    const m = mod(a);
    if (!angles.some((b) => Math.min(Math.abs(b - m), Math.PI - Math.abs(b - m)) < SAME_ANGLE_RAD)) angles.push(m);
  }
  const front: XY | null = road ? [(road.a[0] + road.b[0]) / 2, (road.a[1] + road.b[1]) / 2] : null;
  // every road edge, with the direction into the plot (left of the edge on a counter-clockwise ring)
  const ccw = signedArea(ring) > 0;
  const roads: RoadLine[] = plot.edges.filter((e) => e.type === 'road').map((e) => {
    const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) || 1;
    const t: XY = [(e.b[0] - e.a[0]) / len, (e.b[1] - e.a[1]) / len];
    return { a: e.a, b: e.b, inward: ccw ? [-t[1], t[0]] : [t[1], -t[0]] };
  });
  return { angles, centroid: centroidOf(plot.polygon), front, roads };
}
