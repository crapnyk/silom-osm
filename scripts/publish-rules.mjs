// Publish rule packs and zone maps from rules/ into Supabase.
// - New pack version: inserted with the status in its manifest. If it is 'in-force', the previous
//   in-force version of that pack becomes 'superseded' (same transaction).
// - Existing version, same content: skipped.
// - Existing version, changed content: allowed only while it is a 'draft'; otherwise the run fails
//   and asks for a new version number (published versions are immutable, enforced in the DB too).
// - Zone files: rules/zones/*.geojson, one layer per plan version; boundaries replaced when the file changes.
// Env: SUPABASE_DB_URL. DRY_RUN=1 validates only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'rules');
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',')}}` : JSON.stringify(v);
const sha = (v) => 'sha256:' + crypto.createHash('sha256').update(typeof v === 'string' ? v : canon(v)).digest('hex');

// ---- load and validate
const errors = [];
const packs = [];
for (const id of fs.readdirSync(ROOT).filter((d) => d !== 'zones' && fs.statSync(path.join(ROOT, d)).isDirectory())) {
  for (const ver of fs.readdirSync(path.join(ROOT, id))) {
    const file = path.join(ROOT, id, ver, 'pack.json');
    let p;
    try { p = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { errors.push(`${file}: ${e.message}`); continue; }
    const m = p.manifest || {};
    if (m.id !== id) errors.push(`${file}: manifest.id "${m.id}" must equal folder "${id}"`);
    if (!String(m.version || '').startsWith(ver)) errors.push(`${file}: manifest.version "${m.version}" must start with folder "${ver}"`);
    if (!['draft', 'in-force', 'superseded'].includes(m.status)) errors.push(`${file}: bad status "${m.status}"`);
    if (!m.instrument) errors.push(`${file}: manifest.instrument missing`);
    const ids = new Set();
    for (const r of p.rules || []) {
      if (!r.id || !r.label || !r.kind || !r.clause) errors.push(`${file}: rule ${r.id ?? '?'} needs id, label, kind, clause`);
      if (!['primary', 'secondary', 'to-verify'].includes(r.verified)) errors.push(`${file}: rule ${r.id} verified must be primary | secondary | to-verify`);
      if (ids.has(r.id)) errors.push(`${file}: duplicate rule id ${r.id}`);
      ids.add(r.id);
    }
    packs.push({ file, pack: p, hash: sha(p) });
  }
}
const inForce = {};
for (const { pack } of packs) if (pack.manifest.status === 'in-force') (inForce[pack.manifest.id] ||= []).push(pack.manifest.version);
for (const [id, v] of Object.entries(inForce)) if (v.length > 1) errors.push(`pack ${id}: more than one version marked in-force in the repo (${v.join(', ')})`);

const zoneFiles = fs.existsSync(path.join(ROOT, 'zones')) ? fs.readdirSync(path.join(ROOT, 'zones')).filter((f) => f.endsWith('.geojson')) : [];
const zones = zoneFiles.map((f) => {
  const text = fs.readFileSync(path.join(ROOT, 'zones', f), 'utf8');
  const fc = JSON.parse(text);
  const plan = fc.features?.[0]?.properties?.planVersion;
  if (!plan || !/^[a-z0-9-]+@.+$/.test(plan)) errors.push(`zones/${f}: every feature needs properties.planVersion like "bkk-plan@2556.0.0"`);
  for (const ft of fc.features || []) if (!ft.properties?.code || !ft.properties?.name) errors.push(`zones/${f}: feature needs properties.code and .name`);
  return { file: f, fc, plan, hash: sha(text), accuracy: fc.features?.[0]?.properties?.accuracy || 'approximate' };
});

if (errors.length) { console.error('Validation failed:\n- ' + errors.join('\n- ')); process.exit(1); }
console.log(`validated ${packs.length} packs, ${zones.length} zone files`);
if (process.env.DRY_RUN || process.argv.includes('--dry-run')) process.exit(0);

// ---- publish
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  await db.query('begin');
  for (const { pack, hash } of packs) {
    const m = pack.manifest;
    await db.query('insert into rules.rule_pack (id, instrument) values ($1, $2) on conflict (id) do update set instrument = excluded.instrument', [m.id, m.instrument]);
    const { rows: [cur] } = await db.query('select status, content_hash from rules.rule_pack_version where pack_id = $1 and version = $2', [m.id, m.version]);
    if (cur && cur.content_hash === hash) { console.log(`= ${m.id}@${m.version} unchanged`); continue; }
    if (cur && cur.status !== 'draft') throw new Error(`${m.id}@${m.version} is ${cur.status} and its content changed: give it a new version number`);
    if (m.status === 'in-force') {
      await db.query(`update rules.rule_pack_version set status = 'superseded', effective_to = coalesce(effective_to, $3::date - 1)
                      where pack_id = $1 and status = 'in-force' and version <> $2`, [m.id, m.version, m.effectiveFrom || new Date().toISOString().slice(0, 10)]);
    }
    const args = [m.id, m.version, m.status, m.effectiveFrom || null, m.effectiveTo || null, JSON.stringify(pack), hash, JSON.stringify(m.sources || []), m.changelog || null];
    if (cur) {
      await db.query(`update rules.rule_pack_version set status=$3, effective_from=$4, effective_to=$5, content=$6, content_hash=$7, sources=$8, changelog=$9,
                      promoted_at = case when $3 = 'in-force' then now() else promoted_at end where pack_id=$1 and version=$2`, args);
      console.log(`~ ${m.id}@${m.version} draft updated (${m.status})`);
    } else {
      await db.query(`insert into rules.rule_pack_version (pack_id, version, status, effective_from, effective_to, content, content_hash, sources, changelog, promoted_at)
                      values ($1,$2,$3,$4,$5,$6,$7,$8,$9, case when $3 = 'in-force' then now() end)`, args);
      console.log(`+ ${m.id}@${m.version} published (${m.status})`);
    }
  }
  for (const z of zones) {
    const [planId, planVersion] = z.plan.split('@');
    const { rows: [cur] } = await db.query('select dataset_version from rules.zone_layer where id = $1', [z.plan]);
    if (cur?.dataset_version === z.hash) { console.log(`= zones ${z.plan} unchanged`); continue; }
    await db.query(`insert into rules.zone_layer (id, plan_pack_id, plan_version, dataset_version, source, accuracy) values ($1,$2,$3,$4,$5,$6)
                    on conflict (id) do update set dataset_version = excluded.dataset_version, source = excluded.source, accuracy = excluded.accuracy`,
      [z.plan, planId, planVersion, z.hash, `rules/zones/${z.file}`, z.accuracy]);
    await db.query('delete from rules.zone where layer_id = $1', [z.plan]);
    for (const f of z.fc.features) {
      await db.query(`insert into rules.zone (layer_id, code, name, geom) values ($1, $2, $3, ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($4), 4326))))`,
        [z.plan, f.properties.code, f.properties.name, JSON.stringify(f.geometry)]);
    }
    await db.query(`insert into app.audit_log (action, entity, after) values ('zones.publish', $1, $2)`, [`rules.zone_layer:${z.plan}`, JSON.stringify({ dataset_version: z.hash, features: z.fc.features.length })]);
    console.log(`+ zones ${z.plan}: ${z.fc.features.length} zone(s), ${z.accuracy}`);
  }
  await db.query('commit');
  console.log('done');
} catch (e) {
  await db.query('rollback');
  console.error(e.message);
  process.exit(1);
} finally {
  await db.end();
}
