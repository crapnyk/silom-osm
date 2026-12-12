// The plot in local metres: outline, edges tagged road or side, and the facts rules read.
import type { DesignError, Frontage, LonLat } from '@massing/contracts';
import { Frame, isSimple, makeFrame, MultiPoly, openRing, segLength, signedArea, toLocal, toLonLat, XY } from '@massing/geometry';
import type { EdgeFacts, PlotFacts } from '@massing/rules';

export const MIN_PLOT_M2 = 50;
/** Decimal places of output coordinates in degrees: 8 is about 1 mm on the ground. */
const OUTPUT_DECIMALS = 8;

/** Plot edge i runs from vertex i to vertex i+1. */
export interface PlotEdge extends EdgeFacts { a: XY; b: XY; frontage: number | null }

export interface PlotInput { plot: LonLat[]; frontages: Frontage[]; buildingType: string; zone: string }

const fail = (code: string, error: string): DesignError => ({ ok: false, code, error });

export class Plot {
  readonly polygon: MultiPoly;

  private constructor(
    readonly frame: Frame,
    readonly ring: XY[],
    readonly areaM2: number,
    readonly edges: PlotEdge[],
    readonly facts: PlotFacts,
  ) {
    this.polygon = [[ring]];
  }

  /** Validates the outline and measures it in the ellipsoidal local frame. */
  static analyse(input: PlotInput): Plot | DesignError {
    const ll = openRing(input.plot);
    if (ll.length < 3) return fail('too-few-points', 'The plot needs at least 3 corners.');
    const frame = makeFrame(ll);
    const ring = ll.map((p) => toLocal(frame, p));
    if (!isSimple(ring)) return fail('self-intersecting', 'The plot outline crosses itself. Move a corner so the edges do not cross.');
    const areaM2 = Math.abs(signedArea(ring));
    if (areaM2 < MIN_PLOT_M2) return fail('too-small', `The plot is smaller than ${MIN_PLOT_M2} m².`);

    const frontageOf = new Map<number, number>();
    input.frontages.forEach((f, fi) => f.edges.forEach((e) => frontageOf.set(e, fi)));
    const edges: PlotEdge[] = ring.map((a, i) => {
      const fi = frontageOf.get(i);
      const f = fi !== undefined ? input.frontages[fi] : null;
      return { a, b: ring[(i + 1) % ring.length], type: f ? 'road' : 'side', width: f ? f.widthM : 0, frontage: fi ?? null };
    });

    const roads = input.frontages.filter((f) => f.edges.length && f.widthM > 0);
    const widest = roads.reduce((m, f) => Math.max(m, f.widthM), 0);
    const onWidest = roads.filter((f) => f.widthM === widest);
    const frontage = onWidest.reduce((s, f) => s + f.edges.reduce((t, e) => t + segLength(edges[e].a, edges[e].b), 0), 0);

    return new Plot(frame, ring, areaM2, edges, {
      areaM2,
      buildingType: input.buildingType,
      zone: input.zone,
      widestRoadM: widest,
      frontageOnWidestM: frontage,
      connectsToMainRoad: onWidest.some((f) => f.connectsToMainRoad),
      roads: roads.map((f) => ({ name: f.roadName, widthM: f.widthM })),
    });
  }

  /** The longest edge on the widest road: where the building is addressed from. Null without a road. */
  mainRoadEdge(): PlotEdge | null {
    const roads = this.edges.filter((e) => e.type === 'road');
    if (!roads.length) return null;
    const widest = Math.max(...roads.map((e) => e.width));
    return roads.filter((e) => e.width === widest).reduce((m, e) => (segLength(e.a, e.b) > segLength(m.a, m.b) ? e : m));
  }

  /** A lon/lat outline in this plot's local frame (metres). */
  toLocalRing(outline: LonLat[]): XY[] {
    return openRing(outline).map((p) => toLocal(this.frame, p));
  }

  /** Output geometry in lon/lat, rounded to OUTPUT_DECIMALS (about 1 mm): for drawing only, as every figure is measured in
   * the local frame first. */
  toLonLat(mp: MultiPoly): LonLat[][][] {
    const round = (x: number) => Number(x.toFixed(OUTPUT_DECIMALS));
    return mp.map((poly) => poly.map((r) => r.map((p) => { const [lon, lat] = toLonLat(this.frame, p); return [round(lon), round(lat)] as LonLat; })));
  }
}
