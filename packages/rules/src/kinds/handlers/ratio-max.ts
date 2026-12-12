import { RatioMaxRule } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { PlotFacts, Resolved, RuleKindHandler, SchemeFacts } from '../handler';

type R = Resolved<RatioMaxRule>;

/** A maximum floor area as a multiple of plot area (FAR). */
export class RatioMaxHandler implements RuleKindHandler<R> {
  readonly kind = 'ratio-max';
  readonly topic = 'floor-area' as const;
  readonly schema = RatioMaxRule;
  readonly requirement = 'needs value and of: "plotArea"';

  private limitM2(rule: R, plot: PlotFacts) {
    return rule.value * plot.areaM2;
  }

  compile(rule: R, plot: PlotFacts, out: ConstraintSet) {
    out.addFloorAreaLimit({ ruleId: rule.id, label: rule.label, valueM2: this.limitM2(rule, plot), scope: 'all' });
  }

  check(rule: R, s: SchemeFacts, plot: PlotFacts) {
    const max = this.limitM2(rule, plot);
    return { check: `Total floor area within ${rule.label}`, actual: `${fmt(s.gfaM2)} m²`, limit: `${fmt(max)} m²`, pass: s.gfaM2 <= max + 1e-6 };
  }

  describe(rule: R, plot: PlotFacts) {
    const max = this.limitM2(rule, plot);
    return {
      limit: `${rule.value} × plot area`, forThisPlot: `${fmt(max)} m² max floor area`,
      meaning: `All floors added together may total at most ${rule.value} times the plot area: ${fmt(max)} m² on this ${fmt(plot.areaM2)} m² plot. Going taller does not add floor area; it spreads the same area over more floors and frees ground.`,
    };
  }
}
