import { AccessRule } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { PlotFacts, Resolved, RuleKindHandler, SchemeFacts } from '../handler';

type R = Resolved<AccessRule>;

/** High-rise access: frontage and road width needed, in tiers by floor area. */
export class AccessHandler implements RuleKindHandler<R> {
  readonly kind = 'access';
  readonly topic = 'access' as const;
  readonly schema = AccessRule;
  readonly requirement = 'needs tiers of { floorAreaMax, minFrontage, minRoad }';

  compile(rule: R, plot: PlotFacts, out: ConstraintSet) {
    const first = rule.tiers[0];
    const widest = plot.widestRoadM;
    const frontage = plot.frontageOnWidestM;
    out.addGate({
      ruleId: rule.id,
      scope: 'high',
      reasons: (ctx) => {
        const reasons: string[] = [];
        if (widest < first.minRoad && !ctx.heightCappedBelowHighrise) reasons.push(`high-rise needs a road of at least ${first.minRoad} m`);
        if (frontage < first.minFrontage) reasons.push(`frontage on the widest road is ${fmt(frontage, 1)} m; high-rise needs ${first.minFrontage} m`);
        if (plot.roads.length && !plot.connectsToMainRoad) reasons.push('road connection to a main road is not confirmed');
        return reasons;
      },
    });
    // the largest floor area this road width allows (null tier = no limit)
    const allowed = rule.tiers.filter((t) => widest >= t.minRoad).map((t) => t.floorAreaMax ?? Infinity);
    const cap = allowed.length ? Math.max(...allowed) : 0;
    if (Number.isFinite(cap)) {
      out.addFloorAreaLimit({ ruleId: rule.id, label: `${rule.label}: up to ${fmt(cap)} m² on a ${fmt(widest, 1)} m road`, valueM2: cap, scope: 'high' });
    }
  }

  check(rule: R, s: SchemeFacts, plot: PlotFacts) {
    if (!s.highrise) return null;
    const tier = rule.tiers.find((t) => t.floorAreaMax === null || s.gfaM2 <= t.floorAreaMax) ?? rule.tiers[rule.tiers.length - 1];
    const { frontageOnWidestM: f, widestRoadM: w, connectsToMainRoad: c } = plot;
    return {
      check: 'High-rise: frontage, road width, connection',
      actual: `${fmt(f, 1)} m on a ${fmt(w, 1)} m road${c ? '' : ', connection unconfirmed'}`,
      limit: `≥ ${tier.minFrontage} m on ≥ ${tier.minRoad} m`,
      pass: f >= tier.minFrontage && w >= tier.minRoad && c,
    };
  }

  describe(rule: R, plot: PlotFacts) {
    return {
      limit: rule.tiers.map((t) => `frontage ≥ ${t.minFrontage} m on road ≥ ${t.minRoad} m ${t.floorAreaMax === null ? 'above that' : `up to ${fmt(t.floorAreaMax)} m²`}`).join('; '),
      forThisPlot: `${fmt(plot.frontageOnWidestM, 1)} m on ${fmt(plot.widestRoadM, 1)} m`,
      meaning: `A high-rise needs proper road access: ${rule.tiers.map((t) => `${t.floorAreaMax === null ? 'above that' : `up to ${fmt(t.floorAreaMax)} m² of floor area`}, at least ${t.minFrontage} m of the plot must face a road at least ${t.minRoad} m wide`).join('; ')}. The road must also connect to a main road. This plot has ${fmt(plot.frontageOnWidestM, 1)} m on a ${fmt(plot.widestRoadM, 1)} m road.`,
    };
  }
}
