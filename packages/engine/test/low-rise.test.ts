// Low-rise forms spread the floor-area cap over every floor under the height limit.
import { describe, expect, it } from 'vitest';
import { go, ll, road } from './helpers';

// 100 m x 100 m: one full-footprint floor would nearly use the whole low-rise floor-area cap
const BIG = ll([[0, 0], [100, 0], [100, 100], [0, 100]]);

describe('low-rise forms on a large plot', () => {
  const r = go(BIG, [road([0], 30)]);
  const low = r.regimes.find((g) => g.id === 'low')!;
  const options = r.schemes.filter((s) => s.regime === 'low');

  it('use several floors under the height limit, not one wide floor', () => {
    expect(options.length).toBeGreaterThan(0);
    for (const s of options) {
      expect(s.floors.length).toBeGreaterThan(3);
      expect(s.heightM).toBeLessThan(low.heightCapM!);
      expect(s.gfaM2).toBeLessThanOrEqual(low.gfaCapM2 + 1e-6);
      expect(s.pass).toBe(true);
    }
  });

  it('the full block reaches close to the floor-area cap and leaves open ground', () => {
    const block = options.find((s) => s.generator.id === 'podium-tower')!;
    expect(block.gfaM2).toBeGreaterThan(0.9 * low.gfaCapM2);
    expect(block.openSpaceRatio).toBeGreaterThan(0.5);
  });
});
