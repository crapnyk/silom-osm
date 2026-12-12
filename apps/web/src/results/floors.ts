// Floors as the API sends them repeat nothing: a floor the same as the one below has no polygons of its own.
import type { Floor, Scheme } from '@massing/contracts';

export type DrawnFloor = Omit<Floor, 'polys'> & { polys: NonNullable<Floor['polys']> };

/** Every floor with its own polygons, a repeated floor taking those of the floor below. */
export function drawnFloors(scheme: Scheme | null | undefined): DrawnFloor[] {
  const out: DrawnFloor[] = [];
  for (const f of scheme?.floors ?? []) {
    const polys = f.polys ?? out[out.length - 1]?.polys;
    if (polys) out.push({ ...f, polys });
  }
  return out;
}
