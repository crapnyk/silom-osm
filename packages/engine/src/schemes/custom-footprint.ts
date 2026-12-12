// The designer's own ground-floor shape, as two forms: stacked exactly as drawn, so the checklist shows which rules it
// breaks, and fitted to the rules (cut back to the setbacks and sky planes on every floor, shrunk where the garden
// needs ground), so it passes. Made per request from the drawn outline; never registered as a default form.
import type { DesignError } from '@massing/contracts';
import { area, intersection, isSimple, type MultiPoly, offset, shrinkToArea, signedArea, type XY } from '@massing/geometry';
import type { GeneratorContext, SchemeGenerator } from './generator';

export type FootprintMode = 'as-drawn' | 'fitted';

const LABELS: Record<FootprintMode, { name: string; summary: string }> = {
  'as-drawn': {
    name: 'Your footprint, as drawn',
    summary: 'Your shape on every floor, unchanged, rising until the height rules would cut into it. The checklist shows which rules the shape itself breaks.',
  },
  fitted: {
    name: 'Your footprint, fitted',
    summary: 'Your shape cut back to the setbacks and sky planes on every floor, and shrunk where the garden needs ground, so it stays within the rules.',
  },
};

/** Envelope cuts smaller than this (m²) are rounding, not the rules reaching the shape. */
const CUT_M2 = 0.01;
/** The envelope is measured grown by the setback check's own tolerance, so its centimetre safety margins (and a
 * shape drawn right on a setback line) do not count as the rules reaching the shape. */
const CHECK_TOLERANCE_M = 0.02;

export class CustomFootprintGenerator implements SchemeGenerator {
  readonly id: string;
  /** As drawn: how much of the shape the envelope allows at the ground. A stack runs floor 0 first, then up, so this
   * is set before the upper floors of the same stack read it. */
  private groundInsideM2 = 0;
  readonly version = '1.0.0';
  readonly family = 'custom' as const;
  readonly fullHeightOnly = true; // one option per height class: the designer's shape is the choice

  constructor(private readonly mode: FootprintMode, private readonly footprint: MultiPoly) {
    this.id = `custom-${mode}`;
  }

  label() {
    return LABELS[this.mode];
  }

  plate(i: number, env: MultiPoly, below: MultiPoly | null, { coverMax, plateBudgetM2 }: GeneratorContext): MultiPoly | null {
    if (this.mode === 'as-drawn') {
      // straight up, until the envelope cuts more of the shape than it does at the ground (a sky plane reaching it);
      // whatever the shape breaks at the ground (a setback, the plot edge) stays, for the checklist to report
      const inside = area(intersection(this.footprint, offset(env, CHECK_TOLERANCE_M)));
      if (i === 0) this.groundInsideM2 = inside;
      else if (inside < this.groundInsideM2 - CUT_M2) return null;
      return this.footprint;
    }
    if (i > 0 && below) return intersection(below, env);
    const inside = intersection(this.footprint, env);
    return shrinkToArea(inside, Math.min(coverMax, plateBudgetM2, area(inside)));
  }
}

/** The two forms for a drawn outline (local metres), or why the outline cannot be used. */
export function customFootprintGenerators(ring: XY[], minPlateM2: number): CustomFootprintGenerator[] | DesignError {
  if (ring.length < 3) return { ok: false, code: 'footprint-too-few-points', error: 'The footprint needs at least 3 corners.' };
  if (!isSimple(ring)) return { ok: false, code: 'footprint-self-intersecting', error: 'The footprint outline crosses itself. Move a corner so the edges do not cross.' };
  const a = Math.abs(signedArea(ring));
  if (a < minPlateM2) return { ok: false, code: 'footprint-too-small', error: `The footprint is ${Math.round(a)} m², smaller than the ${minPlateM2} m² smallest usable floor.` };
  const mp: MultiPoly = [[ring]];
  return (['as-drawn', 'fitted'] as const).map((m) => new CustomFootprintGenerator(m, mp));
}
