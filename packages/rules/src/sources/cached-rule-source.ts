import type { RulePack } from '@massing/contracts';
import type { PackSelection } from '../resolve';
import type { RuleSource } from './rule-source';

/**
 * Decorator: keeps another source's answer for a while. Published pack versions are
 * immutable, so only the choice of in-force versions can change, and rarely.
 */
export class CachedRuleSource implements RuleSource {
  private readonly cache = new Map<string, { at: number; packs: Promise<RulePack[]> }>();

  constructor(
    private readonly inner: RuleSource,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  load(selection: PackSelection = {}): Promise<RulePack[]> {
    const key = JSON.stringify(Object.entries(selection).sort(([a], [b]) => a.localeCompare(b)));
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < this.ttlMs) return hit.packs;
    const packs = this.inner.load(selection);
    this.cache.set(key, { at: this.now(), packs });
    packs.catch(() => this.cache.delete(key)); // never cache a failure
    return packs;
  }
}
