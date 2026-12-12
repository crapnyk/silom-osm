import { z } from 'zod';
import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';
import { parseWith } from '../http/validate.js';
import type { ZoneResolver } from './zone-resolver.js';

export const ZoneLookupRequest = z.object({ lon: z.number().min(-180).max(180), lat: z.number().min(-90).max(90) });

export function registerZoneRoutes(router: Router, zones: ZoneResolver): void {
  router.post('/v1/zones/lookup', async ({ res, body }) => {
    const { lon, lat } = parseWith(ZoneLookupRequest, await body());
    sendJson(res, 200, await zones.zoneAt([lon, lat]));
  });
}
