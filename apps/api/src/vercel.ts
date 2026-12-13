// The API as the Vercel `api` service (vercel.json). The service is public under /api/* and receives the original
// path, so /api/v1/designs arrives as such: the prefix is stripped and the request goes to the same handler the local
// server uses. Rule packs and parcels read from files ship beside this bundle in data/ (see build.mjs); the container
// is built once per warm instance.
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from './app.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';

/** The public path the `api` service is mounted under (vercel.json rewrites). */
const MOUNT = '/api';

const here = path.dirname(fileURLToPath(import.meta.url));
const handler = createHandler(createContainer(loadConfig({
  RULES_DIR: path.join(here, 'data', 'rules'),
  PARCELS_FILE: path.join(here, 'data', 'parcels.geojson'),
  ...process.env,
})));

export default function vercel(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === MOUNT || url.pathname.startsWith(`${MOUNT}/`)) req.url = `${url.pathname.slice(MOUNT.length) || '/'}${url.search}`;
  handler(req, res);
}
