// Stage: the building classes a plot may be designed under. Low-rise stays under the
// high-rise height and the extra-large floor area; high-rise must pass the access and cap
// gates. Every limit and reason comes from compiled constraints.
import type { GfaLimit, Regime, RegimeId } from '@massing/contracts';
import type { ClassBoundary, ConstraintSet, FloorAreaLimit, GateContext } from '@massing/rules';
import { EMPTY_ENVELOPE, EnvelopeBuilder } from '../envelope/envelope-builder';
import type { Plot } from '../plot/plot';

export interface RegimePlan {
  regimes: Regime[];
  selected: Regime | null;
  /** Highest a floor may reach under the regime. */
  heightLimit(id: RegimeId): number;
}

const NO_ROAD = 'the plot has no road frontage';
const toLimit = (l: FloorAreaLimit): GfaLimit => ({ rule: l.ruleId, label: l.label, valueM2: l.valueM2 });
const lowest = (limits: GfaLimit[]) => limits.reduce<GfaLimit | null>((m, l) => (!m || l.valueM2 < m.valueM2 ? l : m), null);

export class RegimePlanner {
  constructor(
    private readonly plot: Plot,
    private readonly constraints: ConstraintSet,
    private readonly envelope: EnvelopeBuilder,
    private readonly highrise: ClassBoundary,
    private readonly maxModelHeightM: number,
  ) {}

  plan(requested: RegimeId | 'auto' = 'auto'): RegimePlan {
    const c = this.constraints;
    const thrH = this.highrise.value;
    const ctx: GateContext = { highriseHeightM: thrH, heightCappedBelowHighrise: c.heightCaps.some((h) => h.heightM <= thrH) };
    const reasonsFor = (id: RegimeId) => {
      const reasons = c.inScope(c.gates, id).flatMap((g) => g.reasons(ctx));
      if (!this.plot.facts.roads.length) reasons.push(NO_ROAD);
      return [...new Set(reasons)];
    };

    // low-rise: the lowest of the high-rise height and any height cap (a tie keeps the threshold)
    const lowHeight = [{ rule: this.highrise.ruleId, h: thrH }, ...c.heightCaps.map((h) => ({ rule: h.ruleId, h: h.heightM }))]
      .reduce((m, x) => (x.h < m.h ? x : m));
    const lowTop = lowHeight.h - 0.01;
    const highTop = Math.min(this.maxModelHeightM, ...c.heightCaps.map((h) => h.heightM));

    const low = (() => {
      const limits = c.inScope(c.floorAreaLimits, 'low').map(toLimit);
      const binding = lowest(limits)!;
      const reasons = reasonsFor('low');
      const env = this.envelope.build(lowTop);
      return {
        id: 'low', name: `Low-rise (under ${thrH} m)`, eligible: !reasons.length, reason: reasons.join('; ') || 'Eligible',
        gfaCapM2: binding.valueM2, gfaLimits: limits, bindingGfa: binding.rule,
        // within one sampling step of the cap means the cap, not a setback, stopped the envelope
        heightCapM: lowHeight.h, envelopeHeightM: env.top,
        bindingHeight: env.top >= lowHeight.h - this.envelope.stepM - 0.1 ? lowHeight.rule : 'setbacks',
        footprintM2: env.foot, volumeM3: env.vol, envelope: env.bands,
      } satisfies Regime;
    })();

    const high = (() => {
      const limits = c.inScope(c.floorAreaLimits, 'high').map(toLimit);
      const binding = lowest(limits);
      const reasons = reasonsFor('high');
      const env = reasons.length ? EMPTY_ENVELOPE : this.envelope.build(highTop);
      return {
        id: 'high', name: `High-rise (${thrH} m and over)`, eligible: !reasons.length, reason: reasons.join('; ') || 'Eligible',
        gfaCapM2: binding?.valueM2 ?? Infinity, gfaLimits: limits, bindingGfa: binding?.rule ?? 'none',
        heightCapM: Number.isFinite(highTop) && highTop < this.maxModelHeightM ? highTop : null,
        envelopeHeightM: env.top, bindingHeight: c.envelope.find((e) => e.shapesTop)?.ruleId ?? 'setbacks',
        footprintM2: env.foot, volumeM3: env.vol, envelope: env.bands,
      } satisfies Regime;
    })();

    const regimes: Regime[] = [low, high];
    const eligible = regimes.filter((r) => r.eligible);
    let selected: Regime | null = null;
    if (requested !== 'auto') selected = regimes.find((r) => r.id === requested && r.eligible) ?? null;
    if (!selected && eligible.length) selected = eligible.reduce((a, b) => (b.gfaCapM2 > a.gfaCapM2 ? b : a));

    return { regimes, selected, heightLimit: (id) => (id === 'low' ? lowTop : highTop) };
  }
}
