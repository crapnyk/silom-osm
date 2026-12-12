import type { LonLat } from '@massing/contracts';
import type { PlotZoneCoverage, ZoneHit, ZoneResolver } from './zone-resolver.js';

/**
 * Decorator: remembers zone lookups by point (rounded to about 0.1 m), shares lookups
 * already in flight, and forgets failures. Screening a map view asks for many points,
 * most of them again on the next pan.
 */
export class CachedZoneResolver implements ZoneResolver {
  private readonly hits = new Map<string, Promise<ZoneHit | null>>();
  private readonly plotHits = new Map<string, Promise<PlotZoneCoverage>>();

  constructor(private readonly inner: ZoneResolver, private readonly maxEntries: number) {}

  zoneAt(point: LonLat): Promise<ZoneHit | null> {
    const key = point.map((v) => v.toFixed(6)).join(',');
    const cached = this.hits.get(key);
    if (cached) {
      this.hits.delete(key); // re-insert: Map order is the LRU order
      this.hits.set(key, cached);
      return cached;
    }
    const lookup = this.inner.zoneAt(point);
    lookup.catch(() => this.hits.delete(key));
    this.hits.set(key, lookup);
    if (this.hits.size > this.maxEntries) this.hits.delete(this.hits.keys().next().value!);
    return lookup;
  }

  zoneForPlot(plot: LonLat[]): Promise<PlotZoneCoverage> {
    return this.zoneForPlots([plot]).then((results) => results[0]);
  }

  async zoneForPlots(plots: LonLat[][]): Promise<PlotZoneCoverage[]> {
    const keyOf = (plot: LonLat[]) => JSON.stringify(plot.map(([lon, lat]) => [lon.toFixed(6), lat.toFixed(6)]));
    const result: Promise<PlotZoneCoverage>[] = new Array(plots.length);
    const misses = new Map<string, { plot: LonLat[]; indices: number[] }>();

    plots.forEach((plot, index) => {
      const key = keyOf(plot);
      const cached = this.plotHits.get(key);
      if (cached) {
        this.plotHits.delete(key);
        this.plotHits.set(key, cached);
        result[index] = cached;
      } else {
        const pending = misses.get(key);
        if (pending) pending.indices.push(index);
        else misses.set(key, { plot, indices: [index] });
      }
    });

    if (misses.size) {
      const requested = [...misses.entries()];
      const batch = this.inner.zoneForPlots(requested.map(([, item]) => item.plot));
      requested.forEach(([key, item], index) => {
        const lookup = batch.then((coverage) => coverage[index]);
        this.plotHits.set(key, lookup);
        lookup.catch(() => this.plotHits.delete(key));
        item.indices.forEach((resultIndex) => { result[resultIndex] = lookup; });
        if (this.plotHits.size > this.maxEntries) this.plotHits.delete(this.plotHits.keys().next().value!);
      });
    }

    return Promise.all(result);
  }
}
