import { SkyplaneRule } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { PlotFacts, Resolved, RuleKindHandler } from '../handler';

type R = Resolved<SkyplaneRule>;

/** Height at any point is at most ratio × its distance to the far side of the road. */
export class SkyplaneHandler implements RuleKindHandler<R> {
  readonly kind = 'skyplane';
  readonly topic = 'height' as const;
  readonly schema = SkyplaneRule;
  readonly requirement = 'needs ratio > 0';

  compile(rule: R, _plot: PlotFacts, out: ConstraintSet) {
    out.addEnvelopeLimit({
      ruleId: rule.id,
      steps: [],
      shapesTop: true, // the slope, not a cap, ends the high-rise envelope
      distance: (e, z) => (e.type === 'road' ? z / rule.ratio - e.width : 0),
    });
  }

  check() {
    return null; // checked geometrically on every floor by the engine
  }

  describe(rule: R, plot: PlotFacts) {
    return {
      limit: `height ≤ ${rule.ratio} × distance`,
      forThisPlot: plot.roads.length ? `${fmt(rule.ratio * plot.widestRoadM, 0)} m at the road edge, rising inward` : '-',
      meaning: `Measured from the far side of the road, the building's height may be at most ${rule.ratio} times its distance from there. The higher a floor, the further back from the road it must sit, which is why tall designs step back.${plot.roads.length ? ` On this plot's ${fmt(plot.widestRoadM, 1)} m road that allows ${fmt(rule.ratio * plot.widestRoadM, 0)} m at the plot edge.` : ''}`,
    };
  }
}
