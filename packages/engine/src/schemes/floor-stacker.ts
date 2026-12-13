// Stacks floors for one generator: each plate must fit the envelope at its top, be wide
// enough to use, and keep total floor area within the regime's cap.
import type { Program } from '@massing/contracts';
import { area, MultiPoly } from '@massing/geometry';
import type { SliceSource } from '../envelope/clipped-slices';
import type { GeneratorContext, SchemeGenerator } from './generator';
import { UsablePlates } from './usable-plates';

/** Safety bound on the loop; height caps stop stacks long before this. */
const MAX_FLOORS = 200;
/** Plates whose areas differ by less than this, one cut from the other, are the same plate. Rounding noise only:
 * a sharp corner cut back a few centimetres removes far less than 0.01 m². */
const SAME_PLATE_M2 = 1e-6;

export interface StackedFloor { level: number; z0: number; z1: number; mp: MultiPoly; a: number }
export interface Stack { floors: StackedFloor[]; gfaM2: number; heightM: number }

/** The same stack cut at a lower height: the floors whose tops fit under it. */
export function truncateStack(stack: Stack, heightCapM: number): Stack {
  const floors = stack.floors.filter((f) => f.z1 <= heightCapM + 1e-9);
  return { floors, gfaM2: floors.reduce((t, f) => t + f.a, 0), heightM: floors.length ? floors[floors.length - 1].z1 : 0 };
}

export class FloorStacker {
  constructor(
    private readonly envelope: SliceSource,
    private readonly program: Program,
    private readonly heightCapM: number,
    private readonly gfaCapM2: number,
    private readonly plates: UsablePlates = new UsablePlates(),
  ) {}

  /** Floors that fit under the height cap: the ground floor plus whole typical floors. */
  floorsUnderCap(): number {
    const { groundFloorM: g, floorToFloorM: f } = this.program;
    return this.heightCapM < g ? 0 : 1 + Math.floor((this.heightCapM - g) / f + 1e-9);
  }

  /** Plate area that spreads the floor-area cap evenly over every floor under the height cap. */
  plateBudget(): number {
    const n = Math.min(this.floorsUnderCap(), MAX_FLOORS);
    // just under an even share, so rounding in the plate geometry cannot push the last floor over the cap
    return n > 0 && Number.isFinite(this.gfaCapM2) ? (this.gfaCapM2 / n) * (1 - 1e-4) : Infinity;
  }

  private usable(p: MultiPoly): MultiPoly | null {
    return this.plates.usable(p, this.program);
  }

  stack(generator: SchemeGenerator, ctx: GeneratorContext): Stack {
    if (!generator.heightAware) return this.stackOnce(generator, ctx);
    // A form shaped by its own height needs the height it will reach. Aimed higher, it tapers more gently, keeps more
    // floor area low down and so stops lower: the height reached falls as the aim rises. Find the lowest aim it does
    // not overshoot, to within a floor, by bisection between the untapered height and the height that aim reaches.
    const aimAt = (h: number | undefined) => this.stackOnce(generator, { ...ctx, targetHeightM: h });
    const flat = aimAt(undefined);
    if (!flat.floors.length) return flat;
    let lo = flat.heightM;
    let best = aimAt(lo);
    if (best.heightM <= lo) return best;
    let hi = best.heightM;
    best = aimAt(hi);
    while (hi - lo > ctx.program.floorToFloorM) {
      const mid = (lo + hi) / 2, s = aimAt(mid);
      if (s.floors.length && s.heightM <= mid) { hi = mid; best = s; } else lo = mid;
    }
    return best;
  }

  private stackOnce(generator: SchemeGenerator, ctx: GeneratorContext): Stack {
    const floors: StackedFloor[] = [];
    let z = 0, gfa = 0, below: MultiPoly | null = null;
    for (let i = 0; i < MAX_FLOORS; i++) {
      const z1 = z + (i === 0 ? this.program.groundFloorM : this.program.floorToFloorM);
      if (z1 > this.heightCapM + 1e-9) break;
      const raw = generator.plate(i, this.envelope.slice(z1), below, ctx);
      if (!raw) break;
      // a plate cut from the floor below with nothing removed is that floor: reuse it instead of re-testing its width
      const plate: MultiPoly | null = below && Math.abs(area(raw) - area(below)) < SAME_PLATE_M2 ? below : this.usable(raw);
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
