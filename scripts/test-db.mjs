import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';
// Applies every migration twice to an in-memory PostGIS (mocking Supabase roles), then checks the
// read API, the security model, pack immutability and scenario constraints. Run: node scripts/test-db.mjs
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SUPERSEDE_PREVIOUS_SQL } from './lib/pack-sql.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite({ extensions: { postgis, pgcrypto } });
const ok = (m) => console.log('OK  ', m), bad = (m) => { console.log('FAIL', m); process.exitCode = 1; };
// --- mock Supabase environment
await db.exec(`create schema extensions; create extension postgis with schema extensions;
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create table auth.users (id uuid primary key); grant usage on schema extensions to anon, authenticated, service_role;
  alter database template1 set search_path = "$user", public, extensions;`);
await db.exec(`set search_path = "$user", public, extensions;`);
const migs = fs.readdirSync(`${repo}/supabase/migrations`).sort();
for (let pass = 1; pass <= 2; pass++) for (const f of migs) {
  try { await db.exec(fs.readFileSync(`${repo}/supabase/migrations/${f}`, 'utf8')); } catch (e) { bad(`pass ${pass} ${f}: ${e.message}`); process.exit(1); }
}
ok(`migrations ${migs.join(', ')} applied twice (idempotent)`);
// --- publish packs like publish-rules.mjs will
const packs = fs.readdirSync(`${repo}/rules`).filter(d => d !== 'zones').flatMap(d => fs.readdirSync(`${repo}/rules/${d}`).map(v => JSON.parse(fs.readFileSync(`${repo}/rules/${d}/${v}/pack.json`, 'utf8'))));
for (const p of packs) {
  const m = p.manifest;
  await db.query(`insert into rules.rule_pack (id, instrument) values ($1,$2) on conflict do nothing`, [m.id, m.instrument]);
  await db.query(`insert into rules.rule_pack_version (pack_id, version, status, effective_from, content, content_hash, sources, changelog) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [m.id, m.version, m.status, m.effectiveFrom, JSON.stringify(p), 'h-' + m.version, JSON.stringify(m.sources || []), m.changelog]);
}
ok(`${packs.length} packs published`);
const z = JSON.parse(fs.readFileSync(`${repo}/rules/zones/bkk-plan-2556.geojson`, 'utf8'));
await db.query(`insert into rules.zone_layer (id, plan_pack_id, plan_version, dataset_version, source, accuracy) values ('bkk-plan@2556.0.1','bkk-plan','2556.0.1','demo-1','hand-drawn','approximate')`);
await db.query(`insert into rules.zone (layer_id, code, name, geom) values ('bkk-plan@2556.0.1', $1, $2, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($3),4326)))`, [z.features[0].properties.code, z.features[0].properties.name, JSON.stringify(z.features[0].geometry)]);
// --- gis sample
await db.exec(`insert into gis.osm_snapshot (area_name,bbox,source,status) values ('silom', ST_MakeEnvelope(100.515,13.715,100.545,13.735,4326),'test','active');
  insert into gis.road values (1,'w1','primary','Silom Road',null,'none',4,false, ST_SetSRID(ST_GeomFromText('LINESTRING(100.5290 13.72485, 100.5320 13.72485)'),4326));
  insert into gis.road values (1,'w2','footway','path',null,'none',null,null, ST_SetSRID(ST_GeomFromText('LINESTRING(100.5290 13.72487, 100.5320 13.72487)'),4326));
  insert into gis.building values (1,'w9','building','yes','Tower',120,'levels',37,0, ST_Multi(ST_SetSRID(ST_GeomFromText('POLYGON((100.5300 13.7255,100.5302 13.7255,100.5302 13.7257,100.5300 13.7257,100.5300 13.7255))'),4326)));`);
// --- read API as anon
await db.exec('set role anon');
const gisAccess = (await db.query(`select
  has_schema_privilege('anon', 'gis', 'usage') as schema_usage,
  has_table_privilege('anon', 'gis.osm_snapshot', 'select') as snapshot_read,
  has_table_privilege('anon', 'gis.building', 'select') as building_read,
  has_table_privilege('anon', 'gis.road', 'select') as road_read,
  has_function_privilege('anon', 'public.site_tile(int,int,int)', 'execute') as tile_execute,
  has_function_privilege('anon', 'public.candidate_building_conflicts(jsonb)', 'execute') as candidate_check,
  has_function_privilege('anon', 'public.zone_coverage(jsonb,text)', 'execute') as zone_coverage,
  has_function_privilege('anon', 'public.zone_coverages(jsonb)', 'execute') as zone_coverages`)).rows[0];
Object.values(gisAccess).every(Boolean)
  ? ok('anon GIS schema, table, and site_tile grants')
  : bad('anon GIS access grants ' + JSON.stringify(gisAccess));
const lp = (await db.query('select * from list_packs()')).rows; lp.length === packs.length ? ok(`list_packs: ${lp.length} rows`) : bad('list_packs ' + lp.length);
const gp = (await db.query(`select get_packs() p`)).rows[0].p; gp.length === packs.length && gp.every(p => p.manifest) ? ok(`get_packs: ${gp.map(p => p.manifest.id + '@' + p.manifest.version).join(', ')}`) : bad('get_packs');
const za = (await db.query(`select * from zone_at(100.5300, 13.7245)`)).rows; za[0]?.code === 'P5' ? ok(`zone_at Silom -> ${za[0].code} (${za[0].accuracy}), ${Math.round(za[0].distance_to_edge_m)} m from edge`) : bad('zone_at ' + JSON.stringify(za));
const zo = (await db.query(`select * from zone_at(100.6050, 13.6680)`)).rows; zo.length === 0 ? ok('zone_at Bang Na -> none (outside)') : bad('zone_at outside');
const plot = { type: 'Polygon', coordinates: [[[100.5300, 13.7250], [100.5304, 13.7250], [100.5304, 13.7255], [100.5300, 13.7255], [100.5300, 13.7250]]] };
const zc = (await db.query(`select * from zone_coverage($1::jsonb)`, [JSON.stringify(plot)])).rows;
zc.length === 1 && zc[0].code === 'P5' && zc[0].covers_plot ? ok('zone_coverage confirms the whole plot is inside P5') : bad('zone_coverage ' + JSON.stringify(zc));
const zcs = (await db.query(`select * from zone_coverages($1::jsonb)`, [JSON.stringify([
  { id: 'inside', geometry: plot },
  { id: 'outside', geometry: { type: 'Polygon', coordinates: [[[100.60, 13.66], [100.601, 13.66], [100.601, 13.661], [100.60, 13.661], [100.60, 13.66]]] } },
])])).rows;
zcs.length === 1 && zcs[0].plot_id === 'inside' && zcs[0].covers_plot ? ok('zone_coverages batches plots and returns whole-plot coverage') : bad('zone_coverages ' + JSON.stringify(zcs));
const overlappingPlot = { type: 'Polygon', coordinates: [[[100.53005, 13.72555], [100.53015, 13.72555], [100.53015, 13.72565], [100.53005, 13.72565], [100.53005, 13.72555]]] };
const candidateChecks = (await db.query(`select * from candidate_building_conflicts($1::jsonb)`, [JSON.stringify([
  { id: 'overlap', geometry: overlappingPlot },
  { id: 'clear', geometry: plot },
])])).rows;
candidateChecks.some((r) => r.parcel_id === 'overlap') && !candidateChecks.some((r) => r.parcel_id === 'clear')
  ? ok('candidate_building_conflicts excludes overlap with an active building footprint')
  : bad('candidate_building_conflicts ' + JSON.stringify(candidateChecks));
const fr = (await db.query(`select * from frontage_roads($1::jsonb)`, [JSON.stringify(plot)])).rows;
fr.length === 1 && fr[0].name === 'Silom Road' && fr[0].edge_index === 0 ? ok(`frontage_roads -> ${fr[0].name} on edge ${fr[0].edge_index}, ${fr[0].distance_m.toFixed(1)} m (footway excluded)`) : bad('frontage_roads ' + JSON.stringify(fr));
ok('site_tile skipped here (this PostGIS build lacks protobuf); verified on Supabase earlier');
for (const [label, sql] of [['anon read app.scenario', 'select * from app.scenario'], ['anon write rules', `update rules.rule_pack_version set status='draft'`], ['anon read audit', 'select * from app.audit_log']]) {
  try { await db.query(sql); bad(`${label} was allowed`); } catch (e) { ok(`${label} denied (${e.message.split('\n')[0]})`); }
}
await db.exec('reset role');
// --- immutability and audit
try { await db.query(`update rules.rule_pack_version set content='{}' where pack_id='bkk-plan'`); bad('edit published pack allowed'); } catch (e) { ok('editing a published pack refused: ' + e.message); }
try { await db.query(`delete from rules.rule_pack_version where pack_id='bkk-plan'`); bad('delete allowed'); } catch (e) { ok('deleting a published pack refused'); }
await db.query(`insert into rules.rule_pack_version (pack_id, version, status, content, content_hash) values ('bkk-plan','9999.0.0','in-force','{}','x')`).then(() => bad('two in-force allowed'), () => ok('second in-force version refused'));
// a re-issue with the same start date (format change, values unchanged) supersedes the previous version
{
  const prev = (await db.query(`select version, effective_from from rules.rule_pack_version where pack_id='bkk-plan' and status='in-force'`)).rows[0];
  const from = prev.effective_from instanceof Date ? prev.effective_from.toISOString().slice(0, 10) : String(prev.effective_from);
  try {
    await db.query(SUPERSEDE_PREVIOUS_SQL, ['bkk-plan', '9999.0.1-reissue', from]);
    await db.query(`insert into rules.rule_pack_version (pack_id, version, status, effective_from, content, content_hash) values ('bkk-plan','9999.0.1-reissue','in-force',$1,'{}','r')`, [from]);
    const old = (await db.query(`select status, effective_to >= effective_from as ordered from rules.rule_pack_version where pack_id='bkk-plan' and version=$1`, [prev.version])).rows[0];
    old.status === 'superseded' && old.ordered ? ok(`same-date re-issue supersedes ${prev.version} with a valid end date`) : bad('re-issue ' + JSON.stringify(old));
  } catch (e) { bad('same-date re-issue: ' + e.message); }
}
const au = (await db.query(`select action, count(*)::int n from app.audit_log group by 1`)).rows; ok('audit_log: ' + JSON.stringify(au));
// --- scenario round trip as service role
await db.exec(`insert into auth.users values ('00000000-0000-0000-0000-000000000001')`);
const sc = (await db.query(`insert into app.scenario (owner_id, plot, plot_input, frontages, building_type, ruleset_hash, engine_version)
  values ('00000000-0000-0000-0000-000000000001', ST_SetSRID(ST_GeomFromGeoJSON($1),4326), $1::jsonb, '[]', 'condo', 'abc', '1.0.0') returning id`, [JSON.stringify(plot)])).rows[0].id;
/^[0-9A-Za-z]{10}$/.test(sc) ? ok(`scenario saved with id ${sc}`) : bad('short id ' + sc);
try { await db.query(`insert into app.scenario (owner_id, plot, plot_input, frontages, building_type, ruleset_hash, engine_version) values ('00000000-0000-0000-0000-000000000001', ST_SetSRID(ST_GeomFromText('POLYGON((0 0,1 1,1 0,0 1,0 0))'),4326), '{}', '[]', 'condo','a','1')`); bad('invalid plot allowed'); } catch { ok('self-intersecting plot refused by the database'); }
