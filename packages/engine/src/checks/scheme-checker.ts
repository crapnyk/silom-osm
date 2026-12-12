// Stage: the checklist for one design. Each rule's handler writes its own row; the engine
// adds independent geometric checks that do not trust the generator.
import type { CheckRow, Program } from '@massing/contracts';
import { area, difference, MultiPoly, ringsSegDist, rings } from '@massing/geometry';
import { fmt, unitCount, type SchemeFacts } from '@massing/rules';
import type { CompiledRules } from '../compile/rule-compiler';
import type { EnvelopeBuilder } from '../envelope/envelope-builder';
import type { Plot } from '../plot/plot';
import type { LocalSitePlan } from '../site/site-planner';
import type { Stack } from '../schemes/floor-stacker';

/** Per plate shape: its distance to each plot edge and its area outside the plot. Floors repeat (tower floors,
 * and lower variants reuse a taller stack's floors), so these are measured once per shape. */
interface PlateFit { edgeDist: number[]; outsideM2: number }

export class SchemeChecker {
  private readonly byId: Map<string, CompiledRules['valid'][number]['rule']>;
  private readonly fits = new WeakMap<MultiPoly, PlateFit>();

  constructor(
    private readonly plot: Plot,
    private readonly compiled: CompiledRules,
    private readonly envelope: EnvelopeBuilder,
    private readonly highriseHeightM: number,
    private readonly program: Program,
  ) {
    this.byId = new Map(compiled.valid.map((v) => [v.rule.id, v.rule]));
  }

  private source(ruleId: string): string {
    const r = this.byId.get(ruleId);
    return r ? `${r.clause} (${r.pack})` : 'derived';
  }

  check(stack: Stack, lowRegime: boolean, site: LocalSitePlan): CheckRow[] {
    const foot = stack.floors.length ? stack.floors[0].a : 0;
    const facts: SchemeFacts = {
      heightM: stack.heightM, gfaM2: stack.gfaM2, openSpaceM2: this.plot.areaM2 - foot,
      highrise: stack.heightM >= this.highriseHeightM, lowRegime,
      units: unitCount(stack.gfaM2, this.program), program: this.program,
      site: { gardenM2: site.gardenM2, minClearanceM: site.minClearanceM },
    };
    const n = stack.floors.length;
    const rows: CheckRow[] = [{ rule: 'viable', check: 'At least one usable floor fits', actual: `${n} floors`, limit: '≥ 1', pass: n >= 1, source: this.source('viable') }];
    for (const { rule, handler } of this.compiled.valid) {
      const r = handler.check(rule, facts, this.plot.facts);
      if (r) rows.push({ rule: rule.id, ...r, source: this.source(rule.id) });
    }
    rows.push(...this.geometry(stack));
    return rows;
  }

  private fitOf(mp: MultiPoly): PlateFit {
    let fit = this.fits.get(mp);
    if (!fit) {
      const r = rings(mp);
      fit = { edgeDist: this.plot.edges.map((e) => ringsSegDist(r, e.a, e.b)), outsideM2: area(difference(mp, this.plot.polygon)) };
      this.fits.set(mp, fit);
    }
    return fit;
  }

  /** Every plate keeps every edge distance at its top height, stays in the plot, and the plates sum to the total. */
  private geometry(stack: Stack): CheckRow[] {
    let worst = Infinity, outside = 0;
    for (const f of stack.floors) {
      const fit = this.fitOf(f.mp);
      this.plot.edges.forEach((e, i) => { worst = Math.min(worst, fit.edgeDist[i] - this.envelope.setbackAt(e, f.z1)); });
      outside = Math.max(outside, fit.outsideM2);
    }
    const clauses = this.compiled.constraints.envelope.map((l) => this.byId.get(l.ruleId)!.clause).join('; ');
    const sum = stack.floors.reduce((t, f) => t + f.a, 0);
    return [
      { rule: 'setbacks', check: 'Setbacks and sky-plane met on every floor', actual: Number.isFinite(worst) ? `min margin ${fmt(worst, 2)} m` : 'n/a', limit: '≥ 0 m', pass: stack.floors.length === 0 || worst >= -0.02, source: clauses },
      { rule: 'inside', check: 'Every floor inside the plot', actual: `${fmt(outside, 2)} m² outside`, limit: '0 m²', pass: outside < 0.01, source: 'derived' },
      { rule: 'sum', check: 'Floor plates add up to the total', actual: `${fmt(sum, 1)} m²`, limit: `${fmt(stack.gfaM2, 1)} m²`, pass: Math.abs(sum - stack.gfaM2) < 0.01, source: 'derived' },
    ];
  }
}
