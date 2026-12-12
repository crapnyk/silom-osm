import { ThresholdRule } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { Resolved, RuleKindHandler, SchemeFacts } from '../handler';

type R = Resolved<ThresholdRule>;

/** A value that defines a building class: the high-rise height or the extra-large floor area. */
export class ThresholdHandler implements RuleKindHandler<R> {
  readonly kind = 'threshold';
  readonly topic = 'building-class' as const;
  readonly schema = ThresholdRule;
  readonly requirement = 'needs value and defines: "highrise" | "extra-large"';

  compile(rule: R, _plot: unknown, out: ConstraintSet) {
    out.addClassBoundary({ ruleId: rule.id, defines: rule.defines, value: rule.value });
    // a low-rise building must stay strictly under the extra-large floor area
    if (rule.defines === 'extra-large') {
      out.addFloorAreaLimit({ ruleId: rule.id, label: `Low-rise: under ${fmt(rule.value)} m²`, valueM2: rule.value - 1, scope: 'low' });
    }
  }

  check(rule: R, s: SchemeFacts) {
    if (!s.lowRegime) return null;
    if (rule.defines === 'highrise') {
      return { check: `Height under ${rule.value} m (low-rise)`, actual: `${fmt(s.heightM, 1)} m`, limit: `< ${rule.value} m`, pass: s.heightM < rule.value };
    }
    return { check: `Floor area under ${fmt(rule.value)} m² (low-rise)`, actual: `${fmt(s.gfaM2)} m²`, limit: `< ${fmt(rule.value)} m²`, pass: s.gfaM2 < rule.value };
  }

  describe(rule: R) {
    return rule.defines === 'highrise'
      ? {
        limit: `${rule.value} m`, forThisPlot: 'splits low-rise and high-rise',
        meaning: `A building ${rule.value} m or taller is a high-rise. High-rises must meet stricter rules: a wider access road, a clear fire-access zone around the building and more open land. Staying under ${rule.value} m avoids them but limits the floors.`,
      }
      : {
        limit: `${fmt(rule.value)} m²`, forThisPlot: 'low-rise must stay under it',
        meaning: `A building with ${fmt(rule.value)} m² or more of floor area is extra-large, with stricter access and fire rules. A low-rise design stays under it.`,
      };
  }
}
