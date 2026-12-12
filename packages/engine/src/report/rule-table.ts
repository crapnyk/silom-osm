// The rules panel: each rule's handler describes its limit and what it means for this plot.
import type { Program, Regime, RuleRow } from '@massing/contracts';
import type { PlotFacts, ValidRule } from '@massing/rules';

export function buildRuleTable(valid: ValidRule[], plot: PlotFacts, selected: Regime | null, program: Program): RuleRow[] {
  const binding = new Set<string>([selected?.bindingGfa ?? '', selected?.bindingHeight ?? '']);
  const ctx = { selectedGfaCapM2: selected ? selected.gfaCapM2 : null, program };
  return valid.map(({ rule, handler }) => {
    const { limit, forThisPlot, meaning } = handler.describe(rule, plot, ctx);
    return {
      id: rule.id, label: rule.label, topic: handler.topic, limit, forThisPlot, meaning, binding: binding.has(rule.id),
      clause: rule.clause, source: rule.source ?? null, verified: rule.verified, pack: rule.pack,
    };
  });
}
