// The ground-floor test fit: building, fire lane, driveway, garden and hardscape tile the plot.
import { describe, expect, it } from 'vitest';
import type { Scheme } from '@massing/contracts';
import { go, ll, road } from './helpers';

const RECT = ll([[0, 0], [40, 0], [40, 60], [0, 60]]);
const zone = (s: Scheme, kind: string) => s.site.zones.filter((z) => z.kind === kind).reduce((t, z) => t + z.areaM2, 0);

describe('site plan', () => {
  const r = go(RECT, [road([0], 30)]);

  it('zones tile the plot without overlap', () => {
    for (const s of r.schemes) {
      const sum = s.site.zones.reduce((t, z) => t + z.areaM2, 0);
      expect(sum).toBeCloseTo(r.plotAreaM2, 0);
      expect(zone(s, 'building')).toBeCloseTo(s.footprintM2, 0);
    }
  });

  it('high-rise options keep the fire lane clear on every side, podium included', () => {
    for (const s of r.schemes.filter((x) => x.regime === 'high')) {
      expect(s.site.minClearanceM).toBeGreaterThanOrEqual(6 - 0.02);
      expect(zone(s, 'fire-lane')).toBeGreaterThan(0);
      expect(s.checks.find((c) => c.rule === 'highrise_fire_lane')).toMatchObject({ pass: true });
    }
  });

  it('low-rise options have no fire lane but a driveway from the road', () => {
    for (const s of r.schemes.filter((x) => x.regime === 'low')) {
      expect(zone(s, 'fire-lane')).toBe(0);
      expect(zone(s, 'driveway')).toBeGreaterThan(0);
      expect(s.checks.find((c) => c.rule === 'highrise_fire_lane')).toBeUndefined();
    }
  });

  it('every option the green-area rule applies to holds its garden', () => {
    const rows = r.schemes.map((s) => s.checks.find((c) => c.rule === 'green_area_residential')).filter(Boolean);
    expect(rows.length).toBeGreaterThan(0); // the larger options pass the 80-unit threshold
    for (const row of rows) expect(row).toMatchObject({ pass: true });
  });
});
