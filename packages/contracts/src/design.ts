// Design request (web -> API) and design result (engine -> API -> web).
import { z } from 'zod';
import { IgnoredRule } from './rule';
import { Program } from './program';
import { Footprint } from './footprint';
import { Frontage, PlotOutline } from './site';

export const RegimeId = z.enum(['low', 'high']);
export type RegimeId = z.infer<typeof RegimeId>;

const PackSelection = z.record(z.string().min(1).max(80), z.string().min(1).max(80))
  .refine((s) => Object.keys(s).length <= 32, 'at most 32 packs');

export const DesignRequest = z.object({
  plot: PlotOutline,
  frontages: z.array(Frontage).max(20),
  buildingType: z.string().min(1).max(40),
  zone: z.string().min(1).max(40).optional(), // omitted: the API finds the zone from the plot
  selection: PackSelection.optional(), // pinned pack versions; omitted: packs in force
  disabled: z.array(z.string().max(80)).max(100).optional(), // rule ids switched off (study mode)
  regime: z.union([RegimeId, z.literal('auto')]).optional(),
  program: Program.partial().optional(), // overrides of the building type's assumptions
  maxHeightM: z.number().positive().max(1000).optional(), // the designer's own ceiling, below what the rules allow
  footprint: Footprint.optional(), // the designer's own ground-floor shapes, tested as drawn and fitted to the rules
}).superRefine((r, ctx) => {
  r.frontages.forEach((f, fi) => f.edges.forEach((e, ei) => {
    if (e >= r.plot.length) ctx.addIssue({ code: 'custom', path: ['frontages', fi, 'edges', ei], message: `edge ${e} does not exist on a plot with ${r.plot.length} edges` });
  }));
});
export type DesignRequest = z.infer<typeof DesignRequest>;

const Pair = z.tuple([z.number(), z.number()]);
export const Polys = z.array(z.array(z.array(Pair))); // multipolygon of open rings, lon/lat

export const Band = z.object({ z0: z.number(), z1: z.number(), polys: Polys });
export const CheckRow = z.object({
  rule: z.string(), check: z.string(), actual: z.string(), limit: z.string(), pass: z.boolean(), source: z.string(),
  advisory: z.boolean().optional(), // tests a design assumption, not the law: shown for review, does not fail the option
});
/** polys is null when the floor is the same as the one below it (tower floors repeat), to keep results small. */
export const Floor = z.object({ level: z.number(), z0: z.number(), z1: z.number(), areaM2: z.number(), polys: Polys.nullable() });
/** The kinds of building a form makes, for grouping forms in charts and lists. */
export const FormFamily = z.enum(['podium', 'tower', 'block', 'custom']); // custom: the designer's own footprint
export type FormFamily = z.infer<typeof FormFamily>;
/** shape: the footprint library entry the form was made from, when it was. */
export const GeneratorRef = z.object({ id: z.string(), version: z.string(), family: FormFamily.optional(), shape: z.string().optional() });

/** Ground-level zones of an option's site plan: a first test fit, not a design. */
export const SiteZoneKind = z.enum(['building', 'fire-lane', 'driveway', 'garden', 'hardscape']);
export type SiteZoneKind = z.infer<typeof SiteZoneKind>;
export const SiteZone = z.object({ kind: SiteZoneKind, areaM2: z.number(), polys: Polys });
export const SitePlan = z.object({
  zones: z.array(SiteZone),
  gardenM2: z.number(), // plantable ground left after building, fire lane, driveway and slivers
  minClearanceM: z.number(), // smallest distance from the building to the plot boundary
});
export type SiteZone = z.infer<typeof SiteZone>;
export type SitePlan = z.infer<typeof SitePlan>;

