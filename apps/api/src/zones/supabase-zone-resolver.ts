import type { LonLat } from '@massing/contracts';
import type { SupabaseClient } from '../supabase/supabase-client.js';
import type { ZoneHit, ZoneResolver } from './zone-resolver.js';

interface ZoneRow { code: string; name: string; layer_id: string | null; accuracy: string | null }

/** Uses the in-force plan's zone layer through the `zone_at` RPC. */
export class SupabaseZoneResolver implements ZoneResolver {
  constructor(private readonly client: SupabaseClient) {}

  async zoneAt([lon, lat]: LonLat): Promise<ZoneHit | null> {
    const rows = await this.client.rpcJson<ZoneRow[]>('zone_at', { lon, lat, layer: null });
    const z = rows[0];
    return z ? { code: z.code, name: z.name, layer: z.layer_id, accuracy: z.accuracy } : null;
  }
}
