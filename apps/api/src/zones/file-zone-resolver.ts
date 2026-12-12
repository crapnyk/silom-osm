// Node only: reads zone GeoJSON from rules/zones (offline runs and tests).
import fs from 'node:fs/promises';
import path from 'node:path';
import type { LonLat } from '@massing/contracts';
import { area, intersection, makeFrame, pointInPolygon, toLocal, type MultiPoly } from '@massing/geometry';
import type { PlotZoneCoverage, ZoneHit, ZoneResolver } from './zone-resolver.js';

interface ZoneFeature {
  properties: { code: string; name: string; planVersion?: string; accuracy?: string };
  geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };
}

export class FileZoneResolver implements ZoneResolver {
  private features: Promise<ZoneFeature[]> | null = null;

  constructor(private readonly zonesDir: string) {}

  private load(): Promise<ZoneFeature[]> {
    this.features ??= (async () => {
      const files = (await fs.readdir(this.zonesDir)).filter((f) => f.endsWith('.geojson')).sort();
      const all = await Promise.all(files.map(async (f) => JSON.parse(await fs.readFile(path.join(this.zonesDir, f), 'utf8')).features as ZoneFeature[]));
      return all.flat();
    })();
    return this.features;
  }

  async zoneAt(point: LonLat): Promise<ZoneHit | null> {
    for (const f of await this.load()) {
      const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      if (polygons.some((poly) => pointInPolygon(point, poly))) {
        return { code: f.properties.code, name: f.properties.name, layer: f.properties.planVersion ?? null, accuracy: f.properties.accuracy ?? null };
      }
    }
    return null;
  }

  async zoneForPlot(plot: LonLat[]): Promise<PlotZoneCoverage> {
    const frame = makeFrame(plot);
    const localPlot: MultiPoly = [[plot.map((p) => toLocal(frame, p))]];
    const plotArea = area(localPlot);
    const overlaps: { hit: ZoneHit; area: number }[] = [];

    for (const f of await this.load()) {
      const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      const zone: MultiPoly = polygons.map((poly) => poly.map((ring) => ring.map((p) => toLocal(frame, p as LonLat))));
      const overlapArea = area(intersection(localPlot, zone));
      if (overlapArea > 0) {
        overlaps.push({
          hit: { code: f.properties.code, name: f.properties.name, layer: f.properties.planVersion ?? null, accuracy: f.properties.accuracy ?? null },
          area: overlapArea,
        });
      }
    }

    const zones = overlaps.map(({ hit }) => hit);
    if (zones.length === 0) return { status: 'outside', zones, coveringZone: null };
    const covering = overlaps.filter(({ area: overlapArea }) => plotArea - overlapArea <= 0.1); // Clip rounding tolerance, not a planning allowance.
    if (zones.length === 1 && covering.length === 1) return { status: 'single-zone', zones, coveringZone: zones[0] };
    return { status: 'crosses-zones', zones, coveringZone: null };
  }

  async zoneForPlots(plots: LonLat[][]): Promise<PlotZoneCoverage[]> {
    return Promise.all(plots.map((plot) => this.zoneForPlot(plot)));
  }
}
