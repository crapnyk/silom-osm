// The plugin interface for a design form. The engine knows this interface, never a shape:
// a new form is one class implementing it plus one line in createDefaultGenerators().
import type { Program } from '@massing/contracts';
import type { MultiPoly } from '@massing/geometry';

export interface GeneratorContext {
  program: Program;
  coverMax: number; // largest ground footprint the open-space rules allow
  highRegime: boolean;
}

export interface SchemeGenerator {
  readonly key: string; // short id shown in the UI
  readonly id: string; // stable plugin id, stored with each result
  readonly version: string;
  readonly name: string;
  /** Floor plate for floor i (0 = ground), given the envelope at its top and the plate below. Null stops the stack. */
  plate(i: number, envelope: MultiPoly, below: MultiPoly | null, ctx: GeneratorContext): MultiPoly | null;
}
