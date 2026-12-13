// The part of a plate wide enough to use. The same plates recur within a run: upper floors cut by the envelope are
// the same plate whatever the footprint below, so they repeat across garden fitting, height searches and variants.
// The width test (two offsets and a clip) is the costliest step of stacking, so each plate is tested once per run.
import type { Program } from '@massing/contracts';
import { isEmpty, type MultiPoly, openingWidth } from '@massing/geometry';

/** Coordinates to the millimetre: the geometry kernel's own grid, so equal keys are the same polygon. */
function geometryKey(mp: MultiPoly): string {
  return mp.map((poly) => poly.map((ring) => ring.map(([x, y]) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`).join(' ')).join(';')).join('/');
}

export class UsablePlates {
  private readonly opened = new Map<string, MultiPoly>();

  /** The plate with parts narrower than the minimum width removed, or null when too little usable floor is left. */
  usable(plate: MultiPoly, { minPlateWidthM, minPlateM2 }: Pick<Program, 'minPlateWidthM' | 'minPlateM2'>): MultiPoly | null {
    const key = `${minPlateWidthM}|${geometryKey(plate)}`;
    let q = this.opened.get(key);
    if (!q) { q = openingWidth(plate, minPlateWidthM); this.opened.set(key, q); }
    return isEmpty(q, minPlateM2) ? null : q;
  }
}
