// The explored option set: variants per form, no duplicates, and the trade-offs marked.
import { describe, expect, it } from 'vitest';
import { go, ll, road } from './helpers';

const RECT = ll([[0, 0], [40, 0], [40, 60], [0, 60]]);

describe('option variants', () => {
  const r = go(RECT, [road([0], 30)]);

  it('explores several options per form, and keeps each form\'s base option', () => {
    expect(r.schemes.length).toBeGreaterThan(10);
    for (const id of ['high-podium-tower', 'high-stepped-slab', 'high-slim-tower', 'low-podium-tower']) expect(r.schemes.map((s) => s.id)).toContain(id);
    expect(new Set(r.schemes.map((s) => s.id)).size).toBe(r.schemes.length);
  });

  it('lists no two options that are the same building', () => {
    // within one form and position, equal figures mean the same building; across shapes they need not
    const keys = r.schemes.map((s) => `${s.generator.id}|${s.variant.placement ?? ''}|${s.regime}|${Math.round(s.gfaM2)}|${s.heightM.toFixed(1)}|${Math.round(s.footprintM2)}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('labels each variant by its design choices', () => {
    const variants = r.schemes.filter((s) => Object.keys(s.variant.params).length);
    expect(variants.length).toBeGreaterThan(0);
    for (const v of variants) expect(v.variant.label).toMatch(/m² tower floors|podium|% coverage/);
  });

  it('marks as trade-offs exactly the passing options no lower-or-equal option beats on floor area', () => {
    const passing = r.schemes.filter((s) => s.pass && s.floors.length);
    for (const s of passing) {
      const beaten = passing.some((o) => o !== s && o.heightM <= s.heightM + 0.05 && o.gfaM2 > s.gfaM2 + 1);
      expect(s.tradeOff, s.id).toBe(!beaten);
    }
    expect(r.schemes.find((s) => s.id === r.recommended)!.tradeOff).toBe(true);
  });

  it('every variant still passes the rules', () => {
    for (const s of r.schemes) expect(s.pass, s.id).toBe(true);
  });
});

describe('podium + tower variants', () => {
  it('with no podium, the tower starts at the ground and keeps its floor size', () => {
    const r = go(ll([[0, 0], [80, 0], [80, 90], [0, 90]]), [road([0], 30)]);
    const noPodium = r.schemes.filter((s) => s.generator.id === 'podium-tower' && s.variant.params.podiumFloors === 0);
    for (const s of noPodium) expect(s.floors[0].areaM2).toBeLessThanOrEqual(s.variant.params.towerPlateM2 + 1);
  });
});
