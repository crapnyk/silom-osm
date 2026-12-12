import { GreenAreaRule, type Program } from '@massing/contracts';
import { residentCount, unitCount } from '../../assumptions';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { DescribeContext, PlotFacts, Resolved, RuleKindHandler, SchemeFacts } from '../handler';

type R = Resolved<GreenAreaRule>;

/** Green area per resident, part of it planted on the ground. The engine sizes each option so its site plan holds it. */
export class GreenAreaHandler implements RuleKindHandler<R> {
  readonly kind = 'green-area';
  readonly topic = 'open-space' as const;
  readonly schema = GreenAreaRule;
  readonly requirement = 'needs perResidentM2 and groundShare (0-1), optional minUnits';

  private applies(rule: R, gfaM2: number, program: Program): boolean {
    const units = unitCount(gfaM2, program);
    return units !== null && program.personsPerUnit !== null && units >= (rule.minUnits ?? 0);
  }

  /** Green area in all, and the part that must be on the ground, for a floor area. */
  need(rule: R, gfaM2: number, program: Program): { totalM2: number; groundM2: number } {
    if (!this.applies(rule, gfaM2, program)) return { totalM2: 0, groundM2: 0 };
    const totalM2 = (residentCount(gfaM2, program) ?? 0) * rule.perResidentM2;
    return { totalM2, groundM2: totalM2 * rule.groundShare };
  }

  compile(rule: R, _plot: PlotFacts, out: ConstraintSet, program: Program) {
    out.addGardenNeed({ ruleId: rule.id, needM2: (gfa) => this.need(rule, gfa, program).groundM2 });
  }

  check(rule: R, s: SchemeFacts) {
    if (!this.applies(rule, s.gfaM2, s.program)) return null;
    const { totalM2, groundM2 } = this.need(rule, s.gfaM2, s.program);
    const garden = s.site.gardenM2;
    return {
      check: `Green area: ${fmt(totalM2)} m² for ${fmt(residentCount(s.gfaM2, s.program) ?? 0)} residents`,
      actual: `${fmt(garden)} m² garden on the site plan`,
      limit: `≥ ${fmt(groundM2)} m² on the ground`,
      pass: garden >= groundM2 - 1e-6,
    };
  }

  describe(rule: R, _plot: PlotFacts, ctx: DescribeContext) {
    const ground = fmt(rule.groundShare * 100);
    const from = rule.minUnits ? ` It applies to buildings with ${fmt(rule.minUnits)} units or more.` : '';
    const cap = ctx.selectedGfaCapM2;
    const need = cap !== null ? this.need(rule, cap, ctx.program) : null;
    return {
      limit: `${fmt(rule.perResidentM2, 1)} m² per resident, ${ground}% on the ground`,
      forThisPlot: need ? (need.totalM2 ? `${fmt(need.totalM2)} m², ${fmt(need.groundM2)} m² on the ground, at max floor area` : 'does not apply at max floor area') : '-',
      meaning: `Each resident needs ${fmt(rule.perResidentM2, 1)} m² of green area, and ${ground}% of it must be planted on the ground; the rest may be on roofs or podium decks.${from} `
        + `Residents are counted at an assumed ${ctx.program.personsPerUnit ?? '-'} per unit. Each option is checked against the garden on its site plan: the ground left after the building, fire lane, driveway and strips narrower than ${fmt(ctx.program.minGardenWidthM)} m.  Options are sized so this garden fits, so a bigger building keeps more ground open.`,
    };
  }
}
