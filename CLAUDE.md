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
- Architecture (approved 12 Dec): https://claude.ai/artifact/7PUP21zaoyTqTAam3r6iC4 . Packages depend one way:
  contracts <- geometry <- rules <- engine. All calculation runs behind the API; the web app only renders.
- `packages/contracts/` zod schemas for every boundary: RulePack/Rule, one schema per rule kind, Program,
  DesignRequest, DesignResult, DesignRun
- `packages/geometry/` ellipsoidal local frame (`geo.ts`), Clipper ops (`clip.ts`), point-in-polygon
- `packages/rules/` RuleSource (+ CachedRuleSource decorator; FileRuleSource via `@massing/rules/node`), resolver,
  RuleKindRegistry with one handler class per kind (compile -> constraints, check, describe). New kind = new handler
- `packages/engine/` DesignEngine stages: Plot -> RuleCompiler -> EnvelopeBuilder -> RegimePlanner -> FloorStacker
  with SchemeGenerator plugins (PodiumTower, SteppedSlab) -> SchemeChecker -> rule table; ProgramCatalog (data)
- `packages/site/` ParcelSource interface (+ GeoJsonParcelSource) and SiteScreener (grades a parcel high-rise /
  low-rise / not-buildable via DesignEngine.screen, no geometry). `fixtures/parcels/silom-mock.geojson` = MOCK
  parcels derived from OSM (ODbL) by `npm run parcels:mock`; NOT legal boundaries. A licensed cadastre plugs in
  as another ParcelSource
- `supabase/migrations/` PostGIS schema `gis` (live: snapshot 1, ~9,300 buildings, `site_tile(z,x,y)`)
- `scripts/ingest-osm.mjs` + `.github/workflows/ingest-osm.yml` OSM -> Supabase (working)
- `apps/web/` Vite + React + MapLibre; calls the API and renders runs; no engine code in the bundle
- `apps/api/` Node API bundled with esbuild: Router, container.ts (composition root), feature folders
  (designs, rulesets, zones, programs, context, frontages). Supabase anon key only, no `app` writes.
  `RULES_SOURCE=file` reads rules/ and rules/zones locally (offline runs)

## Status (Sat 12 Dec, initial web/API vertical slice)
- M0 data pipeline: DONE. M1 engine: 10/10 acceptance tests pass (`npm test`).
- M2 database: migrations 0002_app (scenarios, profiles, audit; schema `app` locked to service_role)
  and 0003_rules (versioned packs, immutability triggers, zones, RPCs list_packs/get_packs/zone_at/
  frontage_roads). `npm run test:db` checks them on in-memory PostGIS. `.github/workflows/db.yml`
  applies migrations and publishes rules/ on push. Live rules access is verified; context tiles
  return HTTP 200 through the API (checked 12 Dec).
- M3 initial vertical slice: map, plot drawing, one manually entered frontage, worker-based engine
  run, and result/rule panels. The API exposes health, pack, point-zone, frontage-suggestion, and
  vector-tile read routes. It uses only the Supabase anon key and does not write to `app`.
- Remaining M3/M4 work: restore live tile read grants, add a full zone-boundary/whole-plot check,
  improve frontage editing, and profile the worker run. `zone_at` only resolves a point, and the P.5
  boundary remains approximate. No anonymous scenario save/share endpoint exists yet.
- Performance remains open: the 60-vertex acceptance case is around 1.0-1.2 s on this machine;
  target < 100 ms. Profile before optimizing.
- 12 Dec restructure: engine 3.0.0 in packages (core removed); output identical to engine 2.0 on 16 plot cases.
  Routes: GET /healthz, /v1/programs, /v1/rulesets, /v1/rulesets/:pack/:version, POST /v1/designs, GET
  /v1/designs/:id (runs kept in memory only), POST /v1/zones/lookup, /v1/frontages/lookup, GET /v1/context/tiles/:z/:x/:y.
  v2 packs published to live Supabase (12 Dec, run 48944797474); the API reads them by default.
