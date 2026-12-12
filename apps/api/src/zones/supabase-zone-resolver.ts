import type { LonLat } from '@massing/contracts';
import type { SupabaseClient } from '../supabase/supabase-client.js';
import type { PlotZoneCoverage, ZoneHit, ZoneResolver } from './zone-resolver.js';

interface ZoneRow { code: string; name: string; layer_id: string | null; accuracy: string | null }
interface PlotZoneRow extends ZoneRow { covers_plot: boolean }

/** Uses the in-force plan's zone layer through the `zone_at` RPC. */
export class SupabaseZoneResolver implements ZoneResolver {
  constructor(private readonly client: SupabaseClient) {}

  async zoneAt([lon, lat]: LonLat): Promise<ZoneHit | null> {
    const rows = await this.client.rpcJson<ZoneRow[]>('zone_at', { lon, lat, layer: null });
    const z = rows[0];
    return z ? { code: z.code, name: z.name, layer: z.layer_id, accuracy: z.accuracy } : null;
  }

  async zoneForPlot(plot: LonLat[]): Promise<PlotZoneCoverage> {
    return (await this.zoneForPlots([plot]))[0];
  }

  async zoneForPlots(plots: LonLat[][]): Promise<PlotZoneCoverage[]> {
    const candidates = plots.map((outline, index) => ({
      id: String(index),
      geometry: { type: 'Polygon', coordinates: [[...outline, outline[0]]] },
    }));
    const rows = await this.client.rpcJson<(PlotZoneRow & { plot_id: string })[]>('zone_coverages', { plots: candidates });
    const byPlot = new Map<string, typeof rows>();
    for (const row of rows) {
      const current = byPlot.get(row.plot_id) ?? [];
      current.push(row);
      byPlot.set(row.plot_id, current);
    }
    return plots.map((_, index) => {
      const plotRows = byPlot.get(String(index)) ?? [];
      const zones = plotRows.map((z) => ({ code: z.code, name: z.name, layer: z.layer_id, accuracy: z.accuracy }));
      if (zones.length === 0) return { status: 'outside', zones, coveringZone: null };
      const covering = plotRows.filter((z) => z.covers_plot);
      if (plotRows.length === 1 && covering.length === 1) return { status: 'single-zone', zones, coveringZone: zones[0] };
      return { status: 'crosses-zones', zones, coveringZone: null };
    });
  }
}
