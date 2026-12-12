import { intersection, MultiPoly, shrinkToArea } from '@massing/geometry';
import type { GeneratorContext, SchemeGenerator } from './generator';

/** A single tower from the ground up: the smallest footprint, so the most open ground. High-rise only. */
export class SlimTowerGenerator implements SchemeGenerator {
  readonly id = 'slim-tower';
  readonly family = 'tower' as const;
  readonly version = '1.1.0';
  readonly regimes = ['high'] as const;

  label() {
    return { name: 'Slim tower', summary: 'A single tower from the ground up with no podium. The smallest footprint, leaving the most open ground for landscaping and access.' };
  }

  varies() {
    return ['towerPlateM2' as const];
  }

  plate(i: number, env: MultiPoly, below: MultiPoly | null, { program, coverMax, plateBudgetM2 }: GeneratorContext) {
    if (i === 0 || !below) return shrinkToArea(env, Math.min(coverMax, plateBudgetM2, program.towerPlateM2));
    return intersection(below, env);
  }
}
