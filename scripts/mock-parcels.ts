// Generates MOCK candidate plots for the site finder from OpenStreetMap (ODbL). They are not legal
// boundaries: Bangkok has no openly licensed cadastre. A candidate is EMPTY ground: land between the
// road corridors that no mapped building, park, temple, school or canal occupies, cleaned of thin
// strips. Plot edges along a road become suggested frontages. Land OSM tags as a car park,
// construction site or vacant lot is labelled as such; other open ground is labelled "open land".
// Every name written is English (OSM name:en, or a generic label): the fixture holds no Thai text.
// A licensed ParcelSource can replace this file later.
// Usage: npm run parcels:mock -- [W,S,E,N]   (default: Silom core inside the P.5 demo zone)
import fs from 'node:fs';
import path from 'node:path';
import {
  area, difference, Frame, intersection, isEmpty, makeFrame, MultiPoly, offset, openingWidth, openRing, pointSegDist,
  segmentStrips, signedArea, toLocal, toLonLat, XY,
} from '@massing/geometry';

const OUT = path.resolve('fixtures/parcels/silom-mock.geojson');
const [W, S, E, N] = (process.argv[2] ?? '100.5225,13.7195,100.5410,13.7300').split(',').map(Number);
const OVERPASS = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter'; // a mirror when the main server is busy
const USER_AGENT = 'massing-mock-parcels/2.0';

// Generator settings (mock data, not law)
const BUILDING_CLEARANCE_M = 3; // ground kept free around an existing building
const CANAL_HALF_WIDTH_M = 6; // canals are mapped as lines
const MIN_PLOT_WIDTH_M = 16; // narrower ground is a strip (yard, verge, lane), not a plot
const MIN_PLOT_M2 = 600, MAX_PLOT_M2 = 20_000; // larger open ground is more likely unmapped buildings
const MAX_HOLE_M2 = 30; // a kiosk-sized hole is ignored; a bigger one means something stands inside
const MAX_PLOTS = 300, MAX_VERTICES = 60, SIMPLIFY_M = 0.8;
const FRONTAGE_SLACK_M = 2.5, MIN_FRONTAGE_EDGE_M = 3, PARALLEL_COS = 0.85;
const TAG_SHARE = 0.4; // share of a plot a tagged area must cover to name it
const MARGIN_DEG = 0.0015; // about 160 m: data is fetched beyond the area so edge plots are not cut off
/** Assumed road reserve width by OSM class when a way has neither width nor lanes. */
const CLASS_WIDTH_M: Record<string, number> = { trunk: 30, primary: 24, secondary: 20, tertiary: 14, unclassified: 10, residential: 8, living_street: 6 };
const LANE_M = 3.5;
const MAIN_ROADS = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
const ROAD_NOUN: Record<string, string> = { residential: 'lane', living_street: 'lane', unclassified: 'road' };

// What OSM says about the ground. Occupied land is never a candidate; open land names the plot.
const OCCUPIED: Record<string, RegExp> = {
  leisure: /^(park|garden|pitch|playground|sports_centre|stadium|swimming_pool)$/,
  amenity: /^(place_of_worship|school|hospital|university|college|kindergarten|grave_yard|fuel)$/,
  landuse: /^(religious|cemetery|railway|military)$/,
  natural: /^(water|wood)$/,
};
const OPEN_LAND: { label: string; occupancy: 'surface-parking' | 'construction' | 'vacant-land'; match: (t: Record<string, string>) => boolean }[] = [
  { label: 'Construction site', occupancy: 'construction', match: (t) => t.landuse === 'construction' },
  { label: 'Car park', occupancy: 'surface-parking', match: (t) => t.amenity === 'parking' && !/multi-storey|underground|rooftop/.test(t.parking ?? '') },
  { label: 'Vacant land', occupancy: 'vacant-land', match: (t) => /^(brownfield|greenfield|vacant|grass|meadow)$/.test(t.landuse ?? '') },
];

interface OsmWay { type: 'way'; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }
interface Road { key: string; name: string | null; highway: string; widthM: number; widthSource: 'osm-tag' | 'lanes-estimate' | 'class-default'; line: XY[] }

