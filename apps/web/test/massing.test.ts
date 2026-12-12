import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DesignResult } from '@massing/contracts';
import { DesignEngine, ProgramCatalog } from '@massing/engine';
import { makeFrame, toLocal, toLonLat } from '@massing/geometry';
import { FileRuleSource } from '@massing/rules/node';
import { massingGeoJson, plotBounds } from '../src/map/massing';

// fixture: a real engine result, as the API would return it
const packs = await new FileRuleSource(path.resolve(__dirname, '../../../rules')).load();
const origin = makeFrame([[100.53, 13.725]]);
// 50 x 60 m plot; edge 0 (the south side, y = 0) faces a 12 m road; the north side has no road
const plot = [[0, 0], [50, 0], [50, 60], [0, 60]].map((p) => toLonLat(origin, p as [number, number]));
const result = new DesignEngine().run({
  plot, frontages: [{ edges: [0], widthM: 12, widthSource: 'user', connectsToMainRoad: true }],
  buildingType: 'condo', zone: 'P5', packs, program: new ProgramCatalog().resolve('condo')!,
}) as DesignResult;

const ys = (coords: number[][][][]) => coords.flat(2).map((p) => toLocal(origin, p as [number, number])[1]);

describe('3D massing', () => {
  it('envelope bands stack upward from the ground', () => {
    const fc = massingGeoJson(result, 'envelope');
    expect(result.selectedRegime).toBe('high');
    expect(fc.features.length).toBeGreaterThan(5);
    const props = fc.features.map((f) => f.properties!);
    expect(props[0].base).toBe(0);
    props.slice(1).forEach((p, i) => expect(p.base).toBeCloseTo(props[i].top, 6));
  });

  it('the envelope leans back from the road side only', () => {
    const fc = massingGeoJson(result, 'envelope');
    const low = fc.features[1].geometry as { coordinates: number[][][][] };
    const high = fc.features[fc.features.length - 1].geometry as { coordinates: number[][][][] };
    const roadSideLow = Math.min(...ys(low.coordinates));
    const roadSideHigh = Math.min(...ys(high.coordinates));
    const backSideLow = Math.max(...ys(low.coordinates));
    const backSideHigh = Math.max(...ys(high.coordinates));
    // facing the road the face moves far back (sky-plane slope)...
    expect(roadSideHigh - roadSideLow).toBeGreaterThan(10);
    // ...while the side with no road only steps by the fixed setbacks (a few metres)
    expect(backSideLow - backSideHigh).toBeLessThan(roadSideHigh - roadSideLow);
    expect(backSideLow - backSideHigh).toBeLessThanOrEqual(6.01);
  });

  it('a scheme view shows one solid per floor', () => {
    const a = result.schemes.find((s) => s.generator.id === 'podium-tower')!;
    const fc = massingGeoJson(result, a.id);
    expect(fc.features.length).toBe(a.floors.length);
    expect(fc.features.every((f) => f.properties!.kind === 'floor')).toBe(true);
  });

  it('no result means nothing to draw, and bounds need a polygon', () => {
    expect(massingGeoJson(null, 'envelope').features).toEqual([]);
    expect(plotBounds([[0, 0], [1, 1]])).toBeNull();
  });
});

describe('3D scene of one option', () => {
  it('draws the option inside its own height class envelope, or the option and its site plan alone', async () => {
    const { massingScene } = await import('../src/map/massing');
    const scheme = result.schemes[0];
    const both = massingScene(result, scheme.id, true).features.map((f) => f.properties!.kind);
    expect(both.filter((k) => k === 'floor')).toHaveLength(scheme.floors.length);
    expect(both).toContain('envelope');
    const alone = massingScene(result, scheme.id, false).features.map((f) => f.properties!.kind);
    expect(new Set(alone)).toEqual(new Set(['floor', 'site']));
  });

  it('lays the site plan on the ground, without the building zone (the massing shows it)', async () => {
    const { massingScene } = await import('../src/map/massing');
    const scheme = result.schemes[0];
    const zones = massingScene(result, scheme.id, false).features.filter((f) => f.properties!.kind === 'site').map((f) => f.properties!.zone);
    expect(zones).toContain('garden');
    expect(zones).not.toContain('building');
  });
});
