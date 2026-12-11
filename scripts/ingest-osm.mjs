// Fetch OpenStreetMap buildings and roads for an area and load them into Supabase PostGIS
// as a new snapshot, then activate it. Runs in GitHub Actions (or locally).
//
// Env: SUPABASE_DB_URL  (Postgres connection string, session pooler)
//      AREA            (default "silom")   BBOX "W,S,E,N" (default Silom demo area)
//      DRY_RUN=1       write data/<area>.geojson and skip the database
import { XMLParser } from 'fast-xml-parser';
import fs from 'node:fs';
import pg from 'pg';

const AREA = process.env.AREA || 'silom';
const [W, S, E, N] = (process.env.BBOX || '100.515,13.715,100.545,13.735').split(',').map(Number);
const NX = 6, NY = 4;                // 24 tiles: each under the OSM API's 50,000-node limit for Silom
const LEVEL_HEIGHT = 3.2;            // metres per floor when only building:levels is tagged
const DEFAULT_HEIGHT = 9.6;          // 3 floors when nothing is tagged (labelled "default" in the UI)
const UA = 'siliconbricks-massing-ingest/1.0 (assignment demo)';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: n => ['node', 'way', 'relation', 'nd', 'tag', 'member'].includes(n) });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchTile(w, s, e, n) {
  const url = `https://api.openstreetmap.org/api/0.6/map?bbox=${w.toFixed(5)},${s.toFixed(5)},${e.toFixed(5)},${n.toFixed(5)}`;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.ok) return parser.parse(await r.text()).osm;
    console.warn(`tile ${url} -> ${r.status}, retry ${attempt}`);
    await sleep(2000 * 2 ** attempt);
  }
  throw new Error(`failed ${url}`);
}

const tagsOf = el => Object.fromEntries((el.tag || []).map(t => [t.k, t.v]));
const num = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null; };

const nodes = new Map(), ways = new Map(), rels = new Map();
let fetched = 0;
for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
  const osm = await fetchTile(W + (E - W) * i / NX, S + (N - S) * j / NY, W + (E - W) * (i + 1) / NX, S + (N - S) * (j + 1) / NY);
  for (const n of osm.node || []) nodes.set(n.id, [+n.lon, +n.lat]);
  for (const w of osm.way || []) if (!ways.has(w.id)) ways.set(w.id, { tags: tagsOf(w), nds: (w.nd || []).map(x => x.ref) });
  for (const r of osm.relation || []) if (!rels.has(r.id)) rels.set(r.id, { tags: tagsOf(r), mem: r.member || [] });
  console.log(`tile ${++fetched}/${NX * NY}: ${nodes.size} nodes, ${ways.size} ways`);
  await sleep(500); // be polite to the OSM API
}

function heightOf(t) {
  const h = num(t.height), lv = num(t['building:levels']);
  if (h) return { height_m: h, height_source: 'tagged', levels: lv };
  if (lv) return { height_m: Math.round(lv * LEVEL_HEIGHT * 10) / 10, height_source: 'levels', levels: lv };
  return { height_m: DEFAULT_HEIGHT, height_source: 'default', levels: null };
}
const minHeight = t => num(t.min_height) ?? (num(t['building:min_level']) ? num(t['building:min_level']) * LEVEL_HEIGHT : 0);

