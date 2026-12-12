// Figures derived from a design's program assumptions, shared by the engine and the rules
// that need them, so both count units and residents the same way.
import type { Program } from '@massing/contracts';

/** Whole units in a floor area, or null when the building type has no units (e.g. offices). */
export function unitCount(gfaM2: number, program: Program): number | null {
  return program.unitM2 ? Math.floor((gfaM2 * program.efficiency) / program.unitM2) : null;
}

/** Residents in a floor area, or null when the building type has no residents. */
export function residentCount(gfaM2: number, program: Program): number | null {
  const units = unitCount(gfaM2, program);
  return units === null || program.personsPerUnit === null ? null : units * program.personsPerUnit;
}
