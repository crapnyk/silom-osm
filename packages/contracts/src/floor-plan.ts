// Floor plans of one option (web -> API -> web). Asked for one option at a time, after a run, so a run stays small.
import { z } from 'zod';
import { CheckRow, DesignRequest, Floor, Polys, RegimeId, SitePlan } from './design';

/** What a space on a floor plan is for. */
export const SpaceKind = z.enum([
  'unit', 'workspace', 'lift', 'stair', 'lift-lobby', 'corridor', 'lobby', 'amenity', 'services', 'light-well', 'drop-off',
]);
export type SpaceKind = z.infer<typeof SpaceKind>;

export const Space = z.object({ kind: SpaceKind, label: z.string(), areaM2: z.number(), polys: Polys });
export type Space = z.infer<typeof Space>;

/** One plan drawing: the floors that share a plate (e.g. "Floors 6-32"). */
export const PlanLevel = z.object({
  id: z.string(),
  name: z.string(),
  floors: z.array(z.number().int()), // floor numbers this plan stands for (0 = ground)
  plateM2: z.number(), // gross floor area of one of these floors
  netM2: z.number(), // units, or lettable space, on one of these floors
  units: z.number().int().nullable(), // units on one of these floors; null for a type without units
  spaces: z.array(Space),
});
export type PlanLevel = z.infer<typeof PlanLevel>;

export const CoreSummary = z.object({
  lifts: z.number().int(), stairs: z.number().int(), areaM2: z.number(), // one core floor (all cores, one storey)
  liftBasis: z.string(), stairBasis: z.string(), // why this many, in words: an assumption and the rules
});
export type CoreSummary = z.infer<typeof CoreSummary>;

export const FloorPlanSet = z.object({
  schemeId: z.string(),
  levels: z.array(PlanLevel), // ground first, then upward
  core: CoreSummary,
  units: z.number().int().nullable(), // units laid out on every floor together
  netM2: z.number(), // net area on every floor together
  efficiency: z.number(), // net area / gross floor area, as laid out
  checks: z.array(CheckRow), // rules that test floor plans (fire escape)
  assumptions: z.array(z.object({ label: z.string(), value: z.string() })), // layout values that are design choices, not law
});
export type FloorPlanSet = z.infer<typeof FloorPlanSet>;

/** The option to plan, as the run returned it. */
export const FloorPlanOption = z.object({
  id: z.string().max(300), regime: RegimeId, heightM: z.number().nonnegative(), floors: z.array(Floor).min(1).max(400), site: SitePlan,
});
export type FloorPlanOption = z.infer<typeof FloorPlanOption>;
export const FloorPlanRequest = z.object({ request: DesignRequest, option: FloorPlanOption });
export type FloorPlanRequest = z.infer<typeof FloorPlanRequest>;
