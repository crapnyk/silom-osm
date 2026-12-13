// HTTP server: CORS, routing, and one place that turns errors into responses.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Container } from './container.js';
import { registerContextRoutes } from './context/routes.js';
import { registerDesignRoutes } from './designs/routes.js';
import { registerFootprintRoutes } from './footprints/routes.js';
import { registerFrontageRoutes } from './frontages/routes.js';
import { registerHealthRoutes } from './health/routes.js';
import { HttpError } from './http/errors.js';
import { applyCors, sendJson } from './http/http.js';
import { Router } from './http/router.js';
import { registerProgramRoutes } from './programs/routes.js';
import { registerRulesetRoutes } from './rulesets/routes.js';
import { registerSiteRoutes } from './sites/routes.js';
import { registerZoneRoutes } from './zones/routes.js';

export function buildRouter(c: Container): Router {
  const router = new Router();
  registerHealthRoutes(router, { contextConfigured: c.supabase !== null, rulesSource: c.config.rulesSource });
  registerProgramRoutes(router, c.programs);
  registerRulesetRoutes(router, c.rules);
  registerZoneRoutes(router, c.zones);
  registerDesignRoutes(router, c.designs);
  registerFootprintRoutes(router, c.footprints);
  registerSiteRoutes(router, c.sites);
  registerFrontageRoutes(router, c.supabase);
  registerContextRoutes(router, c.supabase);
  return router;
}

function sendError(res: ServerResponse, error: unknown): void {
  if (error instanceof HttpError) {
    sendJson(res, error.status, { error: error.message, code: error.code });
    return;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    sendJson(res, 504, { error: 'An upstream request timed out.', code: 'timeout' });
    return;
  }
  console.error('API request failed:', error instanceof Error ? error.stack : error);
  sendJson(res, 500, { error: 'API request failed.', code: 'internal' });
}

/** The request handler on its own: served by createApp locally, and by a serverless function in production. */
export function createHandler(c: Container): (req: IncomingMessage, res: ServerResponse) => void {
  const router = buildRouter(c);
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    if (!applyCors(req, res, c.config.allowedOrigin)) {
      sendJson(res, 403, { error: 'Origin is not allowed.', code: 'origin' });
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!(await router.handle(req, res, url))) sendJson(res, 404, { error: 'Route not found.', code: 'not-found' });
  };
  return (req, res) => { handle(req, res).catch((error: unknown) => sendError(res, error)); };
}

export function createApp(c: Container) {
  return createServer(createHandler(c));
}
