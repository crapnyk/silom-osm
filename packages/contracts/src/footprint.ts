// The designer's own footprint: one or more shapes placed by clicks on the map. The web sends only the clicks; the
// engine builds each shape in metres (ellipsoidal local frame) and joins them, so overlapping shapes merge and
// separate ones stay separate wings or towers.
import { z } from 'zod';
import { MAX_FOOTPRINT_SHAPES, SHAPE_CLICKS } from './footprint-kinds';
import { LonLat, MAX_PLOT_VERTICES } from './site';

export * from './footprint-kinds';

const clicks = (n: number) => z.array(LonLat).length(n);

export const FootprintShape = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('polygon'), points: z.array(LonLat).min(3).max(MAX_PLOT_VERTICES) }), // the corners
  z.object({ kind: z.literal('rectangle'), points: clicks(SHAPE_CLICKS.rectangle) }), // one side's two ends, then its depth
  z.object({ kind: z.literal('circle'), points: clicks(SHAPE_CLICKS.circle) }), // the centre, then a point on the edge
  z.object({ kind: z.literal('ellipse'), points: clicks(SHAPE_CLICKS.ellipse) }), // the centre, the long axis's end, the width
  z.object({ kind: z.literal('regular'), points: clicks(SHAPE_CLICKS.regular), sides: z.number().int().min(3).max(12) }), // the centre, a corner
]);
export type FootprintShape = z.infer<typeof FootprintShape>;

/** A plain outline (the earlier request format) is read as one polygon. */
const asShapes = (v: unknown) => (Array.isArray(v) && Array.isArray(v[0]) && typeof v[0][0] === 'number' ? [{ kind: 'polygon', points: v }] : v);
export const Footprint = z.preprocess(asShapes, z.array(FootprintShape).min(1).max(MAX_FOOTPRINT_SHAPES));
export type Footprint = z.infer<typeof Footprint>;

/** The footprint as the engine builds it, for the map to show before a run. */
export const FootprintPreviewRequest = z.object({ shapes: Footprint });
export const FootprintPreview = z.object({ polys: z.array(z.array(z.array(LonLat))), areaM2: z.number(), parts: z.number().int() });
export type FootprintPreview = z.infer<typeof FootprintPreview>;
