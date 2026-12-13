// The plugin interface for a design form. The engine knows this interface, never a shape:
// a new form is one class implementing it plus one line in createDefaultGenerators().
import type { FormFamily, Program, RegimeId } from '@massing/contracts';
import type { MultiPoly } from '@massing/geometry';
import type { Placement, SiteFrame } from '../shapes/shape-fitter';

export interface GeneratorContext {
  program: Program;
  coverMax: number; // largest ground footprint the open-space rules allow
  /** Low-rise: the floor-area cap spread over every floor under the height limit, so the cap is not spent on one
   * wide floor. High-rise: Infinity, as the forms set their own height there. */
  plateBudgetM2: number;
  highRegime: boolean;
  /** How the plot is oriented, for forms that place a shape on it. */
  frame?: SiteFrame;
  /** Where on the plot a placed shape should sit. */
  placement?: Placement;
  /** For height-aware forms: the height the building is expected to reach, so a curve can span all of it. */
  targetHeightM?: number;
}

/** How a form is named and explained to the user under one regime. */
export interface SchemeLabel { name: string; summary: string }

export interface SchemeGenerator {
  readonly id: string; // stable plugin id, stored with each result
  readonly version: string;
  /** Regimes the form suits; every regime when omitted. */
  readonly regimes?: readonly RegimeId[];
  /** The kind of building the form makes, for grouping in charts. */
  readonly family?: FormFamily;
  /** The footprint library entry the form is made from, when it is. */
  readonly shape?: string;
  /** An optional form is left out where it does not fit, instead of listed as an option with no floors. */
  readonly optional?: boolean;
  /** Explored at full height only: lower versions of the form are left to the general forms. */
  readonly fullHeightOnly?: boolean;
  /** The form changes with height towards a top (a taper): the stacker runs it again aimed at the height it reached. */
  readonly heightAware?: boolean;
  label(regime: RegimeId): SchemeLabel;
  /** Program values the form's shape depends on under a regime; the engine explores options across them. */
  varies?(regime: RegimeId): ('towerPlateM2' | 'podiumFloors' | 'slabCoverage')[];
  /** Positions on the plot the form can take; the engine explores each. The centre only when omitted. */
  placements?(regime: RegimeId): readonly Placement[];
  /** Floor plate for floor i (0 = ground), given the envelope at its top and the plate below. Null stops the stack. */
  plate(i: number, envelope: MultiPoly, below: MultiPoly | null, ctx: GeneratorContext): MultiPoly | null;
}
