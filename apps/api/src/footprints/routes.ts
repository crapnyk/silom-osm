import { FootprintPreviewRequest } from '@massing/contracts';
import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';
import { parseWith } from '../http/validate.js';
import type { FootprintService } from './footprint-service.js';

export function registerFootprintRoutes(router: Router, footprints: FootprintService): void {
  router.post('/v1/footprints/preview', async ({ res, body }) => {
    sendJson(res, 200, footprints.preview(parseWith(FootprintPreviewRequest, await body()).shapes));
  });
}
