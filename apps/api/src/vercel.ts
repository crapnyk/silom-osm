// The API as the Vercel `api` service (vercel.json). The service is public under /api/* and receives the original
// path, so /api/v1/designs arrives as such: the prefix is stripped and the request goes to the same handler the local
// server uses. The mock parcels are bundled in; rule packs read from files (only without Supabase) ship in data/
// (see build.mjs). The API is built on the first request of an instance, and a failure to start is answered with
// its reason instead of crashing the function.
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { ParcelCollection } from '@massing/site';
import parcels from '../../../fixtures/parcels/silom-mock.geojson';
import { createHandler } from './app.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';
import { sendJson } from './http/http.js';

/** The public path the `api` service is mounted under (vercel.json rewrites). */
const MOUNT = '/api';

// built as CommonJS (build.mjs): Vercel loads the bundled handler as a CommonJS file
const here = __dirname;
let handler: ((req: IncomingMessage, res: ServerResponse) => void) | null = null;
let startError: string | null = null;

function start(): void {
  try {
    const config = loadConfig({ RULES_DIR: path.join(here, 'data', 'rules'), ...process.env });
    handler = createHandler(createContainer(config, { parcels: parcels as ParcelCollection }));
  } catch (error) {
    startError = error instanceof Error ? error.message : String(error);
    console.error('API failed to start:', error);
  }
}

export default function vercel(req: IncomingMessage, res: ServerResponse): void {
  if (!handler && !startError) start();
  if (!handler) { sendJson(res, 500, { error: `The API failed to start: ${startError}`, code: 'start-failed' }); return; }
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === MOUNT || url.pathname.startsWith(`${MOUNT}/`)) req.url = `${url.pathname.slice(MOUNT.length) || '/'}${url.search}`;
  handler(req, res);
}
