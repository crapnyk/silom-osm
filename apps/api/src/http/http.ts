import type { IncomingMessage, ServerResponse } from 'node:http';
import { encodeFor } from './compress.js';
import { BadRequestError } from './errors.js';

// a floor-plan request carries one option's floors and site plan (tens of kB); this still caps abuse
const BODY_LIMIT = 512 * 1024;

export function sendJson(res: ServerResponse, status: number, body: unknown, cache = 'no-store'): void {
  const { body: out, encoding } = encodeFor(res.req, Buffer.from(JSON.stringify(body), 'utf8'));
  const vary = [res.getHeader('Vary'), 'Accept-Encoding'].filter(Boolean).join(', '); // keep Origin from CORS
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
    Vary: vary,
    ...(encoding ? { 'Content-Encoding': encoding } : {}),
  });
  res.end(out);
}

/** Whether an Origin header names this server's own host: the web app served from the same deployment. */
function sameOrigin(origin: string, req: IncomingMessage): boolean {
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

/** Sets CORS headers; false when the origin is neither the allowed web origin nor this server's own. */
export function applyCors(req: IncomingMessage, res: ServerResponse, allowedOrigin: string): boolean {
  const origin = req.headers.origin;
  if (origin && origin !== allowedOrigin && !sameOrigin(origin, req)) return false;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  return true;
}

export async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += data.length;
    if (size > BODY_LIMIT) throw new BadRequestError('Request body is too large.');
    chunks.push(data);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new BadRequestError('Request body must be valid JSON.');
  }
}
