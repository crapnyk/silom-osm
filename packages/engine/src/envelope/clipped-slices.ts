// The envelope's slices kept inside an area where building may stand (e.g. the plot less a fire-lane band),
// cached by height like the envelope's own slices.
import { intersection, MultiPoly } from '@massing/geometry';

/** Anything that gives the buildable area at a height. */
export interface SliceSource { slice(z: number): MultiPoly }

export class ClippedSlices implements SliceSource {
  private readonly cache = new Map<number, MultiPoly>();

  constructor(private readonly source: SliceSource, private readonly within: MultiPoly) {}

  slice(z: number): MultiPoly {
    const k = Math.round(z * 1000);
    let s = this.cache.get(k);
    if (!s) { s = intersection(this.source.slice(z), this.within); this.cache.set(k, s); }
    return s;
  }
}
