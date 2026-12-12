import { DesignRequest } from '@massing/contracts';
import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';
import { parseWith } from '../http/validate.js';
import type { DesignService } from './design-service.js';

export function registerDesignRoutes(router: Router, designs: DesignService): void {
  router.post('/v1/designs', async ({ res, body }) => {
    const run = await designs.create(parseWith(DesignRequest, await body()));
    sendJson(res, 201, run);
  });

  router.get('/v1/designs/:id', async ({ res, params }) => {
    sendJson(res, 200, await designs.get(params.id));
  });
}
