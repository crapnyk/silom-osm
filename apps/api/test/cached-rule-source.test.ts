import { describe, expect, it } from 'vitest';
import { CachedRuleSource, type RuleSource } from '@massing/rules';

describe('CachedRuleSource (decorator)', () => {
  it('reuses an answer within the TTL and asks again after it', async () => {
    let calls = 0, t = 0;
    const inner: RuleSource = { load: async () => { calls++; return []; } };
    const cached = new CachedRuleSource(inner, 1000, () => t);
    await cached.load(); await cached.load({});
    expect(calls).toBe(1);
    await cached.load({ 'bkk-plan': '2556.0.1' });
    expect(calls).toBe(2); // a different selection is a different answer
    t = 1001;
    await cached.load();
    expect(calls).toBe(3);
  });

  it('never caches a failure', async () => {
    let calls = 0;
    const inner: RuleSource = { load: async () => { calls++; if (calls === 1) throw new Error('down'); return []; } };
    const cached = new CachedRuleSource(inner, 60_000);
    await expect(cached.load()).rejects.toThrow('down');
    await expect(cached.load()).resolves.toEqual([]);
  });
});
