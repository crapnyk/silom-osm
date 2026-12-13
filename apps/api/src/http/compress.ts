import type { IncomingMessage } from 'node:http';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

/** Bodies smaller than this go as they are: compressing them saves less than it costs. */
const MIN_BYTES = 1024;
/** Brotli quality: 5 compresses JSON close to the best levels in a fraction of the time. */
const BROTLI_QUALITY = 5;

export interface Encoded { body: Buffer; encoding?: 'br' | 'gzip' }

/** The body compressed with the best encoding the client accepts (design runs are megabytes of coordinates). */
export function encodeFor(req: IncomingMessage | undefined, body: Buffer): Encoded {
  const accepts = String(req?.headers['accept-encoding'] ?? '');
  if (body.length < MIN_BYTES) return { body };
  if (/\bbr\b/.test(accepts)) {
    return { body: brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY, [constants.BROTLI_PARAM_SIZE_HINT]: body.length } }), encoding: 'br' };
  }
  if (/\bgzip\b/.test(accepts)) return { body: gzipSync(body), encoding: 'gzip' };
  return { body };
}
