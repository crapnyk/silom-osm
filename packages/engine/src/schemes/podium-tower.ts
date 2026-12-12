import type { RegimeId } from '@massing/contracts';
import { intersection, MultiPoly, shrinkToArea } from '@massing/geometry';
import type { GeneratorContext, SchemeGenerator } from './generator';

/** A podium filling the allowed footprint, then (high-rise only) a slimmer tower on top. Low-rise, it is a full block. */
export class PodiumTowerGenerator implements SchemeGenerator {
  readonly id = 'podium-tower';
  readonly family = 'podium' as const;
  readonly version = '1.3.0';

  label(regime: RegimeId) {
    return regime === 'high'
      ? { name: 'Podium + tower', summary: 'A podium fills the allowed footprint for the lower floors; a slimmer tower rises above it. Most floor area for retail or parking below.' }
      : { name: 'Full block', summary: 'A compact block with the same floor on every level up to the low-rise height, sized so the floor-area limit is reached on the top floor. Simple and efficient.' };
  }

  varies(regime: RegimeId) {
    return regime === 'high' ? (['towerPlateM2', 'podiumFloors'] as const).slice() : [];
  }

  plate(i: number, env: MultiPoly, below: MultiPoly | null, { program, coverMax, plateBudgetM2, highRegime }: GeneratorContext) {
    // with no podium, the tower starts at the ground
    const towerFromGround = highRegime && program.podiumFloors === 0;
    if (i === 0 || !below) return shrinkToArea(env, Math.min(coverMax, plateBudgetM2, towerFromGround ? program.towerPlateM2 : Infinity));
    const base = intersection(below, env);
    if (i === program.podiumFloors && highRegime) return shrinkToArea(base, program.towerPlateM2);
    return base;
  }
}
