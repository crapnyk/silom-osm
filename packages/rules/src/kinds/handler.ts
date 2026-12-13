// The plugin interface for a rule kind. Adding a kind = one class implementing this,
// plus one line in the registry. The engine never switches on kind.
import type { Program, ResolvedRule, RuleTopic } from '@massing/contracts';
import type { ZodType } from 'zod';
import type { ConstraintSet } from '../constraints';

export type Resolved<R> = R & { pack: string };

/** One plot edge as rules see it. */
export interface EdgeFacts { type: 'road' | 'side'; width: number }

/** What a rule may know about the plot. */
export interface PlotFacts {
  areaM2: number;
  buildingType: string;
  zone: string;
  widestRoadM: number;
  frontageOnWidestM: number;
  connectsToMainRoad: boolean;
  roads: { name?: string; widthM: number }[]; // road frontages
}

/** What a rule may know about one design when checking it. */
export interface SchemeFacts {
  heightM: number;
  gfaM2: number;
  openSpaceM2: number;
  highrise: boolean; // the design reaches the high-rise height
  lowRegime: boolean; // the design was made under the low-rise regime
  units: number | null; // whole units, from the program; null when the type has none
  site: { gardenM2: number; minClearanceM: number }; // measured on the option's site plan
  program: Program; // the design assumptions the scheme used
}

/** What a rule may know about an option's floor plans. */
export interface PlanFacts {
  floors: number; // storeys above ground
  highrise: boolean;
  stairs: number; // fire-escape stairs on the typical floor
  maxTravelM: number; // farthest straight-line distance from any point of a floor to its nearest stair
}

/** advisory: the row tests a design assumption, not the law; it is shown but does not fail the design. */
export interface CheckResult { check: string; actual: string; limit: string; pass: boolean; advisory?: boolean }
export interface RuleDescription { limit: string; forThisPlot: string; meaning: string }
export interface DescribeContext { selectedGfaCapM2: number | null; program: Program }

export interface RuleKindHandler<R extends ResolvedRule = ResolvedRule> {
  readonly kind: string;
  /** What part of a design the kind shapes. */
  readonly topic: RuleTopic;
  /** Validates the kind's own fields. */
  readonly schema: ZodType;
  /** Plain words for what a valid rule of this kind needs, shown when one is malformed. */
  readonly requirement: string;
  /** Law to constraints for this plot, under the design's program assumptions. */
  compile(rule: R, plot: PlotFacts, out: ConstraintSet, program: Program): void;
  /** One checklist row for a design, or null when the rule does not apply to it. */
  check(rule: R, scheme: SchemeFacts, plot: PlotFacts): CheckResult | null;
  /** One checklist row for an option's floor plans, for kinds that test them; null when the rule does not apply. */
  checkPlan?(rule: R, plan: PlanFacts, plot: PlotFacts): CheckResult | null;
  /** The rule's limit, what it means for this plot, and what it means for a design, in plain words generated from its values. */
  describe(rule: R, plot: PlotFacts, ctx: DescribeContext): RuleDescription;
}
