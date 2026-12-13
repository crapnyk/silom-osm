// The designer's shapes as one footprint: each built by its kind's builder in local metres, then joined, so
// overlapping shapes merge into one outline and separate ones stay separate parts.
import type { DesignError, Footprint, FootprintShape, LonLat } from '@massing/contracts';
import { type MultiPoly, union, type XY } from '@massing/geometry';
import { defaultShapeBuilders, type ShapeBuilder, type ShapeRegistry } from './shape-builders';

export class FootprintBuilder {
  constructor(private readonly builders: ShapeRegistry = defaultShapeBuilders()) {}

  /** The joined footprint in the frame `toLocal` measures in, or why a shape cannot be built. */
  build(shapes: Footprint, toLocal: (p: LonLat) => XY): MultiPoly | DesignError {
    const parts: MultiPoly = [];
    for (const [i, shape] of shapes.entries()) {
      const builder = this.builders[shape.kind] as ShapeBuilder;
      const built = builder.build(openRing(shape.points).map(toLocal), shape as FootprintShape & { kind: typeof builder.kind });
      if ('error' in built) return { ok: false, code: 'footprint-shape-invalid', error: shapes.length > 1 ? `Shape ${i + 1}: ${built.error}` : built.error };
      parts.push([built.ring]);
    }
    return union(parts);
  }
}

/** A polygon's clicks may repeat the first point to close it; the other kinds never do. */
function openRing(points: LonLat[]): LonLat[] {
  const [f, l] = [points[0], points[points.length - 1]];
  return points.length > 3 && f[0] === l[0] && f[1] === l[1] ? points.slice(0, -1) : points;
}
