// Sites as map features: one polygon per parcel, carrying its id, grade, how it is drawn and the
// figures its hover card shows (all from the API's screen; formatting only).
import type { FeatureCollection } from 'geojson';
import type { BBox, Site } from '@massing/contracts';
import { GRADE_STYLE, UNVERIFIED_OPACITY } from './grades';

const m2 = (v: number) => `${Math.round(v).toLocaleString()} m²`;

export function sitesGeoJson(sites: Site[], selectedId: string | null): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: sites.map(({ parcel, screen }, fid) => {
      const style = GRADE_STYLE[screen.grade];
      const unverified = screen.groundEvidence === 'unmapped';
      return {
        type: 'Feature',
        properties: {
          fid, // numeric id for hover feature-state
          id: parcel.id, grade: screen.grade, color: style.color, selected: parcel.id === selectedId,
          unverified, // drawn fainter and dashed
          opacity: unverified ? style.opacity * UNVERIFIED_OPACITY : style.opacity,
          label: parcel.label,
          gradeLabel: style.label,
          floorArea: screen.maxFloorAreaM2 !== null ? `${m2(screen.maxFloorAreaM2)} floor area allowed` : screen.reason,
          plotArea: `${m2(screen.plotAreaM2)} plot`,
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
