import type { Parcel } from '@massing/contracts';
import type { SupabaseClient } from '../supabase/supabase-client.js';

export interface BuildingConflictCheck {
  snapshotId: string;
  snapshotFetchedAt: string;
  conflicts: Set<string>;
}

interface ConflictRow {
  snapshot_id: string;
  snapshot_fetched_at: string;
  parcel_id: string | null;
}

export class LiveBuildingChecker {
  constructor(private readonly client: SupabaseClient) {}

  async check(parcels: Parcel[]): Promise<BuildingConflictCheck | null> {
    const candidates = parcels.map((parcel) => ({
      id: parcel.id,
      geometry: { type: 'Polygon', coordinates: [[...parcel.outline, parcel.outline[0]]] },
    }));
    const rows = await this.client.rpcJson<ConflictRow[]>('candidate_building_conflicts', { candidates });
    const snapshot = rows[0];
    if (!snapshot) return null;
    return {
      snapshotId: snapshot.snapshot_id,
      snapshotFetchedAt: snapshot.snapshot_fetched_at,
      conflicts: new Set(rows.flatMap((r) => r.parcel_id ? [r.parcel_id] : [])),
    };
  }
}
