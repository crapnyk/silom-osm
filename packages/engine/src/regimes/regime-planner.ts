// Stage: the building classes a plot may be designed under. Low-rise stays under the
// high-rise height and the extra-large floor area; high-rise must pass the access and cap
// gates. Every limit and reason comes from compiled constraints.
// assess() needs no geometry (used to screen many sites); plan() adds the envelopes.
import type { GfaLimit, Regime, RegimeId } from '@massing/contracts';
import type { ClassBoundary, ConstraintSet, FloorAreaLimit, GateContext } from '@massing/rules';
import { EMPTY_ENVELOPE, EnvelopeBuilder } from '../envelope/envelope-builder';
import type { Plot } from '../plot/plot';

/** A regime's rules-only verdict: eligibility, floor-area limits and height ceiling. */
export interface RegimeAssessment {
  id: RegimeId;
  name: string;
  eligible: boolean;
  reason: string;
  gfaLimits: GfaLimit[];
  binding: GfaLimit | null;
  gfaCapM2: number;
  topM: number; // highest a floor may reach
}

export interface RegimePlan {
  regimes: Regime[];
  selected: Regime | null;
  /** Highest a floor may reach under the regime. */
  heightLimit(id: RegimeId): number;
}

const NO_ROAD = 'the plot has no road frontage';
const toLimit = (l: FloorAreaLimit): GfaLimit => ({ rule: l.ruleId, label: l.label, valueM2: l.valueM2 });
const lowest = (limits: GfaLimit[]) => limits.reduce<GfaLimit | null>((m, l) => (!m || l.valueM2 < m.valueM2 ? l : m), null);

/** The requested regime if eligible, else the eligible one allowing the most floor area. */
export function selectRegime<T extends { id: RegimeId; eligible: boolean; gfaCapM2: number }>(regimes: T[], requested: RegimeId | 'auto' = 'auto'): T | null {
  const eligible = regimes.filter((r) => r.eligible);
  let selected: T | null = null;
  if (requested !== 'auto') selected = regimes.find((r) => r.id === requested && r.eligible) ?? null;
  if (!selected && eligible.length) selected = eligible.reduce((a, b) => (b.gfaCapM2 > a.gfaCapM2 ? b : a));
  return selected;
}

export class RegimePlanner {
  constructor(
    private readonly plot: Plot,
    private readonly constraints: ConstraintSet,
    private readonly highrise: ClassBoundary,
    private readonly maxModelHeightM: number,
  ) {}

  private lowHeight() {
    // the lowest of the high-rise height and any height cap (a tie keeps the threshold)
    return [{ rule: this.highrise.ruleId, h: this.highrise.value }, ...this.constraints.heightCaps.map((h) => ({ rule: h.ruleId, h: h.heightM }))]
      .reduce((m, x) => (x.h < m.h ? x : m));
  }

  assess(): [RegimeAssessment, RegimeAssessment] {
    const c = this.constraints;
    const thrH = this.highrise.value;
    const ctx: GateContext = { highriseHeightM: thrH, heightCappedBelowHighrise: c.heightCaps.some((h) => h.heightM <= thrH) };
    const assess = (id: RegimeId, name: string, topM: number, uncapped: number): RegimeAssessment => {
      const reasons = c.inScope(c.gates, id).flatMap((g) => g.reasons(ctx));
      if (!this.plot.facts.roads.length) reasons.push(NO_ROAD);
      const unique = [...new Set(reasons)];
      const gfaLimits = c.inScope(c.floorAreaLimits, id).map(toLimit);
      const binding = lowest(gfaLimits);
      return { id, name, eligible: !unique.length, reason: unique.join('; ') || 'Eligible', gfaLimits, binding, gfaCapM2: binding?.valueM2 ?? uncapped, topM };
    };
    const highTop = Math.min(this.maxModelHeightM, ...c.heightCaps.map((h) => h.heightM));
    return [
      assess('low', `Low-rise (under ${thrH} m)`, this.lowHeight().h - 0.01, NaN),
      assess('high', `High-rise (${thrH} m and over)`, highTop, Infinity),
    ];
  }

  plan(envelope: EnvelopeBuilder, requested: RegimeId | 'auto' = 'auto'): RegimePlan {
    const [lowA, highA] = this.assess();
    const lowHeight = this.lowHeight();

    const lowEnv = envelope.build(lowA.topM);
    const low: Regime = {
      id: 'low', name: lowA.name, eligible: lowA.eligible, reason: lowA.reason,
      gfaCapM2: lowA.binding!.valueM2, gfaLimits: lowA.gfaLimits, bindingGfa: lowA.binding!.rule,
      // within one sampling step of the cap means the cap, not a setback, stopped the envelope
      heightCapM: lowHeight.h, envelopeHeightM: lowEnv.top,
      bindingHeight: lowEnv.top >= lowHeight.h - envelope.stepM - 0.1 ? lowHeight.rule : 'setbacks',
      footprintM2: lowEnv.foot, volumeM3: lowEnv.vol, envelope: lowEnv.bands,
    };

    const highEnv = highA.eligible ? envelope.build(highA.topM) : EMPTY_ENVELOPE;
    const high: Regime = {
      id: 'high', name: highA.name, eligible: highA.eligible, reason: highA.reason,
      gfaCapM2: highA.gfaCapM2, gfaLimits: highA.gfaLimits, bindingGfa: highA.binding?.rule ?? 'none',
      heightCapM: Number.isFinite(highA.topM) && highA.topM < this.maxModelHeightM ? highA.topM : null,
      envelopeHeightM: highEnv.top, bindingHeight: this.constraints.envelope.find((e) => e.shapesTop)?.ruleId ?? 'setbacks',
      footprintM2: highEnv.foot, volumeM3: highEnv.vol, envelope: highEnv.bands,
    };

    const regimes: Regime[] = [low, high];
    return {
      regimes,
      selected: selectRegime(regimes, requested),
      heightLimit: (id) => (id === 'low' ? lowA.topM : highA.topM),
    };
  }
}
