// Design assumptions per building type. Not law: shown to the user as assumptions.
import { z } from 'zod';

export const Program = z.object({
  groundFloorM: z.number().positive(),
  floorToFloorM: z.number().positive(),
  towerPlateM2: z.number().positive(),
  podiumFloors: z.number().int().min(0),
  minPlateWidthM: z.number().positive(),
  minPlateM2: z.number().positive(),
  efficiency: z.number().gt(0).max(1),
  unitM2: z.number().positive().nullable(),
  slabCoverage: z.number().gt(0).max(1), // stepped slab: ground-floor share of the buildable slice
  maxModelHeightM: z.number().positive(), // modelling ceiling where no rule caps height
});
export type Program = z.infer<typeof Program>;

export const ProgramEntry = z.object({ buildingType: z.string().min(1), label: z.string(), program: Program });
export type ProgramEntry = z.infer<typeof ProgramEntry>;
