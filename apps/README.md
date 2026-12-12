# Web and API workspaces

The public web app is `@massing/web`; it contains no Supabase credentials. `@massing/api` is a
separate Node service with an allowlist of read-only Supabase RPCs. It must use the Supabase anon
key, never the service-role key. The API currently has no save/share or database-write routes.

## Local development

Use Node.js 22.12 or newer.

```powershell
npm install

# Terminal 1: API
Copy-Item apps\api\.env.example apps\api\.env
# Fill SUPABASE_URL and SUPABASE_ANON_KEY in apps\api\.env; never use the service-role key.
npm run dev:api

# Terminal 2: web app
$env:VITE_API_BASE_URL = "http://localhost:8787"
npm run dev
```

`VITE_BASE_TILE_URL` can select a raster basemap. The example uses OpenStreetMap tiles with
attribution; choose a provider and usage plan suitable for public production traffic.

## API routes

- `GET /healthz`
- `GET /v1/packs/catalog`
- `POST /v1/packs` with `{ "selection": { "pack-id": "version" } }`
- `POST /v1/zones/lookup` with a point; this does not classify an entire plot
- `POST /v1/frontages/lookup` with plot GeoJSON; this sends that geometry to Supabase for matching
- `GET /v1/tiles/{z}/{x}/{y}` for the map's vector tiles

The tile endpoint converts PostgREST's JSON `bytea` result to vector-tile bytes. If rule routes work
but tiles return 502, verify the site-data migration has been applied and that the Supabase `anon`
role has its read grants. These grants are safe to reapply in the Supabase SQL Editor:

```sql
grant usage on schema gis to anon, authenticated;
grant select on gis.osm_snapshot, gis.building, gis.road to anon, authenticated;
grant execute on function public.site_tile(int, int, int) to anon, authenticated;
```

## API source layout

- `apps/api/src/server.ts` starts the HTTP server.
- `apps/api/src/app.ts` applies shared request handling, configuration checks, and error responses.
- `apps/api/src/routes/` groups route handlers by feature.
- `apps/api/src/http.ts` contains shared HTTP helpers; `supabase.ts` contains read-only RPC access.
- `apps/api/src/validation.ts` validates request payloads; `tile.ts` decodes tile responses.

Feasibility runs execute in a browser Worker. The current UI does not persist plots or results;
anonymous sharing, rate limiting at the public edge, live Supabase verification, and whole-plot
zone-boundary checks remain before production.
