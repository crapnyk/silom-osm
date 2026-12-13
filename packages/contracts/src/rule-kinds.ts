// One schema per rule kind. The rules package pairs each schema with a handler that
// knows how the kind acts on a plot; CI can validate packs with these schemas alone.
import { z } from 'zod';
import { RuleBase } from './rule';

const num = z.number();
const optNum = num.optional();
const exactlyOne = (values: unknown[]) => values.filter((v) => typeof v === 'number').length === 1;

/** [from, to]: from is exclusive above 0 (a band from 0 includes the ground); to null = no upper limit. */
export const HeightBand = z.tuple([num, num.nullable()]);
export type HeightBand = z.infer<typeof HeightBand>;

export const RoadTier = z
  .object({ roadMax: num.nullable(), fromCentreline: optNum, ratioOfWidth: optNum, distance: optNum })
  .refine((t) => exactlyOne([t.fromCentreline, t.ratioOfWidth, t.distance]), 'a tier needs one of fromCentreline | ratioOfWidth | distance');
export type RoadTier = z.infer<typeof RoadTier>;

export const AccessTier = z.object({ floorAreaMax: num.nullable(), minFrontage: num, minRoad: num });
export type AccessTier = z.infer<typeof AccessTier>;

export const CapCondition = z
  .strictObject({ roadWidthLt: optNum, roadWidthGte: optNum })
  .refine((w) => w.roadWidthLt !== undefined || w.roadWidthGte !== undefined, 'a condition needs roadWidthLt or roadWidthGte');
export type CapCondition = z.infer<typeof CapCondition>;

export const UsesAllowedRule = RuleBase.extend({ kind: z.literal('uses-allowed'), uses: z.array(z.string()) });
export const RatioMaxRule = RuleBase.extend({ kind: z.literal('ratio-max'), value: num, of: z.literal('plotArea') });
export const RatioMinRule = RuleBase.extend({ kind: z.literal('ratio-min'), value: num, of: z.enum(['plotArea', 'floorArea']) });
export const ThresholdRule = RuleBase.extend({ kind: z.literal('threshold'), value: num, defines: z.enum(['highrise', 'extra-large']) });
export const CapRule = RuleBase.extend({ kind: z.literal('cap'), when: CapCondition, maxHeight: optNum, maxFloorArea: optNum })
  .refine((r) => r.maxHeight !== undefined || r.maxFloorArea !== undefined, 'needs maxHeight or maxFloorArea');
export const SetbackRule = RuleBase.extend({
  kind: z.literal('setback'),
  edge: z.enum(['road', 'side', 'rear', 'all']),
  heightBand: HeightBand.optional(),
  distance: optNum,
  tiers: z.array(RoadTier).optional(),
})
  .refine((r) => (r.tiers ? r.edge === 'road' : r.distance !== undefined), 'needs distance, or tiers by road width on edge "road"');
export const SkyplaneRule = RuleBase.extend({ kind: z.literal('skyplane'), ratio: num.positive() });
export const AccessRule = RuleBase.extend({ kind: z.literal('access'), tiers: z.array(AccessTier).min(1) });

/** A clear lane for fire engines around the building, kept free of building on the ground. */
export const FireLaneRule = RuleBase.extend({ kind: z.literal('fire-lane'), width: num.positive() });

/** Fire-escape stairs: at least minStairs on every floor, none farther than maxTravelM from any point of the floor;
 * from fromFloors storeys (or for the rule's class). Tested on an option's floor plans. */
export const FireEscapeRule = RuleBase.extend({
  kind: z.literal('fire-escape'), minStairs: z.number().int().min(1), maxTravelM: num.positive(), fromFloors: z.number().int().min(1).optional(),
});

/** One car space for every `every` m² of floor area, or for every `every` units (only units of at least minUnitM2). */
export const ParkingBasis = z.object({ per: z.enum(['floorArea', 'unit']), every: num.positive(), minUnitM2: num.positive().optional() });
export type ParkingBasis = z.infer<typeof ParkingBasis>;
/** Car spaces required: the largest number any basis asks. */
export const ParkingRule = RuleBase.extend({ kind: z.literal('parking'), bases: z.array(ParkingBasis).min(1) });
/** Green area per resident, a share of it on the ground; applies from minUnits units. */
export const GreenAreaRule = RuleBase.extend({
  kind: z.literal('green-area'), perResidentM2: num.positive(), groundShare: num.min(0).max(1), minUnits: z.number().int().min(0).optional(),
});

export type UsesAllowedRule = z.infer<typeof UsesAllowedRule>;
export type RatioMaxRule = z.infer<typeof RatioMaxRule>;
export type RatioMinRule = z.infer<typeof RatioMinRule>;
export type ThresholdRule = z.infer<typeof ThresholdRule>;
export type CapRule = z.infer<typeof CapRule>;
export type SetbackRule = z.infer<typeof SetbackRule>;
export type SkyplaneRule = z.infer<typeof SkyplaneRule>;
export type AccessRule = z.infer<typeof AccessRule>;
export type ParkingRule = z.infer<typeof ParkingRule>;
export type FireLaneRule = z.infer<typeof FireLaneRule>;
export type GreenAreaRule = z.infer<typeof GreenAreaRule>;
export type FireEscapeRule = z.infer<typeof FireEscapeRule>;

/** Every kind this version of the contracts defines, for pack validation in CI. */
export const RULE_KIND_SCHEMAS = {
  'uses-allowed': UsesAllowedRule,
  'ratio-max': RatioMaxRule,
  'ratio-min': RatioMinRule,
  threshold: ThresholdRule,
  cap: CapRule,
  setback: SetbackRule,
  skyplane: SkyplaneRule,
  access: AccessRule,
  parking: ParkingRule,
  'fire-lane': FireLaneRule,
  'green-area': GreenAreaRule,
  'fire-escape': FireEscapeRule,
} as const;
