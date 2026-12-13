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
  personsPerUnit: z.number().positive().nullable(), // residents per unit, for per-resident rules
  parkingM2PerSpace: z.number().positive(), // gross parking area per car: bay plus its share of aisles and ramps
  basementCoverage: z.number().gt(0).max(1), // share of the plot a basement parking level covers
  maxBasementLevels: z.number().int().min(0), // basement parking levels the design accepts
  drivewayWidthM: z.number().positive(), // two-way driveway from the road to the building
  minGardenWidthM: z.number().positive(), // narrower strips of ground count as hardscape, not garden
  unitDepthM: z.number().positive(), // floor plans: depth of a unit (or office space) from the facade to the corridor
  corridorWidthM: z.number().positive(), // floor plans: clear width of the common corridor
  floorAreaPerLiftM2: z.number().positive(), // floor plans: total floor area one passenger lift serves
});
export type Program = z.infer<typeof Program>;

/** A program value the designer may adjust, with the range the UI offers. Data, not law. */
export const Tweak = z.object({
  field: Program.keyof(),
  label: z.string(),
  unit: z.string(),
  min: z.number(),
  max: z.number(),
  step: z.number().positive(),
  percent: z.boolean().optional(), // stored as a share, shown as a percentage
  help: z.string(),
}).refine((t) => t.min < t.max, 'min must be below max');
export type Tweak = z.infer<typeof Tweak>;

export const ProgramEntry = z.object({ buildingType: z.string().min(1), label: z.string(), program: Program, tweaks: z.array(Tweak).default([]) });
export type ProgramEntry = z.infer<typeof ProgramEntry>;
