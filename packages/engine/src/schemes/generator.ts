// The plugin interface for a design form. The engine knows this interface, never a shape:
// a new form is one class implementing it plus one line in createDefaultGenerators().
import type { Program, RegimeId } from '@massing/contracts';
import type { MultiPoly } from '@massing/geometry';

export interface GeneratorContext {
  program: Program;
  coverMax: number; // largest ground footprint the open-space rules allow
  /** Low-rise: the floor-area cap spread over every floor under the height limit, so the cap is not spent on one
   * wide floor. High-rise: Infinity, as the forms set their own height there. */
  plateBudgetM2: number;
  highRegime: boolean;
}

/** How a form is named and explained to the user under one regime. */
export interface SchemeLabel { name: string; summary: string }

export interface SchemeGenerator {
  readonly id: string; // stable plugin id, stored with each result
  readonly version: string;
  /** Regimes the form suits; every regime when omitted. */
  readonly regimes?: readonly RegimeId[];
  label(regime: RegimeId): SchemeLabel;
  /** Program values the form's shape depends on under a regime; the engine explores options across them. */
  varies?(regime: RegimeId): ('towerPlateM2' | 'podiumFloors' | 'slabCoverage')[];
  /** Floor plate for floor i (0 = ground), given the envelope at its top and the plate below. Null stops the stack. */
  plate(i: number, envelope: MultiPoly, below: MultiPoly | null, ctx: GeneratorContext): MultiPoly | null;
}
