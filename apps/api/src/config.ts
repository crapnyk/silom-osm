// All environment reading happens here, once, at start-up.
import path from 'node:path';

export interface ApiConfig {
  port: number;
  allowedOrigin: string;
  supabase: { url: string; anonKey: string } | null;
  rulesSource: 'supabase' | 'file'; // where rule packs and zones are read from
  rulesDir: string; // for the file source: the repo's rules/ folder
  rulesCacheMs: number;
  maxStoredRuns: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const url = env.SUPABASE_URL?.replace(/\/+$/, '');
  const anonKey = env.SUPABASE_ANON_KEY;
  const supabase = url && anonKey ? { url, anonKey } : null;
  const rulesSource = (env.RULES_SOURCE ?? (supabase ? 'supabase' : 'file')) as ApiConfig['rulesSource'];
  if (rulesSource !== 'supabase' && rulesSource !== 'file') throw new Error('RULES_SOURCE must be "supabase" or "file".');
  if (rulesSource === 'supabase' && !supabase) throw new Error('RULES_SOURCE=supabase needs SUPABASE_URL and SUPABASE_ANON_KEY.');
  return {
    port: Number(env.PORT ?? 8787),
    allowedOrigin: env.WEB_ORIGIN ?? 'http://localhost:5173',
    supabase,
    rulesSource,
    // npm workspace scripts run in apps/api
    rulesDir: path.resolve(env.RULES_DIR ?? path.join(process.cwd(), '..', '..', 'rules')),
    rulesCacheMs: Number(env.RULES_CACHE_MS ?? 5 * 60_000),
    maxStoredRuns: Number(env.MAX_STORED_RUNS ?? 200),
  };
}
