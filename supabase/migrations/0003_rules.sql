-- Versioned regulations and zone maps.
-- A rule pack = one legal instrument; a pack version is immutable once it leaves 'draft'.
-- Browsers read packs and zones through the public functions at the end; nothing here is writable
-- by anon or authenticated.
create schema if not exists rules;

create table if not exists rules.rule_pack (
  id           text primary key check (id ~ '^[a-z0-9-]+$'),
  instrument   text not null,
  jurisdiction text not null default 'TH-10',   -- ISO 3166-2 Bangkok
  created_at   timestamptz not null default now()
);

create table if not exists rules.rule_pack_version (
  pack_id        text not null references rules.rule_pack(id),
  version        text not null,
  status         text not null check (status in ('draft', 'in-force', 'superseded')),
  effective_from date,
  effective_to   date,
  content        jsonb not null,               -- the full pack JSON: manifest + rules
  content_hash   text  not null,
  sources        jsonb not null default '[]'::jsonb,
  changelog      text,
  published_at   timestamptz not null default now(),
  promoted_at    timestamptz,
  primary key (pack_id, version),
  check (effective_to is null or effective_from is null or effective_to >= effective_from)
);
-- At most one version of each pack is in force.
create unique index if not exists one_in_force_per_pack
  on rules.rule_pack_version (pack_id) where status = 'in-force';

-- Published versions are immutable: only status and dates may change, and they cannot be deleted.
create or replace function rules.guard_pack_version() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'pack %@% is %, it cannot be deleted', old.pack_id, old.version, old.status;
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (new.content is distinct from old.content or new.content_hash is distinct from old.content_hash) then
    raise exception 'pack %@% is %; publish a new version instead of editing it', old.pack_id, old.version, old.status;
  end if;
  if old.status = 'superseded' and new.status <> 'superseded' then
    raise exception 'pack %@% is superseded and cannot be reinstated; publish a new version', old.pack_id, old.version;
  end if;
  return new;
end $$;
drop trigger if exists guard_pack_version on rules.rule_pack_version;
create trigger guard_pack_version before update or delete on rules.rule_pack_version
  for each row execute function rules.guard_pack_version();

create or replace function rules.audit_pack_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into app.audit_log (action, entity, before, after)
  values (
    case when tg_op = 'INSERT' then 'pack.publish' when new.status is distinct from old.status then 'pack.status' else 'pack.update' end,
    'rules.rule_pack_version:' || new.pack_id || '@' || new.version,
    case when tg_op = 'UPDATE' then jsonb_build_object('status', old.status, 'content_hash', old.content_hash) end,
    jsonb_build_object('status', new.status, 'content_hash', new.content_hash));
  return new;
end $$;
drop trigger if exists audit_pack_version on rules.rule_pack_version;
create trigger audit_pack_version after insert or update on rules.rule_pack_version
  for each row execute function rules.audit_pack_version();

-- Zone maps belong to a plan version.
create table if not exists rules.zone_layer (
  id              text primary key,             -- e.g. 'bkk-plan@2556.0.0'
  plan_pack_id    text not null,
  plan_version    text not null,
  dataset_version text not null,                -- bump when the boundary is retraced
  source          text,
  accuracy        text not null check (accuracy in ('official', 'traced', 'approximate')),
  created_at      timestamptz not null default now(),
  foreign key (plan_pack_id, plan_version) references rules.rule_pack_version(pack_id, version)
);

create table if not exists rules.zone (
  id       bigserial primary key,
  layer_id text not null references rules.zone_layer(id) on delete cascade,
  code     text not null,                        -- e.g. 'P5'
  name     text not null,
  geom     geometry(MultiPolygon, 4326) not null check (ST_IsValid(geom)),
  unique (layer_id, code)
);
create index if not exists zone_geom_idx on rules.zone using gist (geom);

