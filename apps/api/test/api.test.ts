// The API end to end over HTTP, wired with file sources so it runs offline.
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DesignRun, Site, SiteGrade, SiteList } from '@massing/contracts';
import { makeFrame, toLonLat, type XY } from '@massing/geometry';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createContainer } from '../src/container';

const repo = path.resolve(__dirname, '../../..');
const config = loadConfig({
  RULES_SOURCE: 'file', RULES_DIR: path.join(repo, 'rules'), WEB_ORIGIN: 'http://web.test',
  PARCELS_FILE: path.join(repo, 'fixtures/parcels/silom-mock.geojson'),
});
const server = createApp(createContainer(config));
let base = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const origin = makeFrame([[100.53, 13.725]]); // inside the P.5 demo boundary
const plot = ([[0, 0], [40, 0], [40, 60], [0, 60]] as XY[]).map((p) => toLonLat(origin, p));
const frontages = [{ edges: [0], widthM: 30, widthSource: 'user', connectsToMainRoad: true }];
const post = (p: string, body: unknown) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('API', () => {
  it('reports health and where rules come from', async () => {
    expect(await (await fetch(`${base}/healthz`)).json()).toEqual({ ok: true, configured: false, rulesSource: 'file' });
  });

  it('lists building types from the program catalog', async () => {
    const programs = await (await fetch(`${base}/v1/programs`)).json();
    expect(programs.map((p: { buildingType: string }) => p.buildingType)).toEqual(['condo', 'office', 'hotel']);
  });

  it('lists rule packs and serves one by version', async () => {
    const manifests = await (await fetch(`${base}/v1/rulesets`)).json();
    expect(manifests.some((m: { id: string }) => m.id === 'bkk-plan')).toBe(true);
    const pack = await (await fetch(`${base}/v1/rulesets/bkk-plan/2556.0.1`)).json();
    expect(pack.rules.length).toBeGreaterThan(0);
    expect((await fetch(`${base}/v1/rulesets/bkk-plan/0.0.0`)).status).toBe(404);
  });

  it('runs a design, finds the zone itself, and stores the run', async () => {
    const res = await post('/v1/designs', { plot, frontages, buildingType: 'condo' });
    expect(res.status).toBe(201);
    const run = DesignRun.parse(await res.json());
    expect(run.zone).toBe('P5');
    expect(run.result.selectedRegime).toBe('high');
    expect(run.result.schemes.every((s) => s.pass)).toBe(true);
    const again = await (await fetch(`${base}/v1/designs/${run.id}`)).json();
    expect(again.id).toBe(run.id);
  });

  it('rejects malformed input with the field that is wrong', async () => {
    const res = await post('/v1/designs', { plot: plot.slice(0, 2), frontages, buildingType: 'condo' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^plot:/);
  });

  it('turns domain problems into 422 with a code', async () => {
    const unknown = await post('/v1/designs', { plot, frontages, buildingType: 'warehouse' });
    expect(unknown.status).toBe(422);
    expect((await unknown.json()).code).toBe('unknown-building-type');
    const crossed = await post('/v1/designs', { plot: [plot[0], plot[2], plot[1], plot[3]], frontages, buildingType: 'condo' });
    expect((await crossed.json()).code).toBe('self-intersecting');
    const far = await post('/v1/designs', { plot: plot.map(([lon, lat]) => [lon + 1, lat]), frontages, buildingType: 'condo' });
    expect((await far.json()).code).toBe('outside-zones');
    const crossing = await post('/v1/designs', {
      plot: [[100.541, 13.724], [100.543, 13.724], [100.543, 13.726], [100.541, 13.726]],
      frontages, buildingType: 'condo',
    });
    expect(crossing.status).toBe(422);
    expect((await crossing.json()).code).toBe('zone-boundary-crossing');
  });

  it('refuses other origins and unknown routes', async () => {
    expect((await fetch(`${base}/healthz`, { headers: { Origin: 'http://evil.test' } })).status).toBe(403);
    expect((await fetch(`${base}/v1/nothing`)).status).toBe(404);
    expect((await fetch(`${base}/v1/context/tiles/1/0/0`)).status).toBe(503);
  });

  it('validates frontage lookups before calling Supabase', async () => {
    const open = { type: 'Polygon', coordinates: [[...plot]] };
    expect((await post('/v1/frontages/lookup', { plot: open })).status).toBe(503); // no Supabase in this test
  });

  it('lists the sites in a map view, best first, and says they are mock parcels', async () => {
    const res = await fetch(`${base}/v1/sites?bbox=100.5225,13.7195,100.541,13.73&buildingType=condo`);
    expect(res.status).toBe(200);
    const list = SiteList.parse(await res.json());
    expect(list.source.kind).toBe('mock');
    expect(list.source.note).toMatch(/not legal/i);
    expect(list.validation.buildingContext).toBe('unavailable');
    expect(list.sites.length).toBeGreaterThan(50);
    expect(list.sites.every((s) => s.parcel.occupancy !== 'built')).toBe(true); // empty ground only
    expect(list.sites.filter((s) => s.screen.grade === 'high-rise').every((s) => s.screen.road !== null && s.parcel.frontages.length > 0)).toBe(true);
    // OSM-tagged open ground first, then grade: an unmapped plot may hide a building OSM lacks
    const ranks = list.sites.map((s) => (s.screen.groundEvidence === 'unmapped' ? 10 : 0) + SiteGrade.options.indexOf(s.screen.grade));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(list.sites[0].screen.groundEvidence).toBe('osm-tagged');
    expect(list.sites.some((s) => s.screen.groundEvidence === 'unmapped')).toBe(true);
    expect(list.sites[0].screen.zone).toBe('P5');

    const one = Site.parse(await (await fetch(`${base}/v1/sites/${list.sites[0].parcel.id}?buildingType=condo`)).json());
    expect(one.screen).toEqual(list.sites[0].screen);
  });

  it('a site can be designed straight from its parcel', async () => {
    const list = SiteList.parse(await (await fetch(`${base}/v1/sites?bbox=100.5225,13.7195,100.541,13.73&buildingType=condo`)).json());
    const { parcel } = list.sites[0];
    const res = await post('/v1/designs', { plot: parcel.outline, frontages: parcel.frontages, buildingType: 'condo' });
    expect(res.status).toBe(201);
    expect(DesignRun.parse(await res.json()).result.selectedRegime).toBe('high');
  });

  it('rejects bad site queries', async () => {
    expect((await fetch(`${base}/v1/sites?bbox=1,2,3&buildingType=condo`)).status).toBe(400);
    expect((await fetch(`${base}/v1/sites?bbox=3,2,1,4&buildingType=condo`)).status).toBe(400);
    expect((await fetch(`${base}/v1/sites?bbox=1,2,3,4`)).status).toBe(400);
    expect((await fetch(`${base}/v1/sites?bbox=1,2,3,4&buildingType=warehouse`)).status).toBe(422);
    expect((await fetch(`${base}/v1/sites/nope?buildingType=condo`)).status).toBe(404);
  });
});
