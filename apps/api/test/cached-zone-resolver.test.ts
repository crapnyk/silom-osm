import { describe, expect, it } from 'vitest';
import { CachedZoneResolver } from '../src/zones/cached-zone-resolver';
import type { ZoneResolver } from '../src/zones/zone-resolver';

const counting = (fail = false) => {
  const inner = {
    calls: 0,
    async zoneAt() { inner.calls++; if (fail) throw new Error('down'); return { code: 'P5', name: 'P.5', layer: null, accuracy: null }; },
    async zoneForPlot() { inner.calls++; if (fail) throw new Error('down'); return { status: 'single-zone' as const, zones: [{ code: 'P5', name: 'P.5', layer: null, accuracy: null }], coveringZone: { code: 'P5', name: 'P.5', layer: null, accuracy: null } }; },
    async zoneForPlots(plots: [number, number][][]) { return Promise.all(plots.map(() => this.zoneForPlot())); },
  };
  return inner satisfies ZoneResolver;
};

describe('CachedZoneResolver', () => {
  it('looks a point up once, including concurrent asks', async () => {
    const inner = counting();
    const zones = new CachedZoneResolver(inner, 10);
    await Promise.all([zones.zoneAt([100.53, 13.72]), zones.zoneAt([100.53, 13.72]), zones.zoneAt([100.5300000001, 13.72])]);
    expect(inner.calls).toBe(1);
  });

  it('forgets failures and evicts the least recently used point', async () => {
    const failing = new CachedZoneResolver(counting(true), 10);
    await expect(failing.zoneAt([1, 1])).rejects.toThrow('down');
    const inner = counting();
    const zones = new CachedZoneResolver(inner, 2);
    await zones.zoneAt([1, 1]); await zones.zoneAt([2, 2]); await zones.zoneAt([1, 1]); await zones.zoneAt([3, 3]);
    await zones.zoneAt([1, 1]); // kept: used recently
    expect(inner.calls).toBe(3);
    await zones.zoneAt([2, 2]); // evicted
    expect(inner.calls).toBe(4);
  });

  it('caches full-plot zone checks', async () => {
    const inner = counting();
    const zones = new CachedZoneResolver(inner, 10);
    const plot: [number, number][] = [[100.53, 13.72], [100.531, 13.72], [100.531, 13.721]];
    await Promise.all([zones.zoneForPlot(plot), zones.zoneForPlot(plot)]);
    expect(inner.calls).toBe(1);
  });
});
