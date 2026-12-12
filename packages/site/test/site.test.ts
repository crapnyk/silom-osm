import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DesignEngine, ProgramCatalog } from '@massing/engine';
import { FileRuleSource } from '@massing/rules/node';
import { GeoJsonParcelSource, SiteScreener } from '../src';

const repo = path.resolve(__dirname, '../../..');
const fixture = JSON.parse(fs.readFileSync(path.join(repo, 'fixtures/parcels/silom-mock.geojson'), 'utf8'));
const packs = await new FileRuleSource(path.join(repo, 'rules')).load();
const program = new ProgramCatalog().resolve('condo')!;
const source = new GeoJsonParcelSource(fixture);
const screener = new SiteScreener(new DesignEngine());
const ctx = { zone: 'P5', buildingType: 'condo', program, packs };

describe('mock parcel fixture', () => {
  it('loads every feature as a valid parcel marked as mock', async () => {
    const all = await source.inBounds([100, 13, 101, 14]);
    expect(all.length).toBe(fixture.features.length);
    expect(all.every((p) => p.source === 'mock')).toBe(true);
  });

  it('filters by bounding box and finds by id', async () => {
    const all = await source.inBounds([100, 13, 101, 14]);
    expect(await source.inBounds([0, 0, 1, 1])).toEqual([]);
    expect(await source.get(all[0].id)).toEqual(all[0]);
    expect(await source.get('nope')).toBeNull();
  });

  it('reports the area its parcels cover, so an empty view can point back to it', async () => {
    const coverage = source.info.coverage!;
    expect(await source.inBounds(coverage)).toHaveLength(fixture.features.length);
    const [w, s, e, n] = coverage;
    expect(await source.inBounds([w - 0.02, s, w - 0.01, n])).toEqual([]); // just west of it: nothing
    expect(new GeoJsonParcelSource({ properties: fixture.properties, features: [] }).info.coverage).toBeNull();
  });
});

describe('candidate plots', () => {
  it('are empty ground, named in English only', async () => {
    const all = await source.inBounds([100, 13, 101, 14]);
    expect(all.every((p) => p.occupancy !== 'built' && p.existing === null)).toBe(true);
    expect(/[\u0E00-\u0E7F]/.test(JSON.stringify(fixture))).toBe(false);
  });

  it('empty ground has nothing to demolish, so its upside is the whole allowed floor area', async () => {
    const all = await source.inBounds([100, 13, 101, 14]);
    const high = all.map((p) => screener.screen(p, ctx)).find((x) => x.grade === 'high-rise')!;
    expect(high.existingFloorAreaM2).toBe(0);
    expect(high.upsideM2).toBe(high.maxFloorAreaM2);
    expect(high.road!.frontageM).toBeGreaterThan(0);
  });
});

describe('site screening', () => {
  it('grades the fixture into all three grades with reasons', async () => {
    const all = await source.inBounds([100, 13, 101, 14]);
    const screens = all.map((p) => screener.screen(p, ctx));
    const grades = new Set(screens.map((s) => s.grade));
    expect(grades).toEqual(new Set(['high-rise', 'low-rise', 'not-buildable']));
    expect(screens.every((s) => s.reason.length > 0)).toBe(true);
    // ground evidence follows occupancy: only OSM-tagged open land counts as verified
    expect(screens.every((s, i) => s.groundEvidence === (all[i].occupancy === "open-unmapped" ? "unmapped" : all[i].occupancy === "built" ? "built" : "osm-tagged"))).toBe(true);
    const high = screens.find((s) => s.grade === 'high-rise')!;
    expect(high.maxFloorAreaM2).toBeGreaterThan(0);
  });

  it('a parcel without road frontage is not buildable, and a parcel outside every zone says so', async () => {
    const all = await source.inBounds([100, 13, 101, 14]);
    const inland = all.find((p) => p.frontages.length === 0)!;
    expect(screener.screen(inland, ctx).reason).toContain('no road frontage');
    expect(screener.screen(all[0], { ...ctx, zone: null }).grade).toBe('not-buildable');
  });

  it('screening a whole view is fast', async () => {
    const all = await source.inBounds([100, 13, 101, 14]);
    const t0 = performance.now();
    for (const p of all) screener.screen(p, ctx);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
