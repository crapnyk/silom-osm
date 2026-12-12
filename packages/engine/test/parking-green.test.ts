// Parking and green area: limits come from the packs, design assumptions from the program.
import { describe, expect, it } from 'vitest';
import type { DesignResult, Scheme } from '@massing/contracts';
import { catalog, go, ll, road, withDraft } from './helpers';

const RECT = ll([[0, 0], [40, 0], [40, 60], [0, 60]]);
const row = (s: Scheme, rule: string) => s.checks.find((c) => c.rule === rule);
const rule = (r: DesignResult, id: string) => r.rules.find((x) => x.id === id);

describe('parking', () => {
  it('a condo needs the larger of the floor-area and per-unit counts', () => {
    const r = go(RECT, [road([0], 30)]);
    for (const s of r.schemes) {
      // default units are 35 m², under the 60 m² per-unit threshold, so the floor-area basis applies
      expect(row(s, 'parking_residential')!.check).toContain(`${Math.ceil(s.gfaM2 / 120).toLocaleString('en-US')} spaces`);
    }
    const big = go(RECT, [road([0], 30)], { program: catalog.resolve('condo', { unitM2: 80 })! });
    const s = big.schemes[0];
    expect(row(s, 'parking_residential')!.check).toContain(`${s.units!.toLocaleString('en-US')} spaces`);
  });

  it('spaces beyond the accepted basements are flagged for review, not failed', () => {
    const r = go(RECT, [road([0], 30)], { program: catalog.resolve('condo', { maxBasementLevels: 0 })! });
    const s = r.schemes[0];
    const p = row(s, 'parking_residential')!;
    expect(p).toMatchObject({ pass: false, advisory: true });
    expect(p.actual).toMatch(/parking deck/);
    expect(s.pass).toBe(s.checks.filter((c) => !c.advisory).every((c) => c.pass));
  });

  it('office and hotel use their own bases', () => {
    const office = go(RECT, [road([0], 30)], { buildingType: 'office' }).schemes[0];
    expect(row(office, 'parking_office')!.check).toContain(`${Math.ceil(office.gfaM2 / 120).toLocaleString('en-US')} spaces`);
    const hotel = go(RECT, [road([0], 30)], { buildingType: 'hotel' }).schemes[0];
    expect(row(hotel, 'parking_hotel')!.check).toContain(`${Math.ceil(hotel.units! / 5).toLocaleString('en-US')} spaces`);
  });

  it('is listed under parking, labelled to verify', () => {
    expect(rule(go(RECT, [road([0], 30)]), 'parking_residential')).toMatchObject({ topic: 'parking', verified: 'to-verify', pack: 'mr7@2537.0.1' });
  });
});

describe('green area', () => {
  it('every condo option it applies to keeps enough garden; small ones are under the unit threshold', () => {
    const r = go(RECT, [road([0], 30)]);
    for (const s of r.schemes) {
      const g = row(s, 'green_area_residential');
      if (g) expect(g).toMatchObject({ pass: true });
      else expect(s.units!).toBeLessThan(80);
    }
    expect(rule(r, 'green_area_residential')).toMatchObject({ topic: 'open-space', verified: 'to-verify' });
  });

  it('the garden is measured on the site plan and every option holds it', () => {
    const r = go(RECT, [road([0], 30)]);
    for (const s of r.schemes) {
      const garden = s.site.zones.filter((z) => z.kind === 'garden').reduce((t, z) => t + z.areaM2, 0);
      expect(s.site.gardenM2).toBeCloseTo(garden, 3);
      const g = row(s, 'green_area_residential');
      if (g) expect(g.actual).toContain('garden on the site plan');
    }
  });

  it('does not apply below its unit threshold or to offices', () => {
    const r = go(RECT, [road([0], 30)], withDraft('onep-green', (p) => { (p.rules[0] as { minUnits: number }).minUnits = 100_000; }));
    for (const s of r.schemes) expect(row(s, 'green_area_residential')).toBeUndefined();
    expect(rule(go(RECT, [road([0], 30)], { buildingType: 'office' }), 'green_area_residential')).toBeUndefined();
  });
});
