export function decodePostgresBytea(value: unknown): Buffer {
  if (typeof value !== 'string' || !/^\\x(?:[0-9a-f]{2})*$/i.test(value)) {
    throw new Error('Supabase returned an invalid vector tile.');
  }
  return Buffer.from(value.slice(2), 'hex');
}
