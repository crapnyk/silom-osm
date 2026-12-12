// Candidate sites. A parcel comes from a ParcelSource (today: mock parcels derived from OSM;
// later: a licensed cadastre); its screen says what the rules allow there, without a full design.
import { z } from 'zod';
import { RegimeId } from './design';
import { Frontage, LonLat } from './site';

/** Where a parcel outline came from. Only 'cadastre' would be a legal boundary. */
export const ParcelSourceKind = z.enum(['mock', 'estimated', 'cadastre', 'user']);
export type ParcelSourceKind = z.infer<typeof ParcelSourceKind>;

/** [west, south, east, north] in degrees. */
export const BBox = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)])
  .refine(([w, s, e, n]) => w < e && s < n, 'bbox must be west,south,east,north');
export type BBox = z.infer<typeof BBox>;

/** What a parcel source is and how far it can be trusted; the UI shows the note as is. coverage is the area its
 * parcels span (null when it has none), so an empty map view can say why and lead back. */
export const ParcelSourceInfo = z.object({ kind: ParcelSourceKind, note: z.string(), licence: z.string().nullable(), coverage: BBox.nullable() });
export type ParcelSourceInfo = z.infer<typeof ParcelSourceInfo>;

/** What stands on the plot today. Only 'built' has a building to demolish. */
export const Occupancy = z.enum(['vacant-land', 'surface-parking', 'construction', 'open-unmapped', 'built']);
export type Occupancy = z.infer<typeof Occupancy>;

export const ExistingBuilding = z.object({
  footprintM2: z.number().min(0),
  floors: z.number().positive().nullable(), // null when OSM has neither levels nor height
  floorsSource: z.enum(['levels', 'height', 'unknown']),
});

export const Parcel = z.object({
  id: z.string().min(1),
  label: z.string(),
  source: ParcelSourceKind,
  outline: z.array(LonLat).min(3), // open ring
  occupancy: Occupancy,
  frontages: z.array(Frontage), // suggested; the user confirms them
  existing: ExistingBuilding.nullable(),
});
export type Parcel = z.infer<typeof Parcel>;

export const SiteGrade = z.enum(['high-rise', 'low-rise', 'needs-review', 'not-buildable']);
export type SiteGrade = z.infer<typeof SiteGrade>;

export const PlotZoneCoverage = z.object({
  status: z.enum(['single-zone', 'crosses-zones', 'outside', 'unavailable']),
  zones: z.array(z.string()),
  accuracy: z.string().nullable(),
});
export type PlotZoneCoverage = z.infer<typeof PlotZoneCoverage>;

export const RegimeScreen = z.object({ id: RegimeId, name: z.string(), eligible: z.boolean(), reason: z.string(), gfaCapM2: z.number().nullable() });

/** How sure we are the ground is open: 'osm-tagged' when OSM maps it as a car park, construction site or
 * vacant land; 'unmapped' when OSM simply shows no building (it may be missing one); 'built' when a building stands. */
export const GroundEvidence = z.enum(['osm-tagged', 'unmapped', 'built']);
export type GroundEvidence = z.infer<typeof GroundEvidence>;

export const SiteScreen = z.object({
  grade: SiteGrade,
  groundEvidence: GroundEvidence,
  reason: z.string(),
  zone: z.string().nullable(),
  zoneCoverage: PlotZoneCoverage,
  plotAreaM2: z.number(),
  road: z.object({ widestM: z.number(), frontageM: z.number() }).nullable(), // frontage on the widest road
  bestRegime: RegimeId.nullable(),
  maxFloorAreaM2: z.number().nullable(),
  existingFloorAreaM2: z.number().nullable(),
  upsideM2: z.number().nullable(), // floor area the rules allow beyond what stands today
  regimes: z.array(RegimeScreen),
  rulesetHash: z.string().nullable(),
});
export type SiteScreen = z.infer<typeof SiteScreen>;

export const Site = z.object({ parcel: Parcel, screen: SiteScreen });
export type Site = z.infer<typeof Site>;

export const SiteValidation = z.object({
  buildingContext: z.enum(['checked', 'no-snapshot', 'unavailable']),
  snapshotId: z.string().nullable(),
  snapshotFetchedAt: z.string().datetime().nullable(),
  excludedBuildingConflicts: z.number().int().nonnegative(),
});
export type SiteValidation = z.infer<typeof SiteValidation>;

/** A screened map view: the sites, best first, and the source they came from. */
export const SiteList = z.object({ source: ParcelSourceInfo, sites: z.array(Site), validation: SiteValidation, truncated: z.boolean() });
export type SiteList = z.infer<typeof SiteList>;
