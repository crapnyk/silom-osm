import type { RegimeId } from '@massing/contracts';
import { area, intersection, MultiPoly, shrinkToArea } from '@massing/geometry';
import type { GeneratorContext, SchemeGenerator } from './generator';

/** One slab covering part of the buildable area, stepping back wherever the envelope does. */
export class SteppedSlabGenerator implements SchemeGenerator {
  readonly id = 'stepped-slab';
  readonly version = '1.1.0';

  label(_regime: RegimeId) {
    return { name: 'Stepped slab', summary: 'One slab over part of the buildable area, stepping back wherever the rules make it. Terraces on the upper floors and some open ground.' };
  }

  plate(i: number, env: MultiPoly, below: MultiPoly | null, { program, coverMax }: GeneratorContext) {
    if (i === 0 || !below) return shrinkToArea(env, Math.min(coverMax, program.slabCoverage * area(env)));
    return intersection(below, env);
  }
}