async function overpass(): Promise<OsmWay[]> {
  const bb = `(${S - MARGIN_DEG},${W - MARGIN_DEG},${N + MARGIN_DEG},${E + MARGIN_DEG})`;
  const classes = Object.keys(CLASS_WIDTH_M).flatMap((c) => (MAIN_ROADS.has(c) ? [c, `${c}_link`] : [c])).join('|');
  const tagged = Object.entries(OCCUPIED).map(([k, re]) => `way["${k}"~"${re.source}"]${bb};`).join('');
  const q = `[out:json][timeout:120];(way["highway"~"^(${classes})$"]${bb};way["building"]${bb};way["building:part"]${bb};way["amenity"="parking"]${bb};`
    + `way["landuse"~"^(construction|brownfield|greenfield|vacant|grass|meadow)$"]${bb};way["waterway"~"^(canal|river|stream|drain)$"]${bb};${tagged});out tags geom;`;
  const res = await fetch(OVERPASS, { method: 'POST', headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  return ((await res.json()) as { elements: OsmWay[] }).elements.filter((e) => e.type === 'way' && e.geometry);
}

const num = (v?: string) => (v && Number.isFinite(parseFloat(v)) ? parseFloat(v) : null);
const THAI = /[฀-๿]/;
/** An English name for a way, or null: name:en, else name or ref when they hold no Thai. */
const englishName = (t: Record<string, string>) => [t['name:en'], t.name, t.ref].find((v) => v && !THAI.test(v)) ?? null;

/** Polygon rings wound one way, so overlapping polygons union under the non-zero rule. */
const ccw = (ring: XY[]): XY[] => (signedArea(ring) < 0 ? [...ring].reverse() : ring);
const polygonOf = (w: OsmWay, f: Frame): XY[] | null => {
  const g = w.geometry!;
  if (g.length < 4 || g[0].lat !== g[g.length - 1].lat || g[0].lon !== g[g.length - 1].lon) return null; // not closed
  return ccw(openRing(g.map((p) => toLocal(f, [p.lon, p.lat]) as XY)));
};

function roadOf(w: OsmWay, f: Frame): Road {
  const t = w.tags!;
  const highway = t.highway.replace(/_link$/, '');
  const tagged = num(t.width), lanes = num(t.lanes);
  // a one-way main road is usually one carriageway of a divided road: count both sides
  const sides = t.oneway === 'yes' && MAIN_ROADS.has(highway) && !t.highway.endsWith('_link') ? 2 : 1;
  const [widthM, widthSource] = tagged ? [tagged * sides, 'osm-tag' as const] : lanes ? [lanes * LANE_M * sides, 'lanes-estimate' as const] : [CLASS_WIDTH_M[highway], 'class-default' as const];
  // ways of one named road share a key, so a plot lists each road once
  return { key: t.name ? `name:${t.name}` : `way:${w.id}`, name: englishName(t), highway, widthM, widthSource, line: w.geometry!.map((p) => toLocal(f, [p.lon, p.lat])) };
}

/** Douglas-Peucker on an open ring (keeps the first vertex). */
function simplify(ring: XY[], tol: number): XY[] {
  const dp = (pts: XY[]): XY[] => {
    let best = -1, idx = 0;
    for (let i = 1; i < pts.length - 1; i++) { const d = pointSegDist(pts[i], pts[0], pts[pts.length - 1]); if (d > best) { best = d; idx = i; } }
    if (best <= tol) return [pts[0], pts[pts.length - 1]];
    return [...dp(pts.slice(0, idx + 1)).slice(0, -1), ...dp(pts.slice(idx))];
  };
  const out = dp([...ring, ring[0]]).slice(0, -1);
  return out.length >= 3 ? out : ring;
}

function frontagesOf(ring: XY[], roads: Road[]) {
  const byRoad = new Map<string, { road: Road; edges: number[]; lengthM: number }>();
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < MIN_FRONTAGE_EDGE_M) return;
    const mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let hit: Road | null = null, hitD = Infinity;
    for (const r of roads) {
      for (let k = 0; k < r.line.length - 1; k++) {
        const p = r.line[k], q = r.line[k + 1];
        const d = pointSegDist(mid, p, q);
        if (d > r.widthM / 2 + FRONTAGE_SLACK_M || d >= hitD) continue;
        const rl = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const cos = Math.abs(((b[0] - a[0]) * (q[0] - p[0]) + (b[1] - a[1]) * (q[1] - p[1])) / (len * rl || 1));
        if (cos >= PARALLEL_COS) { hit = r; hitD = d; }
      }
    }
    if (!hit) return;
    const entry = byRoad.get(hit.key) ?? byRoad.set(hit.key, { road: hit, edges: [], lengthM: 0 }).get(hit.key)!;
    entry.edges.push(i);
    entry.lengthM += len;
  });
  return [...byRoad.values()].sort((x, y) => y.road.widthM - x.road.widthM || y.lengthM - x.lengthM).map(({ road, edges }) => ({
    edges, widthM: Math.round(road.widthM * 10) / 10, widthSource: road.widthSource,
    connectsToMainRoad: MAIN_ROADS.has(road.highway), // a lane's link to a main road is unknown, so not assumed
    roadName: road.name ?? `an unnamed ${ROAD_NOUN[road.highway] ?? 'road'}`,
  }));
}

const ways = await overpass();
const frame = makeFrame([[(W + E) / 2, (S + N) / 2]]);
const has = (w: OsmWay, test: (t: Record<string, string>) => boolean) => !!w.tags && test(w.tags);
const roads = ways.filter((w) => has(w, (t) => !!t.highway)).map((w) => roadOf(w, frame));
const polys = (test: (t: Record<string, string>) => boolean) =>
  ways.filter((w) => has(w, test)).map((w) => ({ w, ring: polygonOf(w, frame) })).filter((x): x is { w: OsmWay; ring: XY[] } => x.ring !== null);