/** One design option: a form drawn under one regime. */
export const Scheme = z.object({
  id: z.string(), // `${regime}-${generator id}`, stable across runs
  regime: RegimeId,
  name: z.string(),
  summary: z.string(), // what the form is, in one or two sentences
  generator: GeneratorRef,
  floors: z.array(Floor),
  gfaM2: z.number(),
  heightM: z.number(),
  footprintM2: z.number(),
  openSpaceM2: z.number(),
  openSpaceRatio: z.number(), // open ground / plot area
  far: z.number(), // floor area / plot area
  typicalFloorM2: z.number(), // the most common upper-floor plate
  sellableM2: z.number(),
  units: z.number().nullable(),
  site: SitePlan,
  variant: z.object({
    label: z.string(), // the design choices that make this option, in words
    params: z.record(z.string(), z.number()), // program values the engine varied
    heightShare: z.number(), // share of the regime's height range this option was capped at
    placement: z.enum(['centre', 'front', 'back', 'corner']).optional(), // where a placed shape sits on the plot
    base: z.boolean(), // the form with the building type's own values at full height
  }),
  tradeOff: z.boolean(), // the most floor area for its height: no passing option as low or lower has more
  checks: z.array(CheckRow),
  pass: z.boolean(),
});

export const GfaLimit = z.object({ rule: z.string(), label: z.string(), valueM2: z.number() });

export const Regime = z.object({
  id: RegimeId,
  name: z.string(),
  eligible: z.boolean(),
  reason: z.string(),
  gfaCapM2: z.number(),
  gfaLimits: z.array(GfaLimit),
  bindingGfa: z.string(),
  heightCapM: z.number().nullable(),
  envelopeHeightM: z.number(),
  bindingHeight: z.string(),
  footprintM2: z.number(),
  volumeM3: z.number(),
  envelope: z.array(Band),
});

/** What part of a design a rule shapes; the UI groups rules by it. */
export const RuleTopic = z.enum(['use', 'floor-area', 'height', 'open-space', 'setbacks', 'access', 'parking', 'fire-safety', 'building-class']);
export type RuleTopic = z.infer<typeof RuleTopic>;

export const RuleRow = z.object({
  id: z.string(), label: z.string(), topic: RuleTopic, limit: z.string(), forThisPlot: z.string(),
  meaning: z.string(), // what the rule means for a design, in plain words generated from its values
  binding: z.boolean(),
  clause: z.string(), source: z.string().nullable(), verified: z.string(), pack: z.string(),
});

export const DesignResult = z.object({
  ok: z.literal(true),
  engineVersion: z.string(),
  rulesetHash: z.string(),
  packs: z.array(z.string()),
  program: Program, // the assumptions this result used
  plotAreaM2: z.number(),
  plotThai: z.object({ rai: z.number(), ngan: z.number(), wah: z.number() }),
  widestRoadM: z.number(),
  frontageOnWidestM: z.number(),
  rules: z.array(RuleRow),
  ignoredRules: z.array(IgnoredRule),
  regimes: z.array(Regime),
  selectedRegime: RegimeId.nullable(),
  schemes: z.array(Scheme), // the selected regime's options first
  recommended: z.string().nullable(), // the passing option with the most floor area
  ms: z.number(),
});

export const DesignError = z.object({ ok: z.literal(false), error: z.string(), code: z.string() });

export const DESIGN_RUN_SCHEMA = 'design-run/1';
export const DesignRun = z.object({
  schemaVersion: z.literal(DESIGN_RUN_SCHEMA),
  id: z.string(),
  createdAt: z.string(),
  zone: z.string(),
  request: DesignRequest,
  result: DesignResult,
});

export type Band = z.infer<typeof Band>;
export type CheckRow = z.infer<typeof CheckRow>;
export type Floor = z.infer<typeof Floor>;
export type Scheme = z.infer<typeof Scheme>;
export type GfaLimit = z.infer<typeof GfaLimit>;
export type Regime = z.infer<typeof Regime>;
export type RuleRow = z.infer<typeof RuleRow>;
export type DesignResult = z.infer<typeof DesignResult>;
export type DesignError = z.infer<typeof DesignError>;
export type DesignRun = z.infer<typeof DesignRun>;
