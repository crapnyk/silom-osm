import { intersection, MultiPoly, shrinkToArea } from '@massing/geometry';
import type { GeneratorContext, SchemeGenerator } from './generator';

/** A podium filling the allowed footprint, then (high-rise only) a slimmer tower on top. */
export class PodiumTowerGenerator implements SchemeGenerator {
  readonly key = 'A';
  readonly id = 'podium-tower';
  readonly version = '1.0.0';
  readonly name = 'A · Podium + tower';

  plate(i: number, env: MultiPoly, below: MultiPoly | null, { program, coverMax, highRegime }: GeneratorContext) {
    if (i === 0 || !below) return shrinkToArea(env, coverMax);
    const base = intersection(below, env);
    if (i === program.podiumFloors && highRegime) return shrinkToArea(base, program.towerPlateM2);
    return base;
  }
}
