// Narrows and orders the API's screened sites for display. Presentation only: grades, areas and
// evidence all come from the API; this just chooses which to show and in what order.
import type { Site, SiteGrade } from '@massing/contracts';

export type SiteSort = 'recommended' | 'floor-area' | 'plot-area';

export interface SiteFilter {
  grades: SiteGrade[]; // grades to show
  verifiedOnly: boolean; // only ground OSM maps as open
  sort: SiteSort;
}

export const DEFAULT_FILTER: SiteFilter = { grades: ['high-rise', 'low-rise'], verifiedOnly: false, sort: 'recommended' };

export const SORT_LABELS: Record<SiteSort, string> = {
  recommended: 'Recommended',
  'floor-area': 'Most floor area',
  'plot-area': 'Largest plot',
};

export function applySiteFilter(sites: Site[], f: SiteFilter): Site[] {
  const shown = sites.filter((s) => f.grades.includes(s.screen.grade) && (!f.verifiedOnly || s.screen.groundEvidence === 'osm-tagged'));
  if (f.sort === 'recommended') return shown; // the API already ranks best first
  const key = f.sort === 'floor-area' ? (s: Site) => s.screen.maxFloorAreaM2 ?? 0 : (s: Site) => s.screen.plotAreaM2;
  return [...shown].sort((a, b) => key(b) - key(a));
}
