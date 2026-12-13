// The designer's footprint on the map: the shapes as the engine built them (a dashed ink outline) and, while a shape
// is being placed, its clicks and a guide line through them. Display only: the outlines come from the API preview.
import type { LonLat } from '@massing/contracts';
import type { FeatureCollection } from 'geojson';

export function footprintGeoJson(polys: LonLat[][][], clicks: LonLat[], closeGuide = false): FeatureCollection {
  const features: FeatureCollection['features'] = polys.map((poly) => ({
    type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: poly.map((ring) => [...ring, ring[0]]) },
  }));
  for (const p of clicks) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } });
  if (clicks.length >= 2) {
    const line = closeGuide && clicks.length >= 3 ? [...clicks, clicks[0]] : clicks;
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } });
  }
  return { type: 'FeatureCollection', features };
}
