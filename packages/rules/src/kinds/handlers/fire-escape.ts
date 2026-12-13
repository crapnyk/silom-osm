import { FireEscapeRule } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { PlanFacts, Resolved, RuleKindHandler } from '../handler';

type R = Resolved<FireEscapeRule>;

/** Fire-escape stairs: how many each floor needs and how far anyone may be from one. It does not shape the
 * envelope; it sizes the cores on an option's floor plans and is checked there. */
export class FireEscapeHandler implements RuleKindHandler<R> {
  readonly kind = 'fire-escape';
  readonly topic = 'fire-safety' as const;
  readonly schema = FireEscapeRule;
  readonly requirement = 'needs minStairs and maxTravelM (m)';

  private applies(rule: R, floors: number, highrise: boolean): boolean {
    if (rule.appliesTo?.class === 'highrise' && !highrise) return false;
    return rule.fromFloors === undefined || floors >= rule.fromFloors;
  }

  private scope(rule: R): string {
    const from = rule.fromFloors !== undefined ? `buildings of ${rule.fromFloors} floors or more` : 'every building';
    return rule.appliesTo?.class === 'highrise' ? 'high-rise buildings' : from;
  }

  compile(rule: R, _plot: unknown, out: ConstraintSet) {
    out.addFireEscape({ ruleId: rule.id, minStairs: rule.minStairs, maxTravelM: rule.maxTravelM, applies: (floors, highrise) => this.applies(rule, floors, highrise) });
  }

  check() {
    return null; // tested on the floor plans (checkPlan), which an option's figures alone cannot show
  }

  checkPlan(rule: R, plan: PlanFacts) {
    if (!this.applies(rule, plan.floors, plan.highrise)) return null;
    const stairs = `${plan.stairs} stair${plan.stairs === 1 ? '' : 's'}`;
    return {
      check: `Fire escape: ${rule.minStairs}+ stair${rule.minStairs === 1 ? '' : 's'}, none farther than ${fmt(rule.maxTravelM)} m`,
      actual: `${stairs}, farthest point ${fmt(plan.maxTravelM, 1)} m`,
      limit: `≥ ${rule.minStairs} · ≤ ${fmt(rule.maxTravelM)} m`,
      pass: plan.stairs >= rule.minStairs && plan.maxTravelM <= rule.maxTravelM + 0.05,
    };
  }

  describe(rule: R) {
    const n = `${rule.minStairs} fire-escape stair${rule.minStairs === 1 ? '' : 's'}`;
    return {
      limit: `${n}, ≤ ${fmt(rule.maxTravelM)} m to the nearest`,
      forThisPlot: this.scope(rule),
      meaning: `${this.scope(rule)[0].toUpperCase()}${this.scope(rule).slice(1)} need at least ${n} on every floor, and no point of a floor may be more than ${fmt(rule.maxTravelM)} m from one. `
        + 'Stairs take floor area from every storey, so the floor plans size each core for them and add a stair where a floor runs too long. Distance is measured in a straight line, a little shorter than the walk along corridors.',
    };
  }
}