-- Cache of resolver output, content-addressed by the hash the engine computes.
create table if not exists rules.resolved_ruleset (
  hash           text primary key,
  inputs         jsonb not null,               -- zone, building type, selected pack versions
  content        jsonb not null,
  engine_version text not null,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- read API (public functions)

-- Catalogue for the plan selector.
create or replace function public.list_packs()
returns table (pack_id text, version text, status text, instrument text, effective_from date,
               effective_to date, changelog text, content_hash text, published_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select v.pack_id, v.version, v.status, p.instrument, v.effective_from, v.effective_to,
         v.changelog, v.content_hash, v.published_at
  from rules.rule_pack_version v join rules.rule_pack p on p.id = v.pack_id
  where v.status in ('in-force', 'draft')
  order by v.pack_id, v.published_at desc;
$$;

-- Full pack contents for the engine: one version per pack, the selected one or the one in force.
-- selection: {"bkk-plan": "2556.0.0", ...}
create or replace function public.get_packs(selection jsonb default '{}'::jsonb)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(v.content order by v.pack_id), '[]'::jsonb)
  from rules.rule_pack_version v
  where case when selection ? v.pack_id then v.version = selection ->> v.pack_id
             else v.status = 'in-force' end;
$$;

-- Which zone contains a point, under a plan version (default: the in-force city plan).
create or replace function public.zone_at(lon double precision, lat double precision, layer text default null)
returns table (code text, name text, layer_id text, accuracy text, distance_to_edge_m double precision)
language sql stable security invoker set search_path = '' as $$
  with l as (
    select zl.id, zl.accuracy from rules.zone_layer zl
    where zl.id = layer
       or (layer is null and exists (select 1 from rules.rule_pack_version v
             where v.pack_id = zl.plan_pack_id and v.version = zl.plan_version and v.status = 'in-force'))
    order by zl.created_at desc limit 1
  ), pt as (select extensions.ST_SetSRID(extensions.ST_MakePoint(lon, lat), 4326) g)
  select z.code, z.name, z.layer_id, l.accuracy,
         extensions.ST_Distance(extensions.ST_Boundary(z.geom)::extensions.geography, pt.g::extensions.geography)
  from rules.zone z join l on l.id = z.layer_id, pt
  where extensions.ST_Intersects(z.geom, pt.g);
$$;

-- Roads near a plot, matched to the plot edge they face, to prefill the frontage editor.
-- plot: GeoJSON Polygon in lon/lat. Edge index i = segment from vertex i to i+1.
create or replace function public.frontage_roads(plot jsonb, buffer_m double precision default 20)
returns table (osm_id text, highway text, name text, width_m real, width_source text, lanes int,
               edge_index int, distance_m double precision)
language sql stable security invoker set search_path = '' as $$
  with p as (select extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON(plot::text), 4326) g),
  segs as (
    select (d.path[1] - 1) as i, d.geom as seg
    from p, lateral extensions.ST_DumpSegments(extensions.ST_ExteriorRing(p.g)) d
  ),
  snap as (select id from gis.osm_snapshot where status = 'active' order by fetched_at desc limit 1),
  near as (
    select r.* from gis.road r, snap, p
    where r.snapshot_id = snap.id
      and r.highway not in ('footway', 'steps', 'path', 'cycleway', 'corridor', 'pedestrian', 'bridleway', 'elevator', 'platform')
      and extensions.ST_DWithin(r.geom::extensions.geography, p.g::extensions.geography, buffer_m)
  )
  select n.osm_id, n.highway, n.name, n.width_m, n.width_source, n.lanes, s.i,
         extensions.ST_Distance(n.geom::extensions.geography, s.seg::extensions.geography)
  from near n
  cross join lateral (
    select segs.i, segs.seg from segs
    order by extensions.ST_Distance(n.geom::extensions.geography, segs.seg::extensions.geography)
    limit 1
  ) s
  order by s.i, 8;
$$;

-- ---------------------------------------------------------------- access
revoke all on schema rules from public;
grant usage on schema rules to anon, authenticated, service_role;
revoke all on all tables in schema rules from public, anon, authenticated;
grant select on all tables in schema rules to anon, authenticated;
grant all on all tables in schema rules to service_role;
grant all on all sequences in schema rules to service_role;
revoke execute on function rules.guard_pack_version(), rules.audit_pack_version() from public, anon, authenticated;
grant execute on function public.list_packs(), public.get_packs(jsonb), public.zone_at(double precision, double precision, text),
  public.frontage_roads(jsonb, double precision) to anon, authenticated, service_role;
