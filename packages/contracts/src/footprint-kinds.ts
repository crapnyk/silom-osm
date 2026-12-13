// Footprint shape kinds and how many clicks complete each, with no schema library: the web app imports this
// (@massing/contracts/footprint-kinds) to know when a shape is placed, without bundling the schemas.

/** Clicks that complete each shape kind; a polygon has as many as the designer places, then is closed by them. */
export const SHAPE_CLICKS = { polygon: null, rectangle: 3, circle: 2, ellipse: 3, regular: 2 } as const;
export type FootprintShapeKind = keyof typeof SHAPE_CLICKS;

export const MAX_FOOTPRINT_SHAPES = 12;
