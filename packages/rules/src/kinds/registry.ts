// Maps each rule kind to its handler. Partitioning sorts rules into ones the engine can
// apply (paired with their handler) and ones it must report: unknown kind or bad fields.
import type { IgnoredRule, ResolvedRule } from '@massing/contracts';
import type { RuleKindHandler } from './handler';
import { AccessHandler } from './handlers/access';
import { CapHandler } from './handlers/cap';
import { FireEscapeHandler } from './handlers/fire-escape';
import { FireLaneHandler } from './handlers/fire-lane';
import { GreenAreaHandler } from './handlers/green-area';
import { ParkingHandler } from './handlers/parking';
import { RatioMaxHandler } from './handlers/ratio-max';
import { RatioMinHandler } from './handlers/ratio-min';
import { SetbackHandler } from './handlers/setback';
import { SkyplaneHandler } from './handlers/skyplane';
import { ThresholdHandler } from './handlers/threshold';
import { UsesAllowedHandler } from './handlers/uses-allowed';

/** A rule that passed its kind's schema, with the handler that applies it. */
export interface ValidRule { rule: ResolvedRule; handler: RuleKindHandler }

export class RuleKindRegistry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly handlers = new Map<string, RuleKindHandler<any>>();

  /** Kinds apply, and list in the rules table, in registration order. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  register(handler: RuleKindHandler<any>): this {
    if (this.handlers.has(handler.kind)) throw new Error(`Rule kind "${handler.kind}" is already registered.`);
    this.handlers.set(handler.kind, handler);
    return this;
  }

  kinds(): string[] {
    return [...this.handlers.keys()];
  }

  partition(rules: Iterable<ResolvedRule>): { valid: ValidRule[]; ignored: IgnoredRule[] } {
    const valid: ValidRule[] = [];
    const ignored: IgnoredRule[] = [];
    for (const rule of rules) {
      const handler = this.handlers.get(rule.kind);
      const reason = !handler
        ? `the engine does not support kind "${rule.kind}"`
        : handler.schema.safeParse(rule).success ? null : handler.requirement;
      if (reason || !handler) ignored.push({ id: rule.id, kind: String(rule.kind), pack: rule.pack, reason: reason ?? '' });
      else valid.push({ rule, handler });
    }
    const rank = new Map(this.kinds().map((k, i) => [k, i]));
    valid.sort((a, b) => rank.get(a.rule.kind)! - rank.get(b.rule.kind)!);
    return { valid, ignored };
  }
}

/** Every kind this engine version supports. */
export function createDefaultRegistry(): RuleKindRegistry {
  return new RuleKindRegistry()
    .register(new UsesAllowedHandler())
    .register(new RatioMaxHandler())
    .register(new RatioMinHandler())
    .register(new GreenAreaHandler())
    .register(new ThresholdHandler())
    .register(new CapHandler())
    .register(new SetbackHandler())
    .register(new SkyplaneHandler())
    .register(new FireLaneHandler())
    .register(new AccessHandler())
    .register(new ParkingHandler())
    .register(new FireEscapeHandler());
}
