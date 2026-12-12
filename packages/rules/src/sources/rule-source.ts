import type { RulePack } from '@massing/contracts';
import type { PackSelection } from '../resolve';

/** Where published rule packs come from. Implementations: Supabase (API), files (tests, offline). */
export interface RuleSource {
  /** Packs to resolve from: at least the selected versions and the ones in force. */
  load(selection?: PackSelection): Promise<RulePack[]>;
}
