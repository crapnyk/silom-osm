// How each site grade is drawn and named. Presentation only: the grade itself comes from the API.
import type { Occupancy, SiteGrade } from '@massing/contracts';

export const GRADE_STYLE: Record<SiteGrade, { label: string; color: string; opacity: number }> = {
  'high-rise': { label: 'High-rise possible', color: '#2f8f5b', opacity: 0.45 },
  'low-rise': { label: 'Low-rise only', color: '#d39a2c', opacity: 0.4 },
  'needs-review': { label: 'Needs review', color: '#b67a36', opacity: 0.28 },
  'not-buildable': { label: 'Ruled out', color: '#8a949b', opacity: 0.15 },
};

/** Unverified ground (no OSM tag saying it is open) is drawn at this share of its grade's fill opacity. */
export const UNVERIFIED_OPACITY = 0.45;

export const OCCUPANCY_WORDS: Record<Occupancy, string> = {
  'vacant-land': 'Vacant land in OSM',
  'surface-parking': 'Surface car park in OSM',
  construction: 'Construction site in OSM',
  'open-unmapped': 'No building mapped in OSM; check on site',
  built: 'Existing building',
};
