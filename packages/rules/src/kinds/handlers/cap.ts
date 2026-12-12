import { CapRule, type CapCondition } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { capitalize, fmt } from '../../format';
import type { PlotFacts, Resolved, RuleKindHandler, SchemeFacts } from '../handler';

type R = Resolved<CapRule>;

/** Plain words for a cap's condition, e.g. "road under 10 m". */
export function describeCondition(w: CapCondition): string {
  const parts: string[] = [];
  if (w.roadWidthGte !== undefined) parts.push(`road ${w.roadWidthGte} m or wider`);
  if (w.roadWidthLt !== undefined) parts.push(`road under ${w.roadWidthLt} m`);
  return parts.join(' and ');
}

/** A height and/or floor-area cap that applies when the plot's road meets a condition. */
export class CapHandler implements RuleKindHandler<R> {
  readonly kind = 'cap';
  readonly topic = 'height' as const;
  readonly schema = CapRule;
  readonly requirement = 'needs when (roadWidthLt and/or roadWidthGte) and maxHeight or maxFloorArea';

  applies(rule: R, plot: PlotFacts): boolean {
    const w = rule.when;
    const widest = plot.widestRoadM;
    return (w.roadWidthLt === undefined || widest < w.roadWidthLt) && (w.roadWidthGte === undefined || widest >= w.roadWidthGte);
  }

  compile(rule: R, plot: PlotFacts, out: ConstraintSet) {
    if (!this.applies(rule, plot)) return;
    const { maxHeight, maxFloorArea } = rule;
    if (maxHeight !== undefined) {
      out.addHeightCap({ ruleId: rule.id, heightM: maxHeight });
      out.addGate({
        ruleId: rule.id,
        scope: 'high',
        reasons: (ctx) => (maxHeight <= ctx.highriseHeightM
          ? [`the road is ${fmt(plot.widestRoadM, 1)} m; ${describeCondition(rule.when)} keeps height under ${maxHeight} m`]
          : []),
      });
    }
    // caps are "under": the largest allowed whole square metre
    if (maxFloorArea !== undefined) out.addFloorAreaLimit({ ruleId: rule.id, label: rule.label, valueM2: maxFloorArea - 1, scope: 'all' });
  }

  check(rule: R, s: SchemeFacts, plot: PlotFacts) {
    if (!this.applies(rule, plot)) return null;
    const { maxHeight: h, maxFloorArea: a } = rule;
    const join = (xs: (string | false)[]) => xs.filter(Boolean).join(', ');
    return {
      check: `${capitalize(describeCondition(rule.when))}: ${[h !== undefined && 'height', a !== undefined && 'floor area'].filter(Boolean).join(' and ')}`,
      actual: join([h !== undefined && `${fmt(s.heightM, 1)} m`, a !== undefined && `${fmt(s.gfaM2)} m²`]),
      limit: join([h !== undefined && `< ${h} m`, a !== undefined && `< ${fmt(a)} m²`]),
      pass: (h === undefined || s.heightM < h) && (a === undefined || s.gfaM2 < a),
    };
  }

  describe(rule: R, plot: PlotFacts) {
    const lim = [rule.maxHeight !== undefined && `${rule.maxHeight} m`, rule.maxFloorArea !== undefined && `${fmt(rule.maxFloorArea)} m²`].filter(Boolean).join(' and ');
    const applies = this.applies(rule, plot);
    return {
      limit: `under ${lim}`, forThisPlot: applies ? `applies: ${describeCondition(rule.when)}` : 'does not apply',
      meaning: `On a ${describeCondition(rule.when)}, a building must stay under ${lim}. ${applies ? `This plot's widest road is ${fmt(plot.widestRoadM, 1)} m, so it applies here.` : 'It does not apply to this plot.'}`,
    };
  }
}
