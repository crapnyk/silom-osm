import { RulePack } from '@massing/contracts';
import type { PackSelection, RuleSource } from '@massing/rules';
import { UpstreamError } from '../http/errors.js';
import type { SupabaseClient } from '../supabase/supabase-client.js';

/** Published packs from the `rules` schema: the selected versions, else the ones in force. */
export class SupabaseRuleSource implements RuleSource {
  constructor(private readonly client: SupabaseClient) {}

  async load(selection: PackSelection = {}): Promise<RulePack[]> {
    const raw = await this.client.rpcJson<unknown[]>('get_packs', { selection });
    const parsed = RulePack.array().safeParse(raw);
    if (!parsed.success) throw new UpstreamError('Supabase returned a rule pack that does not match the contract.');
    return parsed.data;
  }
}
