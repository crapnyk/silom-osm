import type { LonLat } from '@massing/contracts';

export interface ZoneHit { code: string; name: string; layer: string | null; accuracy: string | null }

/** Finds the planning zone at a point. Implementations: Supabase `zone_at`, zone GeoJSON files. */
export interface ZoneResolver {
  zoneAt(point: LonLat): Promise<ZoneHit | null>;
}
