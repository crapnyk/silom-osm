// The designer's footprint shapes: each kind built from its clicks at the right size, shapes joined into one
// footprint (overlapping ones merge, separate ones stay apart), bad clicks refused with a reason.
import { describe, expect, it } from 'vitest';
import { Footprint, type FootprintShape } from '@massing/contracts';
import { area, type XY } from '@massing/geometry';
import { FootprintBuilder } from '../src/footprint/footprint-builder';
import { engine, go, ll, polygon, road } from './helpers';

const builder = new FootprintBuilder();
const local = (p: XY) => p; // shapes given straight in metres: the builder only needs a way into its frame
const build = (shapes: FootprintShape[]) => builder.build(shapes, local as never);
const shape = (kind: FootprintShape['kind'], pts: XY[], extra = {}) => ({ kind, points: pts, ...extra }) as FootprintShape;
const areaOf = (shapes: FootprintShape[]) => { const mp = build(shapes); if ('ok' in mp) throw new Error(mp.error); return area(mp); };

describe('footprint shapes', () => {
  it('a rectangle from one side and a depth, at any angle and on either side', () => {
    expect(areaOf([shape('rectangle', [[0, 0], [20, 0], [5, 12]])])).toBeCloseTo(240, 6);
    expect(areaOf([shape('rectangle', [[0, 0], [20, 0], [5, -12]])])).toBeCloseTo(240, 6);
    expect(areaOf([shape('rectangle', [[0, 0], [12, 16], [-8, 6]])])).toBeCloseTo(20 * 10, 6); // a 20 m side turned 53°
  });

  it('a circle and an ellipse within the arc tolerance of the true area', () => {
    expect(areaOf([shape('circle', [[0, 0], [10, 0]])])).toBeCloseTo(Math.PI * 100, -1);
    expect(Math.abs(areaOf([shape('circle', [[0, 0], [10, 0]])]) - Math.PI * 100)).toBeLessThan(2 * Math.PI * 10 * 0.05);
    // long axis 15 m turned 45°, width 6 m measured from that axis
    const e = areaOf([shape('ellipse', [[0, 0], [15 / Math.SQRT2, 15 / Math.SQRT2], [-6 / Math.SQRT2, 6 / Math.SQRT2]])]);
    expect(Math.abs(e - Math.PI * 15 * 6)).toBeLessThan(2 * Math.PI * 15 * 0.05);
  });

  it('a regular polygon with its corner where clicked', () => {
    const r = 10, hex = (3 * Math.sqrt(3) / 2) * r * r;
    expect(areaOf([shape('regular', [[0, 0], [10, 0]], { sides: 6 })])).toBeCloseTo(hex, 1); // to the kernel's millimetre grid
    expect(areaOf([shape('regular', [[0, 0], [0, 10]], { sides: 4 })])).toBeCloseTo(200, 1);
  });

  it('overlapping shapes merge into one part; separate shapes stay separate', () => {
    const merged = build([shape('circle', [[0, 0], [10, 0]]), shape('rectangle', [[0, -5], [30, -5], [30, 5]])]);
    const apart = build([shape('circle', [[0, 0], [10, 0]]), shape('circle', [[40, 0], [50, 0]])]);
    expect('ok' in merged || 'ok' in apart).toBe(false);
    if (!('ok' in merged) && !('ok' in apart)) {
      expect(merged.length).toBe(1);
      expect(area(merged)).toBeLessThan(Math.PI * 100 + 300); // the overlap counted once
      expect(apart.length).toBe(2);
    }
  });

  it('clicks that make no shape are refused, naming the shape', () => {
    const r = build([shape('circle', [[0, 0], [10, 0]]), shape('rectangle', [[0, 0], [20, 0], [10, 0.1]])]);
    expect('ok' in r && r.code).toBe('footprint-shape-invalid');
    if ('ok' in r) expect(r.error).toMatch(/^Shape 2: /);
    expect('ok' in build([shape('polygon', [[0, 0], [10, 10], [10, 0], [0, 10]])])).toBe(true); // crosses itself
  });

  it('the request reads a plain outline (the earlier format) as one polygon, and limits the shapes', () => {
    const outline = ll([[0, 0], [10, 0], [10, 10]]);
    expect(Footprint.parse(outline)).toEqual([{ kind: 'polygon', points: outline }]);
    expect(Footprint.safeParse([{ kind: 'circle', points: outline }]).success).toBe(false); // a circle takes two clicks
    expect(Footprint.safeParse([{ kind: 'regular', points: outline.slice(0, 2), sides: 2 }]).success).toBe(false);
  });

  it('a run tests a curved footprint; the preview builds the same shape', () => {
    const PLOT = ll([[0, 0], [70, 0], [70, 60], [0, 60]]);
    const shapes = [{ kind: 'circle', points: ll([[35, 30], [47, 30]]) }, { kind: 'rectangle', points: ll([[35, 24], [55, 24], [55, 36]]) }] as FootprintShape[];
    const r = go(PLOT, [road([0], 30)], { footprint: shapes });
    const drawn = r.schemes.find((s) => s.generator.id === 'custom-as-drawn' && s.regime === 'high')!;
    const preview = engine.previewFootprint(shapes);
    expect('ok' in preview).toBe(false);
    if (!('ok' in preview)) {
      expect(preview.parts).toBe(1);
      expect(Math.abs(drawn.footprintM2 - preview.areaM2)).toBeLessThan(0.5);
    }
    expect(r.schemes.find((s) => s.generator.id === 'custom-fitted' && s.regime === 'high')!.pass).toBe(true);
    expect(go(PLOT, [road([0], 30)], { footprint: polygon([[20, 20], [40, 20], [40, 40]]) }).schemes.some((s) => s.generator.family === 'custom')).toBe(true);
  });
});