- 12 Dec site finder: GET /v1/sites?bbox=w,s,e,n&buildingType= and /v1/sites/:id (mock parcels, graded,
  best first; CachedZoneResolver decorator). Web opens on "Pick a site": graded parcels on the map + ranked
  list; picking one fills plot + suggested frontages (widths labelled as estimates) and runs the design.
  Drawing is the alternative path. Cold /v1/sites on Supabase ~8 s (250 zone_at calls), ~0.2 s warm.
- 12 Dec parking + green area: rule kinds `parking` (rules/mr7/2537) and `green-area` (rules/onep-green/2548),
  all values `to-verify`. Green area adds an open-ground need (options are drawn to comply); the parking row is
  `advisory` (CheckRow.advisory: tests a design assumption, shown as "review", does not fail the option).
  Program gained personsPerUnit, parkingM2PerSpace, basementCoverage, maxBasementLevels, plantableShare.
  The new packs reach live Supabase only after a push (db.yml); until then run the API with RULES_SOURCE=file.
- 13 Dec site plan: engine stage SitePlanner (packages/engine/src/site) lays out each option's ground floor: building,
  fire lane (new kind `fire-lane`, mr33@2535.0.2, 6 m, high-rise, podium included), one driveway from the widest road,
  garden (strips under minGardenWidthM count as paving). Scheme.site carries the zones. Green area is a GardenNeed met on
  the measured garden: DesignEngine.fitSite shrinks a footprint until it fits (plantableShare assumption removed).
  Low-rise forms spread the floor-area cap over every floor under the height limit (plateBudgetM2).
- 13 Dec option variants: each form declares the program values it varies (SchemeGenerator.varies); VariantSpace
  (engine/src/schemes/variants.json) sweeps them at several heights; high-rise lower variants are the full stack cut
  lower. option-set.ts drops duplicate buildings (base options win) and marks tradeOff = most floor area for its height.
  Si Lom plot: 40 options, all pass, ~1 s engine; response ~1.4 MB (trim floor geometry if it grows). Web: OptionsChart
  (height vs floor area, colours in form-series.ts, validated all-pairs) and a best/all list switch.
- 13 Dec footprint shapes: engine/src/shapes. shapes.json (data) lists 12 library shapes on templates.ts (bar, rect, L, U, T,
  H, plus, Y, courtyard, ellipse, ngon, twin; each a union of convex parts). ShapeFitter finds the largest size up to the
  target that fits the ground slice at the site's angles (geometry placements(): Minkowski-style sweep of convex parts)
  and places it centre/front/back/corner (towers vary placement). ShapeGenerator per shape (optional: dropped where it does
  not fit; fullHeightOnly). U and H do not nest (nested: false), so the fitter tests them at every size. Option dedupe
  compares ground geometry, not just figures. Floor.polys is null when a floor repeats the one below; output lon/lat
  rounded to 8 decimals. Web: chart colour = family (podium/tower/block, 3 hues max), diamond = library shape; Shapes list.
  Si Lom: 85 options, all pass, ~1.2 s engine, ~1.6 MB. AT-12 (60-vertex) ~2.9 s (was ~1.2 s): profile before more shapes.
- 13 Dec own footprint: DesignRequest.footprint (lon/lat) adds two per-request forms (schemes/custom-footprint.ts,
  family `custom`): as drawn (the exact shape, rising until the envelope cuts into it; ground breaches kept for the
  checklist) and fitted (cut to the envelope, shrunk for the garden). Web: FootprintCard on Options draws on the map
  (dashed ink outline), stored in Tweaks; chart shows it as ink squares.
