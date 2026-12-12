// Sites as map features: one polygon per parcel, carrying its id, grade and how it is drawn.
import type { FeatureCollection } from 'geojson';
import type { BBox, Site } from '@massing/contracts';
import { GRADE_STYLE, UNVERIFIED_OPACITY } from './grades';

export function sitesGeoJson(sites: Site[], selectedId: string | null): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: sites.map(({ parcel, screen }) => {
      const style = GRADE_STYLE[screen.grade];
      return {
        type: 'Feature',
        properties: {
          id: parcel.id, grade: screen.grade, color: style.color, selected: parcel.id === selectedId,
          unverified: screen.groundEvidence === 'unmapped', // drawn fainter and dashed
          opacity: screen.groundEvidence === 'unmapped' ? style.opacity * UNVERIFIED_OPACITY : style.opacity,
        },
        geometry: { type: 'Polygon', coordinates: [[...parcel.outline, parcel.outline[0]]] },
      };
    }),
  };
}

/** The outline of the area the parcel source covers, so the user can see where plots exist. */
export function coverageGeoJson(bounds: BBox | null): FeatureCollection {
  if (!bounds) return { type: 'FeatureCollection', features: [] };
  const [w, s, e, n] = bounds;
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } }],
  };
}
