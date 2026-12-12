// The API end to end over HTTP, wired with file sources so it runs offline.
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DesignRun } from '@massing/contracts';
import { makeFrame, toLonLat, type XY } from '@massing/geometry';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createContainer } from '../src/container';

const config = loadConfig({ RULES_SOURCE: 'file', RULES_DIR: path.resolve(__dirname, '../../../rules'), WEB_ORIGIN: 'http://web.test' });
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
});
