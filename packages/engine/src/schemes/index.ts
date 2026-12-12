import type { SchemeGenerator } from './generator';
import { PodiumTowerGenerator } from './podium-tower';
import { SteppedSlabGenerator } from './stepped-slab';

/** The design forms this engine version offers, in display order. */
export function createDefaultGenerators(): SchemeGenerator[] {
  return [new PodiumTowerGenerator(), new SteppedSlabGenerator()];
}

export type { GeneratorContext, SchemeGenerator } from './generator';
export { PodiumTowerGenerator, SteppedSlabGenerator };
