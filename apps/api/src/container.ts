// Composition root: the only place that picks implementations. Everything else depends
// on interfaces (RuleSource, ZoneResolver, DesignRunRepository) passed in here.
import path from 'node:path';
import { DesignEngine, ProgramCatalog } from '@massing/engine';
import { CachedRuleSource, type RuleSource } from '@massing/rules';
import { FileRuleSource } from '@massing/rules/node';
import type { ApiConfig } from './config.js';
import { InMemoryDesignRunRepository } from './designs/design-run-repository.js';
import { DesignService } from './designs/design-service.js';
import { SupabaseRuleSource } from './rulesets/supabase-rule-source.js';
import { SupabaseClient } from './supabase/supabase-client.js';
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
}

export function createContainer(config: ApiConfig): Container {
  const supabase = config.supabase ? new SupabaseClient(config.supabase.url, config.supabase.anonKey) : null;
  const fromSupabase = config.rulesSource === 'supabase' && supabase;
  const rules = new CachedRuleSource(fromSupabase ? new SupabaseRuleSource(supabase) : new FileRuleSource(config.rulesDir), config.rulesCacheMs);
  const zones = fromSupabase ? new SupabaseZoneResolver(supabase) : new FileZoneResolver(path.join(config.rulesDir, 'zones'));
  const programs = new ProgramCatalog();
  const designs = new DesignService({
    rules, zones, programs, engine: new DesignEngine(), runs: new InMemoryDesignRunRepository(config.maxStoredRuns),
  });
  return { config, supabase, rules, zones, programs, designs };
}
