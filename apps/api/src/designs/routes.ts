import { DesignRequest, FloorPlanRequest } from '@massing/contracts';
import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';
import { parseWith } from '../http/validate.js';
import type { DesignService } from './design-service.js';

export function registerDesignRoutes(router: Router, designs: DesignService): void {
  router.post('/v1/designs', async ({ res, body }) => {
    const run = await designs.create(parseWith(DesignRequest, await body()));
    sendJson(res, 201, run);
  });

  // one option's floor plans; the request carries the run's request and the option, so no stored run is needed
  router.post('/v1/floor-plans', async ({ res, body }) => {
    sendJson(res, 200, await designs.floorPlans(parseWith(FloorPlanRequest, await body())));
  });

  router.get('/v1/designs/:id', async ({ res, params }) => {
    sendJson(res, 200, await designs.get(params.id));
  });
}
