import { BadRequestError, ServiceUnavailableError } from '../http/errors.js';
import type { Router } from '../http/router.js';
import type { SupabaseClient } from '../supabase/supabase-client.js';
import { decodePostgresBytea } from './tile.js';

const MAX_ZOOM = 22;

/** Vector tiles of the surrounding OSM buildings and roads. */
export function registerContextRoutes(router: Router, supabase: SupabaseClient | null): void {
  router.get('/v1/context/tiles/:z/:x/:y', async ({ res, params }) => {
    if (!supabase) throw new ServiceUnavailableError('3D context needs Supabase; it is not configured.');
    const [z, x, y] = [params.z, params.x, params.y].map(Number);
    if (![z, x, y].every(Number.isInteger) || z < 0 || z > MAX_ZOOM || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
      throw new BadRequestError('Invalid tile coordinates.');
    }
    const tile = decodePostgresBytea(await supabase.rpcJson<unknown>('site_tile', { z, x, y }));
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
    res.end(tile);
  });
}
