import type { BBox, Parcel, ParcelSourceInfo } from '@massing/contracts';

/**
 * Where candidate parcels come from. Today: mock parcels from a GeoJSON fixture.
 * A licensed cadastre or user uploads implement the same interface.
 */
export interface ParcelSource {
  /** What kind of boundaries these are; shown to the user as is. */
  readonly info: ParcelSourceInfo;
  inBounds(bbox: BBox): Promise<Parcel[]>;
  get(id: string): Promise<Parcel | null>;
}
