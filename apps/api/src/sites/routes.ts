import { BBox } from '@massing/contracts';
import { z } from 'zod';
import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';
import { parseWith } from '../http/validate.js';
import type { SiteService } from './site-service.js';

const BBoxParam = z.string().transform((s) => s.split(',').map(Number)).pipe(BBox);
export const SiteListQuery = z.object({ bbox: BBoxParam, buildingType: z.string().min(1) });
export const SiteQuery = z.object({ buildingType: z.string().min(1) });

const query = (url: URL) => Object.fromEntries(url.searchParams);

export function registerSiteRoutes(router: Router, sites: SiteService): void {
  router.get('/v1/sites', async ({ res, url }) => {
    const { bbox, buildingType } = parseWith(SiteListQuery, query(url));
    sendJson(res, 200, await sites.list(bbox, buildingType));
  });

  router.get('/v1/sites/:id', async ({ res, url, params }) => {
    const { buildingType } = parseWith(SiteQuery, query(url));
    sendJson(res, 200, await sites.get(params.id, buildingType));
  });
}
