// The design choices explored for each form: every combination of the values a form is sensitive to, at several
// heights. Data, not law: the values come from variants.json, plus the building type's own value.
import type { Program, RegimeId } from '@massing/contracts';
import { z } from 'zod';
import data from './variants.json';
import type { SchemeGenerator } from './generator';

export type VariedField = 'towerPlateM2' | 'podiumFloors' | 'slabCoverage';

const VariantData = z.object({
  heightShares: z.array(z.number().gt(0).max(1)).min(1),
  values: z.record(z.enum(['towerPlateM2', 'podiumFloors', 'slabCoverage']), z.array(z.number()).min(1)),
});

/** One combination: program overrides and a share of the regime's height range. */
export interface Variant { params: Partial<Pick<Program, VariedField>>; heightShare: number; base: boolean }

/** How a varied value reads in an option's label. */
const LABEL: Record<VariedField, (v: number) => string> = {
  towerPlateM2: (v) => `${v.toLocaleString('en-US')} m² tower floors`,
  podiumFloors: (v) => (v === 0 ? 'no podium' : `${v}-floor podium`),
  slabCoverage: (v) => `${Math.round(v * 100)}% coverage`,
};

export class VariantSpace {
  private readonly heightShares: number[];
  private readonly values: Partial<Record<VariedField, number[]>>;

  constructor(raw: unknown = data) {
    const parsed = VariantData.parse(raw);
    this.heightShares = [...new Set([...parsed.heightShares, 1])].sort((a, b) => a - b);
    this.values = parsed.values;
  }

  /** Every combination for a form under a regime; the first is the base option (the program's own values, full height). */
  variants(gen: SchemeGenerator, regime: RegimeId, program: Program): Variant[] {
    const fields = gen.varies?.(regime) ?? [];
    let combos: Variant['params'][] = [{}];
    for (const f of fields) {
      const values = [...new Set([program[f], ...(this.values[f] ?? [])])];
      combos = combos.flatMap((c) => values.map((v) => ({ ...c, [f]: v })));
    }
    const isBase = (c: Variant['params']) => fields.every((f) => c[f] === program[f]);
    const all = combos.flatMap((params) => this.heightShares.map((heightShare) => ({ params, heightShare, base: isBase(params) && heightShare === 1 })));
    return all.sort((a, b) => Number(b.base) - Number(a.base));
  }

  label(v: Variant): string {
    return (Object.entries(v.params) as [VariedField, number][]).map(([f, x]) => LABEL[f](x)).join(' · ');
  }
}
