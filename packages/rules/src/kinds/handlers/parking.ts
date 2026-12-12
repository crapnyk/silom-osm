import { ParkingRule, type ParkingBasis, type Program } from '@massing/contracts';
import { unitCount } from '../../assumptions';
import { fmt } from '../../format';
import type { DescribeContext, PlotFacts, Resolved, RuleKindHandler, SchemeFacts } from '../handler';

type R = Resolved<ParkingRule>;

/** Car spaces a building must provide. The law fixes the number; where they go is a design choice, so the
 * row that tests them against the accepted basement levels is advisory: spaces that do not fit go on
 * above-ground parking decks. */
export class ParkingHandler implements RuleKindHandler<R> {
  readonly kind = 'parking';
  readonly topic = 'parking' as const;
  readonly schema = ParkingRule;
  readonly requirement = 'needs bases of { per: "floorArea" | "unit", every, minUnitM2? }';

  /** Spaces one basis asks for; 0 when it cannot apply (no units, or units below its size). */
  private spacesFor(b: ParkingBasis, gfaM2: number, program: Program): number {
    if (b.per === 'floorArea') return Math.ceil(gfaM2 / b.every);
    const units = unitCount(gfaM2, program);
    if (units === null || (b.minUnitM2 !== undefined && (program.unitM2 ?? 0) < b.minUnitM2)) return 0;
    return Math.ceil(units / b.every);
  }

  spaces(rule: R, gfaM2: number, program: Program): number {
    return Math.max(0, ...rule.bases.map((b) => this.spacesFor(b, gfaM2, program)));
  }

  /** Basement levels the spaces need on this plot. */
  levels(spaces: number, plot: PlotFacts, program: Program): number {
    const perLevel = plot.areaM2 * program.basementCoverage;
    return spaces === 0 ? 0 : perLevel > 0 ? Math.ceil((spaces * program.parkingM2PerSpace) / perLevel) : Infinity;
  }

  private basisText(b: ParkingBasis): string {
    if (b.per === 'floorArea') return `1 space per ${fmt(b.every)} m² of floor area`;
    const unit = b.every === 1 ? '1 space per unit' : `1 space per ${fmt(b.every)} units`;
    return b.minUnitM2 ? `${unit} of ${fmt(b.minUnitM2)} m² or more` : unit;
  }

  compile() {
    // Parking does not shape the envelope; it is checked against basement capacity.
  }

  check(rule: R, s: SchemeFacts, plot: PlotFacts) {
    const spaces = this.spaces(rule, s.gfaM2, s.program);
    const levels = this.levels(spaces, plot, s.program);
    const area = spaces * s.program.parkingM2PerSpace;
    const max = s.program.maxBasementLevels;
    const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const actual = !Number.isFinite(levels) ? 'does not fit'
      : levels <= max ? `fits in ${plural(levels, 'basement level')}`
        : `${plural(max, 'basement level')} + ${plural(levels - max, 'parking deck')} above ground`;
    return {
      check: `Parking: ${fmt(spaces)} spaces (${fmt(area)} m²)`,
      actual, limit: plural(max, 'basement level'), pass: levels <= max, advisory: true,
    };
  }

  describe(rule: R, plot: PlotFacts, ctx: DescribeContext) {
    const limit = rule.bases.map((b) => this.basisText(b)).join(', or ');
    const cap = ctx.selectedGfaCapM2;
    const spaces = cap !== null ? this.spaces(rule, cap, ctx.program) : null;
    const levels = spaces !== null ? this.levels(spaces, plot, ctx.program) : null;
    return {
      limit: rule.bases.length > 1 ? `${limit}, whichever is more` : limit,
      forThisPlot: spaces !== null ? `${fmt(spaces)} spaces at max floor area${levels !== null && Number.isFinite(levels) ? ` (${levels} basement levels)` : ''}` : '-',
      meaning: `The building must provide ${limit}${rule.bases.length > 1 ? ', whichever gives more spaces' : ''}. `
        + `At an assumed ${fmt(ctx.program.parkingM2PerSpace)} m² per car (bay plus aisles and ramps) and basements covering ${fmt(ctx.program.basementCoverage * 100)}% of the plot, `
        + `each option is checked against ${ctx.program.maxBasementLevels} basement levels; spaces that do not fit need above-ground parking decks, flagged for review. More floor area means more cars, so parking can limit how big a building is worth building.`,
    };
  }
}
