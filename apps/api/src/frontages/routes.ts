import { LonLat, MAX_PLOT_VERTICES } from '@massing/contracts';
import { z } from 'zod';
import { ServiceUnavailableError } from '../http/errors.js';
import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';
import { parseWith } from '../http/validate.js';
import type { SupabaseClient } from '../supabase/supabase-client.js';

const closed = (ring: [number, number][]) => ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];

export const FrontageLookupRequest = z.object({
  plot: z.object({
    type: z.literal('Polygon'),
    coordinates: z.tuple([z.array(LonLat).min(4).max(MAX_PLOT_VERTICES + 1).refine(closed, 'Plot polygon ring must be closed.')]),
  }),
  buffer_m: z.number().min(0).max(100).default(20),
});

/** Roads near each plot edge, as frontage suggestions. */
export function registerFrontageRoutes(router: Router, supabase: SupabaseClient | null): void {
  router.post('/v1/frontages/lookup', async ({ res, body }) => {
    if (!supabase) throw new ServiceUnavailableError('Frontage suggestions need Supabase; it is not configured.');
    sendJson(res, 200, await supabase.rpcJson('frontage_roads', parseWith(FrontageLookupRequest, await body())));
  });
}
