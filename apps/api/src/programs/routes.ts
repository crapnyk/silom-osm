import type { ProgramCatalog } from '@massing/engine';
import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';

/** Building types and their default design assumptions; the UI lists these, it does not define them. */
export function registerProgramRoutes(router: Router, programs: ProgramCatalog): void {
  router.get('/v1/programs', ({ res }) => sendJson(res, 200, programs.list(), 'public, max-age=300'));
}
