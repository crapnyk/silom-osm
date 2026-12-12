import type { SchemeGenerator } from './generator';
import { PodiumTowerGenerator } from './podium-tower';
import { SlimTowerGenerator } from './slim-tower';
import { SteppedSlabGenerator } from './stepped-slab';

/** The design forms this engine version offers, in display order. */
export function createDefaultGenerators(): SchemeGenerator[] {
  return [new PodiumTowerGenerator(), new SteppedSlabGenerator(), new SlimTowerGenerator()];
}

export type { GeneratorContext, SchemeGenerator, SchemeLabel } from './generator';
export { PodiumTowerGenerator, SlimTowerGenerator, SteppedSlabGenerator };