- 13 Dec deploy: Vercel services (beta), vercel.json at the repo root. `web` (apps/web, vite, built with
  VITE_API_BASE_URL=/api) and `api` (apps/api, node; entrypoint apps/api/vercel.cjs (committed; re-exports dist/server.js, the CommonJS handler build.mjs bundles; Vercel loads dist/server.js itself as CommonJS, so keep that name and format; the local server is dist/main.mjs) with rules/ and
  the mock parcels in dist/data). Both public: /api/* -> api (gets the original path; vercel.ts strips /api), the
  rest -> web. No bindings: the browser calls /api, the API calls only Supabase. Vercel env: SUPABASE_URL,
  SUPABASE_ANON_KEY. Runs are in memory per instance. Live at https://silom-osm-1ue1.vercel.app (13 Dec, 4f1c74f).
- 13 Dec floor plans (part 1): POST /v1/floor-plans {request, option} (stateless; one option at a time, so runs stay small)
  -> DesignEngine.floorPlans -> engine/src/floorplan: cores (lifts from Program.floorAreaPerLiftM2, max 8 per core, extra cores
  spread out; stairs from new rule kind `fire-escape`: mr33@2535.0.3 high-rise 2 stairs/60 m, mr55@2543.68.2 from 4 floors,
  both to-verify, checked via optional handler.checkPlan), units cut along the facade at Program.unitDepthM (corner mitres,
  slivers joined), corridor, light well; ground floor lobby + drop-off at the driveway. Layout sizes in floorplan/layout.json.
  Web: "Floor plans" tab (FloorPlansPanel, FloorPlanDrawing, SVG download). Not yet: basement parking (part 2); a core near a
  wing end can be clipped by the plate edge. The "Not modelled yet" box was removed from the option summary.
- 13 Dec sculpted forms: engine/src/sculpted. sculpted.json (data) lists forms, one class per kind: road-taper (blocks whose
  road faces curve back, d(t) = depth·(1 − topShare)·t^curve, t = floor height / form height; which faces curve comes from the
  plot's road edges via SiteFrame.roads), tower-taper (scale 1 − (1 − topScale)·t^curve), twist (degrees per floor). Corners
  rounded (geometry roundCorners); every plate is cut to the envelope, so they comply by construction. Generators flagged
  heightAware get ctx.targetHeightM: FloorStacker.stack bisects the aim height (the reached height falls as the aim rises) to
  within a floor. Si Lom: 99 options, all pass, ~2.3 MB. AT-12 ~6 s (timeout 15 s; it checks validity, not speed).
- 13 Dec speed-ups (profiled): garden fitting (fitSite re-stacking) was ~75% of a run, the plate width test the costliest
  step. UsablePlates caches that test by plate geometry for the run (envelope-cut upper floors recur across fitting rounds,
  height searches and variants); shrinkToArea stops at 0.1 mm. Si Lom over local HTTP ~1.4 s warm (was ~3.0 s); figures
  moved by under 3 m², no floor count or pass changed. Next lever: the sculpted height search (~24% of a run).
- 13 Dec drawing tools: DesignRequest.footprint is a list of shapes (contracts/footprint.ts: polygon, rectangle 3 clicks,
  circle 2, ellipse 3, regular 2 + sides; a plain outline is still read as one polygon). The web sends only clicks; the
  engine's FootprintBuilder (engine/src/footprint, one builder class per kind, curve tolerance in shapes.json) builds them in
  the plot's local frame and unions them (overlaps merge, separate shapes stay separate parts). POST /v1/footprints/preview
  returns the built outline + area while drawing (useFootprintDraft). Click counts live in the zod-free
  @massing/contracts/footprint-kinds so the web bundle carries no zod. vitest.config.ts: testTimeout 20 s.
- Current checks: 116 tests pass (`npm test`), web and API builds pass; local API + web verified end to end
  (design run 201, tiles 200). Production verified 13 Dec: healthz (supabase rules), programs, sites, design run 201 (~4.7 s), run by id, tiles 200.

## Rules of the road
- Areas only from the ellipsoidal local frame (`geo.ts`), never Web Mercator pixels.
- Every number shown in the UI must trace to a rule (clause + pack) or a labelled assumption.
- Values marked `verified: "to-verify"` must stay visibly labelled until checked in Thai sources.
- Supabase: `gis`/`rules` read-only to browsers; `app` schema not exposed, Edge Functions only.
