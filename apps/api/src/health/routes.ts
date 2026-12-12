import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';

export function registerHealthRoutes(router: Router, status: { contextConfigured: boolean; rulesSource: string }): void {
  router.get('/healthz', ({ res }) => sendJson(res, 200, { ok: true, configured: status.contextConfigured, rulesSource: status.rulesSource }));
}
