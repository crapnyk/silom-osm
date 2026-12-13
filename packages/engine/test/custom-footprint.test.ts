// The designer's own footprint: kept as drawn, the checklist says which rules it breaks; fitted, it complies.
import { describe, expect, it } from 'vitest';
import { go, ll, polygon, road, tryRun } from './helpers';

const PLOT = ll([[0, 0], [60, 0], [60, 50], [0, 50]]);
const ROADS = [road([0], 30)];
const byGen = (r: ReturnType<typeof go>, id: string, regime = 'high') => r.schemes.find((s) => s.generator.id === id && s.regime === regime)!;
const failed = (s: { checks: { rule: string; pass: boolean; advisory?: boolean }[] }) => s.checks.filter((c) => !c.pass && !c.advisory).map((c) => c.rule);

describe('a footprint of the designer\'s own', () => {
  it('well inside the plot: both forms keep the shape and pass', () => {
    const r = go(PLOT, ROADS, { footprint: polygon([[22, 18], [38, 18], [38, 32], [22, 32]]) });
    const drawn = byGen(r, 'custom-as-drawn'), fitted = byGen(r, 'custom-fitted');
    expect(drawn.floors[0].areaM2).toBeCloseTo(16 * 14, 0);
    expect(drawn.pass, failed(drawn).join()).toBe(true);
    expect(fitted.pass).toBe(true);
    expect(drawn.generator.family).toBe('custom');
  });

  it('over the setbacks: as drawn it fails the setbacks, fitted it is cut back and passes', () => {
    // an L that runs right up to the road and the side boundary
    const r = go(PLOT, ROADS, { footprint: polygon([[0, 0], [40, 0], [40, 15], [15, 15], [15, 45], [0, 45]]) });
    const drawn = byGen(r, 'custom-as-drawn'), fitted = byGen(r, 'custom-fitted');
    expect(drawn.pass).toBe(false);
    expect(failed(drawn)).toContain('setbacks');
    expect(fitted.pass, failed(fitted).join()).toBe(true);
    expect(fitted.footprintM2).toBeLessThan(drawn.footprintM2);
  });

  it('outside the plot: as drawn it fails the inside-the-plot check', () => {
    const r = go(PLOT, ROADS, { footprint: polygon([[40, 20], [80, 20], [80, 40], [40, 40]]) });
    expect(failed(byGen(r, 'custom-as-drawn'))).toContain('inside');
  });

  it('an outline that crosses itself is refused with a reason', () => {
    const r = tryRun(PLOT, ROADS, { footprint: polygon([[10, 10], [40, 40], [40, 10], [10, 40]]) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('footprint-shape-invalid');
  });

  it('without a footprint, no footprint options are listed', () => {
    expect(go(PLOT, ROADS).schemes.some((s) => s.generator.family === 'custom')).toBe(false);
  });
});
