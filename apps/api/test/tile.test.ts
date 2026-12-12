import { describe, expect, it } from 'vitest';
import { decodePostgresBytea } from '../src/context/tile';

describe('PostgreSQL bytea tile responses', () => {
  it('decodes the JSON hex representation into tile bytes', () => {
    expect(decodePostgresBytea('\\x0001fe')).toEqual(Buffer.from([0, 1, 254]));
    expect(decodePostgresBytea('\\x')).toEqual(Buffer.alloc(0));
  });

  it('rejects unexpected representations', () => {
    expect(() => decodePostgresBytea({ data: '\\x0001' })).toThrow(/invalid vector tile/);
    expect(() => decodePostgresBytea('\\xabc')).toThrow(/invalid vector tile/);
  });
});
