// Stacks floors for one generator: each plate must fit the envelope at its top, be wide
// enough to use, and keep total floor area within the regime's cap.
import type { Program } from '@massing/contracts';
import { area, isEmpty, MultiPoly, openingWidth } from '@massing/geometry';
import type { EnvelopeBuilder } from '../envelope/envelope-builder';
import type { GeneratorContext, SchemeGenerator } from './generator';

/** Safety bound on the loop; height caps stop stacks long before this. */
const MAX_FLOORS = 200;

export interface StackedFloor { level: number; z0: number; z1: number; mp: MultiPoly; a: number }
export interface Stack { floors: StackedFloor[]; gfaM2: number; heightM: number }

export class FloorStacker {
  constructor(
    private readonly envelope: EnvelopeBuilder,
    private readonly program: Program,
    private readonly heightCapM: number,
    private readonly gfaCapM2: number,
  ) {}

  private usable(p: MultiPoly): MultiPoly | null {
    const q = openingWidth(p, this.program.minPlateWidthM);
    return isEmpty(q, this.program.minPlateM2) ? null : q;
  }

  stack(generator: SchemeGenerator, ctx: GeneratorContext): Stack {
    const floors: StackedFloor[] = [];
    let z = 0, gfa = 0, below: MultiPoly | null = null;
    for (let i = 0; i < MAX_FLOORS; i++) {
      const z1 = z + (i === 0 ? this.program.groundFloorM : this.program.floorToFloorM);
      if (z1 > this.heightCapM + 1e-9) break;
      const raw = generator.plate(i, this.envelope.slice(z1), below, ctx);
      if (!raw) break;
      const plate = this.usable(raw);
      if (!plate) break;
      const a = area(plate);
      if (gfa + a > this.gfaCapM2 + 1e-6) break;
      floors.push({ level: i + 1, z0: z, z1, mp: plate, a });
      gfa += a;
      below = plate;
      z = z1;
    }
    return { floors, gfaM2: gfa, heightM: z };
  }
}
