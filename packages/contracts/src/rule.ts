// Rule packs as published: a manifest plus rules. Kind-specific fields are checked by
// the kind's own schema (rule-kinds.ts), so a pack can carry a kind the engine does not
// know yet; that rule is then reported, not silently dropped.
import { z } from 'zod';

export const Verified = z.enum(['primary', 'secondary', 'to-verify']);

export const AppliesTo = z.object({
  zone: z.string().optional(),
  buildingType: z.array(z.string()).optional(),
  class: z.literal('highrise').optional(), // applies only to buildings of that class
});

/** Fields every rule has, whatever its kind. */
export const RuleBase = z.looseObject({
  id: z.string().min(1),
  label: z.string(),
  kind: z.string().min(1),
  appliesTo: AppliesTo.optional(),
  unit: z.string().optional(),
  clause: z.string(),
  source: z.string().nullable().optional(),
  verified: Verified,
});
export type Rule = z.infer<typeof RuleBase>;

export const PackStatus = z.enum(['draft', 'in-force', 'superseded']);

export const PackManifest = z.looseObject({
  id: z.string().min(1),
  version: z.string().min(1),
  instrument: z.string(),
  status: PackStatus,
  jurisdiction: z.string().optional(),
  effectiveFrom: z.string().optional(),
  effectiveTo: z.string().nullable().optional(),
  supersedes: z.string().nullable().optional(),
  sources: z.array(z.string()).optional(),
  changelog: z.string().optional(),
});
export type PackManifest = z.infer<typeof PackManifest>;

export const RulePack = z.object({ manifest: PackManifest, rules: z.array(RuleBase) });
export type RulePack = z.infer<typeof RulePack>;

/** A rule after resolution: it remembers the pack version it came from. */
export type ResolvedRule = Rule & { pack: string }; // pack = "id@version"

export interface ResolvedRuleset {
  zone: string;
  buildingType: string;
  packs: string[];
  rules: Record<string, ResolvedRule>;
  hash: string;
}

/** A rule the engine could not apply, with the reason. Shown to the user. */
export const IgnoredRule = z.object({ id: z.string(), kind: z.string(), pack: z.string(), reason: z.string() });
export type IgnoredRule = z.infer<typeof IgnoredRule>;
