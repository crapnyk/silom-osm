-- Site context: versioned OpenStreetMap snapshots in PostGIS.
create extension if not exists postgis with schema extensions;
create schema if not exists gis;

create table if not exists gis.osm_snapshot (
  id            bigserial primary key,
  area_name     text        not null,
  bbox          geometry(Polygon, 4326) not null,
  source        text        not null,
  fetched_at    timestamptz not null default now(),
  status        text        not null default 'loading' check (status in ('loading', 'active', 'retired')),
  building_count int,
  road_count     int
);

create table if not exists gis.building (
  snapshot_id   bigint not null references gis.osm_snapshot(id) on delete cascade,
  osm_id        text   not null,
  kind          text   not null check (kind in ('building', 'building_part')),
  building      text,
  name          text,
  height_m      real,                       -- final height used for rendering
  height_source text   not null check (height_source in ('tagged', 'levels', 'default')),
  levels        real,
  min_height_m  real   not null default 0,
  geom          geometry(MultiPolygon, 4326) not null,
  primary key (snapshot_id, osm_id)
);
create index if not exists building_geom_idx on gis.building using gist (geom);

create table if not exists gis.road (
  snapshot_id   bigint not null references gis.osm_snapshot(id) on delete cascade,
  osm_id        text   not null,
  highway       text   not null,
  name          text,
  width_m       real,
  width_source  text   not null check (width_source in ('tagged', 'none')),
  lanes         int,
  oneway        boolean,
  geom          geometry(LineString, 4326) not null,
  primary key (snapshot_id, osm_id)
);
create index if not exists road_geom_idx on gis.road using gist (geom);

-- Only one active snapshot per area.
create unique index if not exists one_active_snapshot on gis.osm_snapshot (area_name) where status = 'active';

-- Vector tiles for the map: buildings + roads of the active snapshot.
create or replace function public.site_tile(z int, x int, y int)
returns bytea language sql stable parallel safe as $$
  with s as (select id from gis.osm_snapshot where status = 'active' order by fetched_at desc limit 1),
  env as (select ST_TileEnvelope(z, x, y) as e),
  b as (
    select ST_AsMVTGeom(ST_Transform(geom, 3857), env.e) as geom, osm_id, building, name, height_m, height_source, min_height_m
    from gis.building, env, s
    where snapshot_id = s.id and geom && ST_Transform(env.e, 4326)
  ),
  r as (
    select ST_AsMVTGeom(ST_Transform(geom, 3857), env.e) as geom, osm_id, highway, name, width_m, width_source, lanes
    from gis.road, env, s
    where snapshot_id = s.id and geom && ST_Transform(env.e, 4326)
  )
  select coalesce((select ST_AsMVT(b, 'buildings') from b), '') || coalesce((select ST_AsMVT(r, 'roads') from r), '');
$$;

-- Public read-only access for the web app.
grant usage on schema gis to anon, authenticated;
grant select on gis.osm_snapshot, gis.building, gis.road to anon, authenticated;
grant execute on function public.site_tile(int, int, int) to anon, authenticated;
