# Bangkok plot massing tool (Silom P.5)

Feasibility tool: a developer draws a plot in Bangkok's Silom P.5 zone and sees the legal limits,
the allowed building envelope, and two concept designs with pass/fail checklists, in 3D among the
real buildings. Hiring assignment, deadline 13 Dec 2026 16:36 IST. Live link must work WITHOUT sign-in.

## Docs (source of truth)
- Build plan: https://claude.ai/artifact/QTtfa7QDLgbUER6XRfFNsx (routes, APIs, tables, milestones)
- Requirements + simulation results: https://claude.ai/artifact/XtKqJJnKWfNqoya8w7pBQ6
- Architecture (Fastify parts superseded by the build plan): https://claude.ai/artifact/HnFksNvTx6JDW3s62rghmd

## Layout
- `rules/<pack>/<version>/pack.json` versioned rule packs (data only; no regulatory numbers in code)
- `rules/zones/` zone GeoJSON per plan version (P.5 boundary is APPROXIMATE, to trace)
- `packages/core/` pure TS engine (no DOM/Node/DB): projection, rules resolver, Clipper slices,
  regimes (low-rise <23 m & <10,000 m2 / high-rise), schemes A podium+tower / B stepped slab, checks
- `supabase/migrations/` PostGIS schema `gis` (live: snapshot 1, ~9,300 buildings, `site_tile(z,x,y)`)
- `scripts/ingest-osm.mjs` + `.github/workflows/ingest-osm.yml` OSM -> Supabase (working)
- `apps/web/` (to build) Vite + React + MapLibre; engine in a Web Worker

## Status (Fri 11 Dec, 20:45 IST)
- M0 data pipeline: DONE. M1 engine: 10/10 acceptance tests pass (`npm test`).
- M2 database: migrations 0002_app (scenarios, profiles, audit; schema `app` locked to service_role)
  and 0003_rules (versioned packs, immutability triggers, zones, RPCs list_packs/get_packs/zone_at/
  frontage_roads). `npm run test:db` checks them on in-memory PostGIS. `.github/workflows/db.yml`
  applies migrations and publishes rules/ on push. Not yet run against Supabase.
- OPEN in M1: 60-vertex plot takes ~1.2 s; target < 100 ms. Suspects: envelope slices every 3 m
  up to 400 m, shrinkToArea (30 offset iterations), openingWidth per floor, per-floor checks
  (difference + ringsSegDist over all edges). Profile before optimising.
- Next: M3 web app (map, Silom 3D from site_tile via MapLibre addProtocol POST
  /rest/v1/rpc/site_tile with Accept: application/octet-stream, plot drawing, frontage editor),
  then M4 live envelope/designs in a worker.

## Rules of the road
- Areas only from the ellipsoidal local frame (`geo.ts`), never Web Mercator pixels.
- Every number shown in the UI must trace to a rule (clause + pack) or a labelled assumption.
- Values marked `verified: "to-verify"` must stay visibly labelled until checked in Thai sources.
- Supabase: `gis`/`rules` read-only to browsers; `app` schema not exposed, Edge Functions only.
