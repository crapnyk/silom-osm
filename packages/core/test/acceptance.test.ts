import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Frontage, LonLat, makeFrame, Pack, run, RunResult, toLonLat } from '../src';

const RULES = path.resolve(__dirname, '../../../rules');
const packs: Pack[] = fs
  .readdirSync(RULES)
  .filter((d) => d !== 'zones')
  .flatMap((d) => fs.readdirSync(path.join(RULES, d)).map((v) => JSON.parse(fs.readFileSync(path.join(RULES, d, v, 'pack.json'), 'utf8'))));

// Local metre shapes placed on Silom Road
const origin = makeFrame([[100.53, 13.725]]);
const ll = (pts: [number, number][]): LonLat[] => pts.map((p) => toLonLat(origin, p));
const road = (edges: number[], widthM: number, connects = true): Frontage => ({ edges, widthM, widthSource: 'user', connectsToMainRoad: connects });

const RECT = ll([[0, 0], [40, 0], [40, 60], [0, 60]]);
const L = ll([[0, 0], [60, 0], [60, 25], [25, 25], [25, 60], [0, 60]]);
const THIN = ll([[0, 0], [8, 0], [8, 80], [0, 80]]);
const CORNER = ll([[0, 0], [50, 0], [50, 45], [0, 45]]);

const go = (plot: LonLat[], frontages: Frontage[], extra: object = {}) => {
  const r = run({ plot, frontages, buildingType: 'condo', zone: 'P5', packs, ...extra });
  if (!r.ok) throw new Error(r.error);
  return r as RunResult;
};
const allPass = (r: RunResult) => r.schemes.every((s) => s.pass);

describe('acceptance', () => {
  it('AT-01 rectangle on a 30 m road: FAR binds, both schemes pass', () => {
    const r = go(RECT, [road([0], 30)]);
    expect(r.plotAreaM2).toBeCloseTo(2400, 0);
    const high = r.regimes.find((g) => g.id === 'high')!;
    expect(high.eligible).toBe(true);
    expect(high.gfaCapM2).toBeCloseTo(24000, 0);
    expect(r.selectedRegime).toBe('high');
    expect(allPass(r)).toBe(true);
    expect(r.schemes[0].gfaM2).toBeGreaterThan(20000);
    expect(r.schemes[0].gfaM2).toBeLessThanOrEqual(24000);
  });

  it('AT-02 road narrowed to 8 m: high-rise ineligible, low-rise under 23 m and 10,000 m2', () => {
    const r = go(RECT, [road([0], 8)]);
    expect(r.regimes.find((g) => g.id === 'high')!.eligible).toBe(false);
    expect(r.selectedRegime).toBe('low');
    for (const s of r.schemes) {
      expect(s.heightM).toBeLessThan(23);
      expect(s.gfaM2).toBeLessThan(10000);
    }
    expect(allPass(r)).toBe(true);
  });

  it('AT-03 concave L: envelope follows the plot, no violations', () => {
    const r = go(L, [road([0], 30)]);
    expect(r.plotAreaM2).toBeCloseTo(2375, 0);
    expect(allPass(r)).toBe(true);
  });

  it('AT-04 thin plot: no usable floor, reported not crashed', () => {
    const r = go(THIN, [road([0], 12)]);
    for (const s of r.schemes) {
      expect(s.floors.length).toBe(0);
      expect(s.checks.find((c) => c.rule === 'viable')!.pass).toBe(false);
    }
  });

  it('AT-05 corner plot: both roads apply, all pass', () => {
    const r = go(CORNER, [road([0], 30), road([3], 12)]);
    expect(allPass(r)).toBe(true);
    const h = r.regimes.find((g) => g.id === 'high')!;
    expect(h.envelopeHeightM).toBeGreaterThan(60);
  });

  it('AT-07 self-intersecting outline is rejected with a clear message', () => {
    const r = run({ plot: ll([[0, 0], [40, 40], [40, 0], [0, 40]]), frontages: [road([0], 30)], buildingType: 'condo', zone: 'P5', packs });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('self-intersecting');
  });

  it('AT-08 building type changes floor-to-floor and the open-land rule', () => {
    const c = go(RECT, [road([0], 30)]);
    const o = go(RECT, [road([0], 30)], { buildingType: 'office' });
    expect(o.schemes[0].floors.length).not.toBe(c.schemes[0].floors.length);
    expect(c.rules.some((x) => x.id === 'open_land_residential')).toBe(true);
    expect(o.rules.some((x) => x.id === 'open_land_residential')).toBe(false);
  });

  it('AT-10 switching each envelope rule off changes the envelope', () => {
    const base = go(CORNER, [road([0], 30), road([3], 12)]);
    const vol = (r: RunResult) => r.regimes.find((g) => g.id === 'high')!.volumeM3;
    for (const id of ['sky_plane', 'front_setback', 'side_setback_mid', 'highrise_setback']) {
      const r = go(CORNER, [road([0], 30), road([3], 12)], { disabled: [id] });
      expect(Math.abs(vol(r) - vol(base)), id).toBeGreaterThan(100);
    }
  });

  it('AT-12 60-vertex plot: valid result and fast', () => {
    const pts: [number, number][] = [];
    for (let i = 0; i < 60; i++) {
      const a = (2 * Math.PI * i) / 60;
      const rad = 38 + 8 * Math.sin(3 * a) + 2 * Math.sin(7 * a);
      pts.push([rad * Math.cos(a), rad * Math.sin(a)]);
    }
    const r = go(ll(pts), [road([44, 45, 46, 47, 48, 49], 30)]);
    expect(allPass(r)).toBe(true);
    // eslint-disable-next-line no-console
    console.log(`AT-12: ${r.ms} ms, GFA A ${Math.round(r.schemes[0].gfaM2)} m2`);
  });

  it('ruleset hash is stable and changes with a new pack version', () => {
    const a = go(RECT, [road([0], 30)]);
    const b = go(RECT, [road([0], 30)]);
    expect(a.rulesetHash).toBe(b.rulesetHash);
    const draft: Pack = JSON.parse(JSON.stringify(packs.find((p) => p.manifest.id === 'bkk-plan')));
    draft.manifest.version = '9999.0.0-test';
    draft.manifest.status = 'draft';
    draft.rules.find((x) => x.id === 'far')!.value = 12;
    const c = run({ plot: RECT, frontages: [road([0], 30)], buildingType: 'condo', zone: 'P5', packs: [...packs, draft], selection: { 'bkk-plan': '9999.0.0-test' } }) as RunResult;
    expect(c.rulesetHash).not.toBe(a.rulesetHash);
    expect(c.regimes.find((g) => g.id === 'high')!.gfaCapM2).toBeCloseTo(28800, 0);
  });
});