const buildings = polys((t) => !!t.building || !!t['building:part']); // parts too: the 3D context draws them
const occupiedAreas = polys((t) => Object.entries(OCCUPIED).some(([k, re]) => re.test(t[k] ?? '')));
const openAreas = OPEN_LAND.map((kind) => ({ ...kind, mp: polys(kind.match).map(({ ring }) => [ring]) as MultiPoly }));
const canals = ways.filter((w) => has(w, (t) => !!t.waterway)).flatMap((w) => {
  const line = w.geometry!.map((p) => toLocal(frame, [p.lon, p.lat]) as XY);
  return line.slice(0, -1).map((a, k) => ({ a, b: line[k + 1], d: CANAL_HALF_WIDTH_M }));
});

// Empty ground = study area - road corridors - buildings (with clearance) - occupied land - canals.
const [x0, y0] = toLocal(frame, [W - MARGIN_DEG, S - MARGIN_DEG]), [x1, y1] = toLocal(frame, [E + MARGIN_DEG, N + MARGIN_DEG]);
const studyArea: MultiPoly = [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]];
const corridors = segmentStrips(roads.flatMap((r) => r.line.slice(0, -1).map((a, k) => ({ a, b: r.line[k + 1], d: r.widthM / 2 }))));
const blocked: MultiPoly = [
  ...offset(buildings.map(({ ring }) => [ring]), BUILDING_CLEARANCE_M),
  ...occupiedAreas.map(({ ring }) => [ring]),
  ...segmentStrips(canals),
];
const empty = openingWidth(difference(difference(studyArea, corridors), blocked), MIN_PLOT_WIDTH_M);

const plotOf = (poly: XY[][]) => {
  const holes = poly.slice(1).reduce((s, h) => s + Math.abs(signedArea(h)), 0);
  if (holes > MAX_HOLE_M2) return null; // something stands inside: not empty
  const ring = simplify(ccw(poly[0]), SIMPLIFY_M);
  const a = Math.abs(signedArea(ring));
  return a >= MIN_PLOT_M2 && a <= MAX_PLOT_M2 && ring.length <= MAX_VERTICES ? { ring, areaM2: a } : null;
};
const occupancyOf = (ring: XY[], areaM2: number) => {
  const best = openAreas
    .map((kind) => ({ kind, share: kind.mp.length ? area(intersection([[ring]], kind.mp)) / areaM2 : 0 }))
    .sort((a, b) => b.share - a.share)[0];
  return best && best.share >= TAG_SHARE
    ? { occupancy: best.kind.occupancy, noun: best.kind.label }
    : { occupancy: 'open-unmapped' as const, noun: 'Open ground' };
};

const candidates = empty.map(plotOf).filter((p): p is { ring: XY[]; areaM2: number } => p !== null).sort((a, b) => b.areaM2 - a.areaM2);
const features: object[] = [];
const used = new Map<string, number>();
for (const { ring } of candidates) {
  if (features.length >= MAX_PLOTS) break;
  if (isEmpty([[ring]], MIN_PLOT_M2)) continue;
  const lonlat = ring.map((p) => toLonLat(frame, p).map((v) => Math.round(v * 1e7) / 1e7));
  const [cx, cy] = lonlat.reduce(([sx, sy], [x, y]) => [sx + x / lonlat.length, sy + y / lonlat.length], [0, 0]);
  const touchesEdge = ring.some(([x, y]) => Math.min(x - x0, x1 - x, y - y0, y1 - y) < 1); // cut by the fetched area
  if (touchesEdge || cx < W || cx > E || cy < S || cy > N) continue; // only plots centred in the requested area
  const frontages = frontagesOf(ring, roads);
  const { occupancy, noun } = occupancyOf(ring, Math.abs(signedArea(ring)));
  const base = frontages.length ? `${noun} on ${frontages[0].roadName}` : `${noun}, no road frontage`;
  const n = (used.get(base) ?? 0) + 1;
  used.set(base, n);
  features.push({
    type: 'Feature',
    properties: {
      id: `open-${cx.toFixed(5)}-${cy.toFixed(5)}`,
      label: n > 1 ? `${base} (${n})` : base,
      source: 'mock',
      occupancy,
      frontages,
      existing: null, // empty ground: nothing to demolish
    },
    geometry: { type: 'Polygon', coordinates: [[...lonlat, lonlat[0]]] },
  });
}

const json = JSON.stringify({
  type: 'FeatureCollection',
  properties: {
    source: 'mock',
    note: 'Demo plots: empty ground found between OpenStreetMap roads and buildings. Not legal parcel boundaries. This fixture is generated separately from live 3D context; OSM may omit or have changed buildings.',
    licence: 'Derived from OpenStreetMap data, ODbL 1.0, © OpenStreetMap contributors', bbox: [W, S, E, N], generatedAt: new Date().toISOString().slice(0, 10),
  },
  features,
});
if (THAI.test(json)) throw new Error('Thai text reached the fixture; every on-screen name must be English.');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, json);
const withRoad = features.filter((f) => (f as { properties: { frontages: unknown[] } }).properties.frontages.length > 0).length;
console.log(`${features.length} empty plots (${withRoad} with road frontage) from ${buildings.length} buildings and ${roads.length} roads -> ${path.relative(process.cwd(), OUT)}`);
