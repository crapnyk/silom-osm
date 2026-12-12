// Stage: resolve the packs for this plot, validate each rule against its kind, and let
// each kind's handler turn its rules into constraints.
import type { IgnoredRule, ResolvedRuleset } from '@massing/contracts';
import { ConstraintSet, resolveRuleset, RuleKindRegistry, ValidRule } from '@massing/rules';
import type { EngineInput } from '../input';
import type { Plot } from '../plot/plot';

export interface CompiledRules {
  ruleset: ResolvedRuleset;
  valid: ValidRule[]; // in registry order
  ignored: IgnoredRule[];
  constraints: ConstraintSet;
}

export class RuleCompiler {
  constructor(private readonly registry: RuleKindRegistry) {}

  compile(input: EngineInput, plot: Plot): CompiledRules {
    const ruleset = resolveRuleset(input.packs, {
      zone: input.zone, buildingType: input.buildingType, selection: input.selection, disabled: input.disabled,
    });
    const { valid, ignored } = this.registry.partition(Object.values(ruleset.rules));
    const constraints = new ConstraintSet();
    for (const { rule, handler } of valid) handler.compile(rule, plot.facts, constraints, input.program);
    return { ruleset, valid, ignored, constraints };
  }
}
