// The API as one Vercel serverless function (Build Output API, see scripts/build-vercel.mjs). Every /api/* request
// is routed here with its path in __path; the handler is the same one the local server uses. Rule packs and parcels
// that are read from files ship beside this bundle; the container is built once per warm instance.
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from './app.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const handler = createHandler(createContainer(loadConfig({
  RULES_DIR: path.join(here, 'data', 'rules'),
  PARCELS_FILE: path.join(here, 'data', 'parcels.geojson'),
  ...process.env,
})));

export default function vercel(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const routed = url.searchParams.get('__path');
  if (routed !== null) {
    url.searchParams.delete('__path');
    req.url = `/${routed.replace(/^\/+/, '')}${url.search}`;
  } else if (url.pathname.startsWith('/api/')) {
    req.url = `${url.pathname.slice(4)}${url.search}`;
  }
  handler(req, res);
}