const buildings = [], roads = [];
for (const [id, w] of ways) {
  const t = w.tags, coords = w.nds.map(r => nodes.get(r));
  if (coords.some(c => !c)) continue;
  if (t.building || t['building:part']) {
    if (coords.length < 4) continue;
    buildings.push({ osm_id: 'w' + id, kind: t.building ? 'building' : 'building_part', building: t.building || t['building:part'], name: t['name:en'] || t.name || null,
      ...heightOf(t), min_height_m: minHeight(t), geom: { type: 'MultiPolygon', coordinates: [[coords]] } });
  } else if (t.highway) {
    roads.push({ osm_id: 'w' + id, highway: t.highway, name: t['name:en'] || t.name || null, width_m: num(t.width), width_source: num(t.width) ? 'tagged' : 'none',
      lanes: num(t.lanes) ? Math.round(num(t.lanes)) : null, oneway: t.oneway === 'yes' ? true : t.oneway === 'no' ? false : null, geom: { type: 'LineString', coordinates: coords } });
  }
}
for (const [id, r] of rels) {
  if (!r.tags.building || r.tags.type !== 'multipolygon') continue;
  const rings = r.mem.filter(m => m.type === 'way' && m.role === 'outer').map(m => ways.get(m.ref)?.nds.map(x => nodes.get(x)));
  if (!rings.length || rings.some(rg => !rg || rg.some(c => !c) || rg[0][0] !== rg.at(-1)[0] || rg[0][1] !== rg.at(-1)[1])) continue; // multi-way outers skipped (logged in stats)
  buildings.push({ osm_id: 'r' + id, kind: 'building', building: r.tags.building, name: r.tags['name:en'] || r.tags.name || null,
    ...heightOf(r.tags), min_height_m: minHeight(r.tags), geom: { type: 'MultiPolygon', coordinates: rings.map(rg => [rg]) } });
}

const stats = {
  buildings: buildings.length,
  height_tagged: buildings.filter(b => b.height_source === 'tagged').length,
  height_levels: buildings.filter(b => b.height_source === 'levels').length,
  height_default: buildings.filter(b => b.height_source === 'default').length,
  roads: roads.length,
  roads_width_tagged: roads.filter(r => r.width_source === 'tagged').length,
};
console.log(stats);

if (process.env.DRY_RUN) {
  fs.mkdirSync('data', { recursive: true });
  const fc = { type: 'FeatureCollection', features: [
    ...buildings.map(({ geom, ...p }) => ({ type: 'Feature', properties: { layer: 'building', ...p }, geometry: geom })),
    ...roads.map(({ geom, ...p }) => ({ type: 'Feature', properties: { layer: 'road', ...p }, geometry: geom })) ] };
  fs.writeFileSync(`data/${AREA}.geojson`, JSON.stringify(fc));
  console.log(`wrote data/${AREA}.geojson`);
  process.exit(0);
}

const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  await db.query('begin');
  const { rows: [snap] } = await db.query(
    `insert into gis.osm_snapshot (area_name, bbox, source) values ($1, ST_MakeEnvelope($2,$3,$4,$5,4326), $6) returning id`,
    [AREA, W, S, E, N, 'OpenStreetMap API 0.6 /map, ODbL']);
  const batch = async (table, cols, rows, geomCol = 'geom') => {
    for (let k = 0; k < rows.length; k += 500) {
      const chunk = rows.slice(k, k + 500), vals = [], params = [];
      chunk.forEach((row, ri) => {
        const ph = cols.map((c, ci) => { params.push(c === geomCol ? JSON.stringify(row[c]) : row[c]); const p = `$${ri * cols.length + ci + 2}`; return c === geomCol ? `ST_SetSRID(ST_GeomFromGeoJSON(${p}),4326)` : p; });
        vals.push(`($1, ${ph.join(', ')})`);
      });
      await db.query(`insert into gis.${table} (snapshot_id, ${cols.join(', ')}) values ${vals.join(', ')} on conflict do nothing`, [snap.id, ...params]);
    }
  };
  await batch('building', ['osm_id', 'kind', 'building', 'name', 'height_m', 'height_source', 'levels', 'min_height_m', 'geom'], buildings);
  await batch('road', ['osm_id', 'highway', 'name', 'width_m', 'width_source', 'lanes', 'oneway', 'geom'], roads);
  // Repair any invalid footprints rather than dropping them.
  await db.query(`update gis.building set geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(geom), 3)) where snapshot_id = $1 and not ST_IsValid(geom)`, [snap.id]);
  await db.query(`update gis.osm_snapshot set status = 'retired' where area_name = $1 and status = 'active'`, [AREA]);
  await db.query(`update gis.osm_snapshot set status = 'active', building_count = $2, road_count = $3 where id = $1`, [snap.id, stats.buildings, stats.roads]);
  await db.query('commit');
  console.log(`snapshot ${snap.id} active`);
} catch (e) {
  await db.query('rollback');
  throw e;
} finally {
  await db.end();
}
