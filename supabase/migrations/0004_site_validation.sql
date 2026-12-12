-- Validate candidate plots against the active context snapshot and the full zone polygon.
-- These functions are read-only and expose only the data needed by the API.

create or replace function public.candidate_building_conflicts(candidates jsonb)
returns table (snapshot_id text, snapshot_fetched_at timestamptz, parcel_id text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if candidates is null or jsonb_typeof(candidates) is distinct from 'array' or jsonb_array_length(candidates) > 500 then
    raise exception 'candidates must be an array of at most 500 entries';
  end if;

  return query
  with snapshot as (
    select s.id, s.fetched_at
    from gis.osm_snapshot s
    where s.status = 'active'
    order by s.fetched_at desc
    limit 1
  ), plots as (
    select c->>'id' as id,
           extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON((c->'geometry')::text), 4326) as geom
    from jsonb_array_elements(candidates) as items(c)
  ), conflicts as (
    select distinct p.id
    from plots p
    join snapshot s on true
    join gis.building b on b.snapshot_id = s.id
    where extensions.ST_Intersects(p.geom, b.geom)
      and extensions.ST_Relate(p.geom, b.geom, 'T********')
  )
  select s.id::text, s.fetched_at, c.id
  from snapshot s
  left join conflicts c on true;
end $$;

create or replace function public.zone_coverage(plot jsonb, layer text default null)
returns table (code text, name text, layer_id text, accuracy text, covers_plot boolean)
language sql stable security invoker set search_path = '' as $$
  with l as (
    select zl.id, zl.accuracy
    from rules.zone_layer zl
    where zl.id = layer
       or (layer is null and exists (
         select 1 from rules.rule_pack_version v
         where v.pack_id = zl.plan_pack_id and v.version = zl.plan_version and v.status = 'in-force'
       ))
    order by zl.created_at desc
    limit 1
  ), p as (
    select extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON(plot::text), 4326) as geom
  )
  select z.code, z.name, z.layer_id, l.accuracy, extensions.ST_Covers(z.geom, p.geom)
  from rules.zone z
  join l on l.id = z.layer_id
  cross join p
  where extensions.ST_Intersects(z.geom, p.geom)
  order by z.code;
$$;

create or replace function public.zone_coverages(plots jsonb)
returns table (plot_id text, code text, name text, layer_id text, accuracy text, covers_plot boolean)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if plots is null or jsonb_typeof(plots) is distinct from 'array' or jsonb_array_length(plots) > 500 then
    raise exception 'plots must be an array of at most 500 entries';
  end if;

  return query
  with l as (
    select zl.id, zl.accuracy
    from rules.zone_layer zl
    where exists (
      select 1 from rules.rule_pack_version v
      where v.pack_id = zl.plan_pack_id and v.version = zl.plan_version and v.status = 'in-force'
    )
    order by zl.created_at desc
    limit 1
  ), p as (
    select c->>'id' as id,
           extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON((c->'geometry')::text), 4326) as geom
    from jsonb_array_elements(plots) as items(c)
  )
  select p.id, z.code, z.name, z.layer_id, l.accuracy, extensions.ST_Covers(z.geom, p.geom)
  from p
  join l on true
  join rules.zone z on z.layer_id = l.id and extensions.ST_Intersects(z.geom, p.geom)
  order by p.id, z.code;
end $$;

revoke all on function public.candidate_building_conflicts(jsonb), public.zone_coverage(jsonb, text) from public;
revoke all on function public.zone_coverages(jsonb) from public;
grant execute on function public.candidate_building_conflicts(jsonb), public.zone_coverage(jsonb, text), public.zone_coverages(jsonb) to anon, authenticated, service_role;
