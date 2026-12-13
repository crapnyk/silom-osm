// One builder per footprint shape kind: from the designer's clicks (already in local metres) to an outline. A new
// kind is a new class here plus its schema in contracts/footprint.ts.
import type { FootprintShape, FootprintShapeKind } from '@massing/contracts';
import { isSimple, type XY } from '@massing/geometry';
import data from './shapes.json';

export interface ShapeSettings { arcToleranceM: number; minSegments: number; minSizeM: number; maxSegments: number }
export const SHAPE_SETTINGS: ShapeSettings = data;

/** The outline, or a sentence saying why the clicks do not make a shape. */
export type Built = { ring: XY[] } | { error: string };

export interface ShapeBuilder<K extends FootprintShapeKind = FootprintShapeKind> {
  readonly kind: K;
  build(points: XY[], shape: Extract<FootprintShape, { kind: K }>): Built;
}

const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const len = (v: XY) => Math.hypot(v[0], v[1]);

/** Sides for a full turn at radius r, so no side strays more than the tolerance from the curve. */
function segments(r: number, s: ShapeSettings): number {
  const step = 2 * Math.acos(Math.max(-1, 1 - s.arcToleranceM / r));
  return Math.min(s.maxSegments, Math.max(s.minSegments, Math.ceil((2 * Math.PI) / step)));
}

/** Points round a centre: x along the angle `theta`, radii a and b (equal for a circle or a regular polygon). */
function around(c: XY, a: number, b: number, theta: number, n: number): XY[] {
  const [cos, sin] = [Math.cos(theta), Math.sin(theta)];
  return Array.from({ length: n }, (_, k) => {
    const t = (2 * Math.PI * k) / n, x = a * Math.cos(t), y = b * Math.sin(t);
    return [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos] as XY;
  });
}

export class PolygonBuilder implements ShapeBuilder<'polygon'> {
  readonly kind = 'polygon' as const;
  build(points: XY[]): Built {
    return isSimple(points) ? { ring: points } : { error: 'A drawn outline crosses itself. Draw it again so its edges do not cross.' };
  }
}

/** Two clicks give one side; the third sets the depth, on whichever side of that line it falls. */
export class RectangleBuilder implements ShapeBuilder<'rectangle'> {
  readonly kind = 'rectangle' as const;
  constructor(private readonly s: ShapeSettings = SHAPE_SETTINGS) {}
  build([a, b, c]: XY[]): Built {
    const u = sub(b, a), w = len(u);
    if (w < this.s.minSizeM) return { error: 'A rectangle needs two different points for its first side.' };
    const n: XY = [-u[1] / w, u[0] / w];
    const d = (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1];
    if (Math.abs(d) < this.s.minSizeM) return { error: 'Click the rectangle\'s depth away from its first side.' };
    return { ring: [a, b, [b[0] + n[0] * d, b[1] + n[1] * d], [a[0] + n[0] * d, a[1] + n[1] * d]] };
  }
}

export class CircleBuilder implements ShapeBuilder<'circle'> {
  readonly kind = 'circle' as const;
  constructor(private readonly s: ShapeSettings = SHAPE_SETTINGS) {}
  build([c, edge]: XY[]): Built {
    const r = len(sub(edge, c));
    if (r < this.s.minSizeM) return { error: 'Click the circle\'s edge away from its centre.' };
    return { ring: around(c, r, r, 0, segments(r, this.s)) };
  }
}

/** The centre, the end of the long axis, then any point the width should reach (its distance from that axis). */
export class EllipseBuilder implements ShapeBuilder<'ellipse'> {
  readonly kind = 'ellipse' as const;
  constructor(private readonly s: ShapeSettings = SHAPE_SETTINGS) {}
  build([c, end, side]: XY[]): Built {
    const u = sub(end, c), a = len(u);
    if (a < this.s.minSizeM) return { error: 'Click the ellipse\'s axis end away from its centre.' };
    const v = sub(side, c), b = Math.abs(u[0] * v[1] - u[1] * v[0]) / a;
    if (b < this.s.minSizeM) return { error: 'Click the ellipse\'s width away from its long axis.' };
    return { ring: around(c, a, b, Math.atan2(u[1], u[0]), segments(Math.max(a, b), this.s)) };
  }
}

/** The centre, then one corner: the other corners follow at equal angles. */
export class RegularPolygonBuilder implements ShapeBuilder<'regular'> {
  readonly kind = 'regular' as const;
  constructor(private readonly s: ShapeSettings = SHAPE_SETTINGS) {}
  build([c, corner]: XY[], shape: Extract<FootprintShape, { kind: 'regular' }>): Built {
    const u = sub(corner, c), r = len(u);
    if (r < this.s.minSizeM) return { error: 'Click the shape\'s corner away from its centre.' };
    return { ring: around(c, r, r, Math.atan2(u[1], u[0]), shape.sides) };
  }
}

export type ShapeRegistry = { [K in FootprintShapeKind]: ShapeBuilder<K> };

export function defaultShapeBuilders(s: ShapeSettings = SHAPE_SETTINGS): ShapeRegistry {
  return { polygon: new PolygonBuilder(), rectangle: new RectangleBuilder(s), circle: new CircleBuilder(s), ellipse: new EllipseBuilder(s), regular: new RegularPolygonBuilder(s) };
}
