import { area, intersection, MultiPoly, shrinkToArea } from '@massing/geometry';
import type { GeneratorContext, SchemeGenerator } from './generator';

/** One slab covering part of the buildable area, stepping back wherever the envelope does. */
export class SteppedSlabGenerator implements SchemeGenerator {
  readonly key = 'B';
  readonly id = 'stepped-slab';
  readonly version = '1.0.0';
  readonly name = 'B · Stepped slab';

  plate(i: number, env: MultiPoly, below: MultiPoly | null, { program, coverMax }: GeneratorContext) {
    if (i === 0 || !below) return shrinkToArea(env, Math.min(coverMax, program.slabCoverage * area(env)));
    return intersection(below, env);
  }
}
