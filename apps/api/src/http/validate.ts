import type { ZodType } from 'zod';
import { BadRequestError } from './errors.js';

/** Parses input against a contract; the first problem becomes a 400 with its field path. */
export function parseWith<T>(schema: ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
  throw new BadRequestError(`${where}${issue?.message ?? 'Invalid request.'}`);
}
