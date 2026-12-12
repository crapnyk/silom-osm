// Distinct footprint shapes: each fits inside what the rules allow, sits where it was placed, and passes.
import { describe, expect, it } from 'vitest';
import type { Scheme } from '@massing/contracts';
import { area, difference, toLocal, type XY } from '@massing/geometry';
import { loadShapes, ShapeGenerator } from '../src/shapes/shape-generator';
import { solveSize, TEMPLATES } from '../src/shapes/templates';
import { go, ll, origin, road } from './helpers';

// a large plot on a 30 m road along its south edge (y = 0), so every shape has room
const BIG = ll([[0, 0], [90, 0], [90, 80], [0, 80]]);

/** Centroid of an option's ground floor in local metres. */
function groundCentre(s: Scheme): XY {
  const ring = s.floors[0].polys![0][0].map((p) => toLocal(origin, p as [number, number]));
  const n = ring.length;
  return [ring.reduce((t, p) => t + p[0], 0) / n, ring.reduce((t, p) => t + p[1], 0) / n];
}

describe('footprint templates', () => {
  it('reach their target area, and smaller sizes sit inside larger ones', () => {
    for (const spec of loadShapes()) {
      const t = TEMPLATES[spec.template];
      const L = solveSize(t, spec.params, 3000)!;
      expect(L, spec.id).not.toBeNull();
      expect(area(t.build(L, spec.params))).toBeCloseTo(3000, 0);
      // the fitter relies on this for nested templates: a size below one that fits also fits
      const parts = (k: number) => t.parts(k, spec.params).map((q) => [q]);
      const small = Math.max(t.minL(spec.params), L * 0.8);
      const inside = area(difference(parts(small), parts(L))) < 1e-6;
      expect(inside, `${spec.id}: nested is ${t.nested !== false}`).toBe(t.nested !== false);
      expect(new ShapeGenerator(spec).id).toBe(`shape-${spec.id}`);
    }
  });
});

describe('distinct shapes on a plot', () => {
  const r = go(BIG, [road([0], 30)]);
  const shapes = r.schemes.filter((s) => s.generator.id.startsWith('shape-'));

  it('offers towers and blocks of several shapes, and every one passes the rules', () => {
    const forms = new Set(shapes.map((s) => s.generator.id));
    expect(forms.size).toBeGreaterThanOrEqual(8);
    for (const id of ['shape-y-tower', 'shape-courtyard-block', 'shape-l-block', 'shape-round-tower']) expect(forms, id).toContain(id);
    for (const s of shapes) {
      expect(s.floors.length, s.id).toBeGreaterThan(0);
      expect(s.pass, `${s.id}: ${s.checks.filter((c) => !c.pass && !c.advisory).map((c) => c.rule).join(', ')}`).toBe(true);
    }
  });

  it('places a tower at the street front or the back of the plot on request', () => {
    const front = shapes.find((s) => s.id === 'high-shape-square-tower-front_h100');
    const back = shapes.find((s) => s.id === 'high-shape-square-tower-back_h100');
    expect(front && back).toBeTruthy();
    // the road is the south edge: the front tower sits further south than the back one
    expect(groundCentre(front!)[1]).toBeLessThan(groundCentre(back!)[1] - 10);
    expect(front!.variant.label).toMatch(/street front/);
  });

  it('a courtyard block keeps its courtyard open', () => {
    const court = shapes.find((s) => s.id === 'high-shape-courtyard-block');
    expect(court?.floors[0].polys![0].length).toBe(2); // an outer ring and the courtyard
  });

  it('sends repeated floors once', () => {
    const tower = shapes.find((s) => s.id === 'high-shape-round-tower')!;
    expect(tower.floors[0].polys).not.toBeNull();
    expect(tower.floors.filter((f) => f.polys === null).length).toBeGreaterThan(tower.floors.length / 2);
  });
});

describe('shapes that do not fit', () => {
  it('are left out, not listed as empty options', () => {
    const r = go(ll([[0, 0], [40, 0], [40, 60], [0, 60]]), [road([0], 30)]);
    for (const s of r.schemes.filter((x) => x.generator.id.startsWith('shape-'))) expect(s.floors.length, s.id).toBeGreaterThan(0);
  });
});

