import { UsesAllowedRule } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import type { PlotFacts, Resolved, RuleKindHandler } from '../handler';

type R = Resolved<UsesAllowedRule>;

/** Which building uses a zone permits. */
export class UsesAllowedHandler implements RuleKindHandler<R> {
  readonly kind = 'uses-allowed';
  readonly topic = 'use' as const;
  readonly schema = UsesAllowedRule;
  readonly requirement = 'needs uses: string[]';

  private allows(rule: R, plot: PlotFacts) {
    return rule.uses.includes(plot.buildingType);
  }

  compile(rule: R, plot: PlotFacts, out: ConstraintSet) {
    const allowed = this.allows(rule, plot);
    out.addGate({ ruleId: rule.id, scope: 'all', reasons: () => (allowed ? [] : [`${plot.buildingType} is not permitted in zone ${plot.zone}`]) });
  }

  check(rule: R, _scheme: unknown, plot: PlotFacts) {
    return { check: 'Use permitted in zone', actual: plot.buildingType, limit: rule.uses.join(', '), pass: this.allows(rule, plot) };
  }

  describe(rule: R, plot: PlotFacts) {
    const allowed = this.allows(rule, plot);
    return {
      limit: rule.uses.join(', '), forThisPlot: allowed ? 'permitted' : 'not permitted',
      meaning: `Only these uses may be built in zone ${plot.zone}: ${rule.uses.join(', ')}. A ${plot.buildingType} is ${allowed ? '' : 'not '}allowed here.`,
    };
  }
}
