// Composition root: the only place that picks implementations. Everything else depends
// on interfaces (RuleSource, ZoneResolver, DesignRunRepository) passed in here.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DesignEngine, ProgramCatalog } from '@massing/engine';
import { CachedRuleSource, type RuleSource } from '@massing/rules';
import { FileRuleSource } from '@massing/rules/node';
import { GeoJsonParcelSource, SiteScreener, type ParcelCollection } from '@massing/site';
import type { ApiConfig } from './config.js';
import { InMemoryDesignRunRepository } from './designs/design-run-repository.js';
import { DesignService } from './designs/design-service.js';
import { FootprintService } from './footprints/footprint-service.js';
import { SiteService } from './sites/site-service.js';
import { LiveBuildingChecker } from './sites/live-building-checker.js';
import { SupabaseRuleSource } from './rulesets/supabase-rule-source.js';
import { SupabaseClient } from './supabase/supabase-client.js';
import { CachedZoneResolver } from './zones/cached-zone-resolver.js';
import { FileZoneResolver } from './zones/file-zone-resolver.js';
import { SupabaseZoneResolver } from './zones/supabase-zone-resolver.js';
import type { ZoneResolver } from './zones/zone-resolver.js';

export interface Container {
  config: ApiConfig;
  supabase: SupabaseClient | null;
  rules: RuleSource;
  zones: ZoneResolver;
  programs: ProgramCatalog;
  designs: DesignService;
  footprints: FootprintService;
  sites: SiteService;
}

/** Data a deployment can hand in instead of reading files (a serverless bundle carries the parcels inside it). */
export interface ContainerData { parcels?: ParcelCollection }

export function createContainer(config: ApiConfig, data: ContainerData = {}): Container {
  const supabase = config.supabase ? new SupabaseClient(config.supabase.url, config.supabase.anonKey) : null;
  const fromSupabase = config.rulesSource === 'supabase' && supabase;
  const rules = new CachedRuleSource(fromSupabase ? new SupabaseRuleSource(supabase) : new FileRuleSource(config.rulesDir), config.rulesCacheMs);
  const zones = new CachedZoneResolver(
    fromSupabase ? new SupabaseZoneResolver(supabase) : new FileZoneResolver(path.join(config.rulesDir, 'zones')),
    config.zoneCacheEntries,
  );
  const programs = new ProgramCatalog();
  const engine = new DesignEngine();
  const designs = new DesignService({ rules, zones, programs, engine, runs: new InMemoryDesignRunRepository(config.maxStoredRuns) });
  const parcels = new GeoJsonParcelSource(data.parcels ?? (JSON.parse(readFileSync(config.parcelsFile, 'utf8')) as ParcelCollection));
  const sites = new SiteService({
    parcels, zones, rules, programs, screener: new SiteScreener(engine),
    maxSites: config.maxSitesPerRequest, zoneConcurrency: config.zoneConcurrency,
    buildingChecker: supabase ? new LiveBuildingChecker(supabase) : undefined,
  });
  return { config, supabase, rules, zones, programs, designs, footprints: new FootprintService(engine), sites };
}
