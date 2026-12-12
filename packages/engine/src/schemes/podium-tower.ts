import type { RegimeId } from '@massing/contracts';
import { intersection, MultiPoly, shrinkToArea } from '@massing/geometry';
import type { GeneratorContext, SchemeGenerator } from './generator';

/** A podium filling the allowed footprint, then (high-rise only) a slimmer tower on top. Low-rise, it is a full block. */
export class PodiumTowerGenerator implements SchemeGenerator {
  readonly id = 'podium-tower';
  readonly version = '1.1.0';

  label(regime: RegimeId) {
    return regime === 'high'
      ? { name: 'Podium + tower', summary: 'A podium fills the allowed footprint for the lower floors; a slimmer tower rises above it. Most floor area for retail or parking below.' }
      : { name: 'Full block', summary: 'Fills the allowed footprint on every floor up to the low-rise height. Simple and efficient, with little open ground.' };
  }

  plate(i: number, env: MultiPoly, below: MultiPoly | null, { program, coverMax, highRegime }: GeneratorContext) {
    if (i === 0 || !below) return shrinkToArea(env, coverMax);
    const base = intersection(below, env);
    if (i === program.podiumFloors && highRegime) return shrinkToArea(base, program.towerPlateM2);
    return base;
  }
}
