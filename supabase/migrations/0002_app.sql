-- App data: users' saved scenarios and the audit log.
-- Security model (no RLS): the `app` schema is NOT exposed through the Supabase Data API and
-- browsers (anon, authenticated) have no privileges on it. Only Edge Functions (service role)
-- and GitHub Actions read or write it, and they check ownership in code.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists app;

-- 10-character base62 id for share links (/s/{id}); ~59 bits of randomness.
create or replace function app.short_id(len int default 10) returns text
language plpgsql volatile as $$
declare
  alphabet constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  bytes bytea := extensions.gen_random_bytes(len);
  out text := '';
begin
  for i in 0 .. len - 1 loop
    out := out || substr(alphabet, (get_byte(bytes, i) % 62) + 1, 1);
  end loop;
  return out;
end $$;

create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

create table if not exists app.profile (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url   text,
  provider     text check (provider in ('google', 'github')),
  created_at   timestamptz not null default now()
);

create table if not exists app.scenario (
  id             text primary key default app.short_id(),
  owner_id       uuid not null references auth.users(id) on delete cascade,
  name           text not null default 'Untitled plot' check (char_length(name) between 1 and 120),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  plot           geometry(Polygon, 4326) not null check (ST_IsValid(plot) and ST_NPoints(plot) <= 201),
  plot_input     jsonb not null,                       -- vertices exactly as drawn
  frontages      jsonb not null check (jsonb_typeof(frontages) = 'array'),
  building_type  text  not null check (building_type in ('condo', 'office', 'hotel')),
  plan_selection jsonb not null default '{}'::jsonb,   -- {pack_id: version}; empty = in force at save time
  params         jsonb not null default '{}'::jsonb,   -- program overrides, chosen regime
  ruleset_hash   text  not null,
  engine_version text  not null
);
create index if not exists scenario_owner_idx on app.scenario (owner_id, created_at desc);
create index if not exists scenario_plot_idx  on app.scenario using gist (plot);
drop trigger if exists scenario_touch on app.scenario;
create trigger scenario_touch before update on app.scenario
  for each row execute function app.touch_updated_at();

-- Server-computed results. A scenario can be recomputed when rules or the engine change,
-- so a result is keyed by (scenario, ruleset, engine).
create table if not exists app.scenario_result (
  scenario_id    text not null references app.scenario(id) on delete cascade,
  ruleset_hash   text not null,
  engine_version text not null,
  summary        jsonb not null,   -- plot area, chosen regime, GFA caps, binding rules
  regimes        jsonb not null,
  schemes        jsonb not null,   -- floors without geometry + checklists
  client_match   boolean,          -- false = browser and server disagreed (logged as a defect)
  computed_at    timestamptz not null default now(),
  primary key (scenario_id, ruleset_hash, engine_version)
);

create table if not exists app.audit_log (
  id     bigserial primary key,
  actor  text not null default current_user,
  action text not null,          -- e.g. pack.publish, pack.promote, scenario.delete
  entity text not null,          -- e.g. rules.rule_pack_version:bkk-plan@2556.0.0
  before jsonb,
  after  jsonb,
  at     timestamptz not null default now()
);
create index if not exists audit_entity_idx on app.audit_log (entity, at desc);

-- Lock browsers out of the whole schema, now and for tables added later.
revoke all on schema app from public, anon, authenticated;
revoke all on all tables in schema app from public, anon, authenticated;
revoke all on all sequences in schema app from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;
alter default privileges in schema app revoke all on tables from public, anon, authenticated;
alter default privileges in schema app revoke all on functions from public, anon, authenticated;
grant usage on schema app to service_role;
grant all on all tables in schema app to service_role;
grant all on all sequences in schema app to service_role;
grant execute on all functions in schema app to service_role;
