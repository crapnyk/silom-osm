// Parcels from a GeoJSON FeatureCollection whose features carry Parcel properties.
import { BBox, Parcel, ParcelSourceInfo } from '@massing/contracts';
import type { ParcelSource } from './parcel-source';

interface ParcelFeature {
  properties: Record<string, unknown>;
  geometry: { type: 'Polygon'; coordinates: [number, number][][] };
}

const boundsOf = (outline: [number, number][]): BBox => [
  Math.min(...outline.map((p) => p[0])), Math.min(...outline.map((p) => p[1])),
  Math.max(...outline.map((p) => p[0])), Math.max(...outline.map((p) => p[1])),
];
const overlaps = (a: BBox, b: BBox) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

export interface ParcelCollection {
  properties?: Record<string, unknown>;
  features: ParcelFeature[];
}

export class GeoJsonParcelSource implements ParcelSource {
  readonly info: ParcelSourceInfo;
  private readonly parcels: { parcel: Parcel; bounds: BBox }[];
  private readonly byId: Map<string, Parcel>;

  constructor(collection: ParcelCollection) {
    const meta = collection.properties ?? {};
    this.parcels = collection.features.map((f, i) => {
      const ring = f.geometry.coordinates[0];
      const outline = ring.slice(0, -1); // GeoJSON rings repeat the first vertex
      const parsed = Parcel.safeParse({ ...f.properties, outline });
      if (!parsed.success) throw new Error(`Parcel feature ${i} is invalid: ${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}`);
      return { parcel: parsed.data, bounds: boundsOf(parsed.data.outline) };
    });
    this.byId = new Map(this.parcels.map(({ parcel }) => [parcel.id, parcel]));
    const coverage = this.parcels.length ? boundsOf(this.parcels.flatMap(({ bounds: [w, s, e, n] }) => [[w, s], [e, n]] as [number, number][])) : null;
    const info = ParcelSourceInfo.safeParse({ kind: meta.source, note: meta.note, licence: meta.licence ?? null, coverage });
    if (!info.success) throw new Error('Parcel collection properties need source, note and licence.');
    this.info = info.data;
  }

  async inBounds(bbox: BBox): Promise<Parcel[]> {
    return this.parcels.filter((p) => overlaps(p.bounds, bbox)).map((p) => p.parcel);
  }

  async get(id: string): Promise<Parcel | null> {
    return this.byId.get(id) ?? null;
  }
}
