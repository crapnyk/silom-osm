import { FireLaneRule } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { PlotFacts, Resolved, RuleKindHandler, SchemeFacts } from '../handler';

type R = Resolved<FireLaneRule>;

/** A clear fire-engine lane around a high-rise. Reserves ground on every side, from the ground floor up. */
export class FireLaneHandler implements RuleKindHandler<R> {
  readonly kind = 'fire-lane';
  readonly topic = 'setbacks' as const;
  readonly schema = FireLaneRule;
  readonly requirement = 'needs width (m)';

  compile(rule: R, _plot: PlotFacts, out: ConstraintSet) {
    out.addGroundReserve({ ruleId: rule.id, label: rule.label, widthM: rule.width, scope: 'high' });
  }

  check(rule: R, s: SchemeFacts) {
    if (!s.highrise) return null;
    return {
      check: `Fire lane ${fmt(rule.width)} m clear around the building`,
      actual: `${fmt(s.site.minClearanceM, 1)} m at the tightest side`,
      limit: `≥ ${fmt(rule.width)} m`,
      pass: s.site.minClearanceM >= rule.width - 0.02,
    };
  }

  describe(rule: R) {
    return {
      limit: `${fmt(rule.width)} m clear on every side`,
      forThisPlot: 'high-rise only; podium included',
      meaning: `A high-rise needs a clear lane at least ${fmt(rule.width)} m wide around the building so fire engines can reach every side. `
        + 'No part of the building, podium included, may stand in it, so it cuts into the ground floor and into the garden. It is drawn on each option\'s site plan.',
    };
  }
}
