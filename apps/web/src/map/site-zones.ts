// How site-plan zones look, shared by the 3D map, the plan drawing and their legends. Presentation only:
// the zones and their areas come from the engine.
import type { SiteZoneKind } from '@massing/contracts';

export const SITE_ZONE_STYLE: Record<SiteZoneKind, { label: string; fill: string; stroke: string }> = {
  building: { label: 'Ground floor', fill: '#fbd5b5', stroke: '#d0773c' },
  'fire-lane': { label: 'Fire lane', fill: '#f6c9c4', stroke: '#c2413a' },
  driveway: { label: 'Driveway', fill: '#cfd2d8', stroke: '#6b7280' },
  garden: { label: 'Garden', fill: '#a8dbb2', stroke: '#3f8f55' },
  hardscape: { label: 'Paving', fill: '#ece9e2', stroke: '#a8a29e' },
};

/** Zones drawn on the ground; the building itself is the 3D massing. */
export const GROUND_ZONES: SiteZoneKind[] = ['garden', 'hardscape', 'driveway', 'fire-lane'];
