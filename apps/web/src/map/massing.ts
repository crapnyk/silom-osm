// Turns an engine result into 3D map features: the legal envelope as stacked height bands
// (terraces where the sky-plane leans back from a road) and a scheme's floors.
import type { Feature, FeatureCollection, MultiPolygon } from 'geojson';
import type { DesignResult } from '@massing/contracts';
import { GROUND_ZONES, SITE_ZONE_STYLE } from './site-zones';
import { drawnFloors } from '../results/floors';

export type MassingView = 'envelope' | string; // 'envelope' or a scheme id
export type MassingKind = 'envelope' | 'floor' | 'site';

type Polys = [number, number][][][];

function slab(polys: Polys, base: number, top: number, kind: MassingKind, label: string): Feature<MultiPolygon> {
  return {
    type: 'Feature',
    properties: { kind, base, top, label },
    // close every ring for GeoJSON
    geometry: { type: 'MultiPolygon', coordinates: polys.map((poly) => poly.map((ring) => [...ring, ring[0]])) },
  };
}

/** Features for one view: the selected regime's envelope, or one scheme's floors. */
export function massingGeoJson(result: DesignResult | null, view: MassingView): FeatureCollection {
  const features: Feature[] = [];
  if (result) {
    if (view === 'envelope') {
      const regime = result.regimes.find((r) => r.id === result.selectedRegime);
      for (const band of regime?.envelope ?? []) {
        features.push(slab(band.polys, band.z0, band.z1, 'envelope', `${band.z0.toFixed(1)}–${band.z1.toFixed(1)} m`));
      }
    } else {
      const scheme = result.schemes.find((s) => s.id === view);
      for (const floor of drawnFloors(scheme)) {
        features.push(slab(floor.polys, floor.z0, floor.z1, 'floor', `Floor ${floor.level}`));
      }
    }
  }
  return { type: 'FeatureCollection', features };
}

/** One option's floors, optionally inside the legal envelope of its own height class. */
export function massingScene(result: DesignResult | null, schemeId: string | null, showEnvelope: boolean): FeatureCollection {
  const features: Feature[] = [];
  if (result) {
    const scheme = result.schemes.find((s) => s.id === schemeId) ?? null;
    if (showEnvelope || !scheme) {
      const regime = result.regimes.find((r) => r.id === (scheme?.regime ?? result.selectedRegime));
      for (const band of regime?.envelope ?? []) features.push(slab(band.polys, band.z0, band.z1, 'envelope', `${band.z0.toFixed(1)}–${band.z1.toFixed(1)} m`));
    }
    for (const floor of drawnFloors(scheme)) features.push(slab(floor.polys, floor.z0, floor.z1, 'floor', `Floor ${floor.level}`));
    // the option's site plan on the ground: garden, paving, driveway and fire lane
    for (const zone of scheme?.site.zones ?? []) {
      if (!GROUND_ZONES.includes(zone.kind)) continue;
      const f = slab(zone.polys, 0, 0, 'site', SITE_ZONE_STYLE[zone.kind].label);
      f.properties = { ...f.properties, zone: zone.kind, color: SITE_ZONE_STYLE[zone.kind].fill, outline: SITE_ZONE_STYLE[zone.kind].stroke };
      features.push(f);
    }
  }
  return { type: 'FeatureCollection', features };
}

/** [west, south, east, north] of a plot, for framing the camera. */
export function plotBounds(points: [number, number][]): [number, number, number, number] | null {
  if (points.length < 3) return null;
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}
