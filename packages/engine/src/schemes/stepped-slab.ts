import type { RegimeId } from '@massing/contracts';
import { area, intersection, MultiPoly, shrinkToArea } from '@massing/geometry';
import type { GeneratorContext, SchemeGenerator } from './generator';

/** One slab covering part of the buildable area, stepping back wherever the envelope does. */
export class SteppedSlabGenerator implements SchemeGenerator {
  readonly id = 'stepped-slab';
  readonly family = 'block' as const;
  readonly version = '1.2.0';

  label(_regime: RegimeId) {
    return { name: 'Stepped slab', summary: 'One slab over part of the buildable area, stepping back wherever the rules make it. Terraces on the upper floors and some open ground.' };
  }

  varies() {
    return ['slabCoverage' as const];
  }

  plate(i: number, env: MultiPoly, below: MultiPoly | null, { program, coverMax, plateBudgetM2 }: GeneratorContext) {
    if (i === 0 || !below) return shrinkToArea(env, Math.min(coverMax, plateBudgetM2, program.slabCoverage * area(env)));
    return intersection(below, env);
  }
}
