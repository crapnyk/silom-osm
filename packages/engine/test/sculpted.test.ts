// Sculpted forms: plates that change with height. The road taper curves back only from the plot's roads; towers
// narrow or turn; every floor stays inside the legal envelope, so every option passes.
import { describe, expect, it } from 'vitest';
import type { Scheme } from '@massing/contracts';
import { area, difference, type MultiPoly, toLocal, type XY } from '@massing/geometry';
import { loadSculptedForms } from '../src/sculpted/sculpted-generator';
import { go, ll, origin, road } from './helpers';

const PLOT = ll([[0, 0], [70, 0], [70, 60], [0, 60]]); // road along y = 0
const local = (s: Scheme, i: number): MultiPoly => {
  let k = i;
  while (k > 0 && !s.floors[k].polys) k--;
  return (s.floors[k].polys as [number, number][][][]).map((poly) => poly.map((ring) => ring.map((p) => toLocal(origin, p) as XY)));
};
const ys = (mp: MultiPoly) => mp.flatMap((poly) => poly[0].map((p) => p[1]));
const xs = (mp: MultiPoly) => mp.flatMap((poly) => poly[0].map((p) => p[0]));
const sculpted = (r: ReturnType<typeof go>) => r.schemes.filter((s) => s.generator.id.startsWith('sculpted-'));

describe('sculpted forms', () => {
  const run = go(PLOT, [road([0], 30)]);

  it('every sculpted option passes, in both regimes, with families and shapes for the chart', () => {
    const forms = sculpted(run);
    expect(new Set(forms.map((s) => s.generator.id))).toEqual(new Set(['sculpted-curved-setback', 'sculpted-swept-setback', 'sculpted-tapered-tower', 'sculpted-twisting-tower']));
    for (const s of forms) {
      expect(s.pass, `${s.id}: ${s.checks.filter((c) => !c.pass && !c.advisory).map((c) => c.rule)}`).toBe(true);
      expect(s.generator.shape).toBeTruthy();
    }
    expect(forms.some((s) => s.regime === 'low')).toBe(true);
  });

  it('a road taper moves the road face back as it rises, and only the road face', () => {
    const s = run.schemes.find((x) => x.id === 'high-sculpted-swept-setback')!;
    const n = s.floors.length;
    const front = (i: number) => Math.min(...ys(local(s, i))); // distance of the face from the road
    const back = (i: number) => Math.max(...ys(local(s, i)));
    for (let i = 1; i < n; i++) expect(front(i)).toBeGreaterThanOrEqual(front(i - 1) - 0.05);
    const mid = Math.floor(n / 2);
    expect(front(mid) - front(0)).toBeGreaterThan(3);
    // the back stays put until the envelope cuts it
    expect(Math.abs(back(1) - back(0))).toBeLessThan(0.5);
  });

  it('on a corner plot both road faces curve back', () => {
    const r = go(ll([[0, 0], [60, 0], [60, 50], [0, 50]]), [road([0], 30), road([1], 20)]); // roads along y = 0 and x = 60
    const s = r.schemes.find((x) => x.id === 'high-sculpted-swept-setback')!;
    const mid = Math.floor(s.floors.length / 2);
    const [g, m] = [local(s, 0), local(s, mid)];
    expect(Math.min(...ys(m)) - Math.min(...ys(g))).toBeGreaterThan(2);
    expect(Math.max(...xs(g)) - Math.max(...xs(m))).toBeGreaterThan(2);
  });

  it('a tapered tower narrows floor by floor', () => {
    const s = run.schemes.find((x) => x.id === 'high-sculpted-tapered-tower')!;
    for (let i = 1; i < s.floors.length; i++) expect(s.floors[i].areaM2).toBeLessThanOrEqual(s.floors[i - 1].areaM2 + 0.5);
    expect(s.floors[Math.floor(s.floors.length * 0.75)].areaM2).toBeLessThan(s.floors[0].areaM2 * 0.8);
  });

  it('a twisting tower turns on every floor but keeps its area', () => {
    const s = run.schemes.find((x) => x.id === 'high-sculpted-twisting-tower')!;
    const [a, b] = [local(s, 1), local(s, 10)];
    expect(Math.abs(area(a) - area(b))).toBeLessThan(area(a) * 0.01);
    expect(area(difference(b, a))).toBeGreaterThan(area(a) * 0.03);
  });

  it('forms are data: a form with an unknown template or kind is refused', () => {
    expect(() => loadSculptedForms({ forms: [{ id: 'x', kind: 'twist', role: 'tower', template: 'blob', twistDegPerFloor: 1, cornerRadiusM: 1, label: 'x', summary: 'x' }] })).toThrow(/unknown template/);
    expect(() => loadSculptedForms({ forms: [{ id: 'x', kind: 'spiral', role: 'tower', label: 'x', summary: 'x', cornerRadiusM: 1 }] })).toThrow();
  });
});
