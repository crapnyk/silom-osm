import { RatioMinRule } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { DescribeContext, PlotFacts, Resolved, RuleKindHandler, SchemeFacts } from '../handler';

type R = Resolved<RatioMinRule>;

/** A minimum open area as a share of plot area or of floor area (OSR, open land). */
export class RatioMinHandler implements RuleKindHandler<R> {
  readonly kind = 'ratio-min';
  readonly schema = RatioMinRule;
  readonly requirement = 'needs value and of: "plotArea" | "floorArea"';

  private onlyHighrise(rule: R) {
    return rule.appliesTo?.class === 'highrise';
  }

  private needM2(rule: R, plot: PlotFacts, floorAreaM2: number, highrise: boolean) {
    if (this.onlyHighrise(rule) && !highrise) return 0;
    return rule.value * (rule.of === 'floorArea' ? floorAreaM2 : plot.areaM2);
  }

  compile(rule: R, plot: PlotFacts, out: ConstraintSet) {
    out.addOpenSpace({ ruleId: rule.id, needM2: (gfa, highrise) => this.needM2(rule, plot, gfa, highrise) });
  }

  check(rule: R, s: SchemeFacts, plot: PlotFacts) {
    if (this.onlyHighrise(rule) && !s.highrise) return null;
    const need = this.needM2(rule, plot, s.gfaM2, s.highrise);
    return { check: `Open space: ${rule.label}`, actual: `${fmt(s.openSpaceM2)} m²`, limit: `${fmt(need)} m²`, pass: s.openSpaceM2 >= need - 1e-6 };
  }

  describe(rule: R, plot: PlotFacts, ctx: DescribeContext) {
    if (rule.of === 'floorArea') {
      return {
        limit: `${rule.value * 100}% of floor area`,
        forThisPlot: ctx.selectedGfaCapM2 !== null ? `${fmt(rule.value * ctx.selectedGfaCapM2)} m² open at max floor area` : '-',
      };
    }
    return { limit: `${rule.value * 100}% of plot`, forThisPlot: `${fmt(rule.value * plot.areaM2)} m²${this.onlyHighrise(rule) ? ' (high-rise)' : ''}` };
  }
}
