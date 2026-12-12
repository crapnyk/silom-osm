// Node only: reads zone GeoJSON from rules/zones (offline runs and tests).
import fs from 'node:fs/promises';
import path from 'node:path';
import type { LonLat } from '@massing/contracts';
import { pointInPolygon } from '@massing/geometry';
import type { ZoneHit, ZoneResolver } from './zone-resolver.js';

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
}
