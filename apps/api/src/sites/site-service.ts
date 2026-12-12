// Candidate sites for a map view: parcels from the ParcelSource, each graded by the
// SiteScreener against the packs in force, best first.
import { SiteGrade, type BBox, type Parcel, type Program, type RulePack, type Site, type SiteList, type SiteValidation } from '@massing/contracts';
import type { ProgramCatalog } from '@massing/engine';
import type { RuleSource } from '@massing/rules';
import type { ParcelSource, SiteScreener } from '@massing/site';
import { ConflictError, NotFoundError, ServiceUnavailableError, UnprocessableError } from '../http/errors.js';
import { mapLimit } from '../lib/map-limit.js';
import type { BuildingConflictCheck } from './live-building-checker.js';
import type { PlotZoneCoverage as ResolvedPlotZoneCoverage, ZoneResolver } from '../zones/zone-resolver.js';

export interface SiteServiceDeps {
  parcels: ParcelSource;
  zones: ZoneResolver;
  rules: RuleSource;
  programs: ProgramCatalog;
  screener: SiteScreener;
  maxSites: number; // per request
  zoneConcurrency: number; // zone lookups in flight at once
  buildingChecker?: { check(parcels: Parcel[]): Promise<BuildingConflictCheck | null> };
}

const gradeRank = (g: SiteGrade) => SiteGrade.options.indexOf(g);
// Ground OSM maps as open (car park, construction, vacant) first: "no building mapped" may be a missing building.
const evidenceRank = (s: Site) => (s.screen.groundEvidence === 'unmapped' ? 1 : 0);
const byBest = (a: Site, b: Site) =>
  evidenceRank(a) - evidenceRank(b)
  || gradeRank(a.screen.grade) - gradeRank(b.screen.grade)
  || (b.screen.upsideM2 ?? b.screen.maxFloorAreaM2 ?? 0) - (a.screen.upsideM2 ?? a.screen.maxFloorAreaM2 ?? 0);

export class SiteService {
  constructor(private readonly deps: SiteServiceDeps) {}

  async list(bbox: BBox, buildingType: string): Promise<SiteList> {
    const { parcels, maxSites, zoneConcurrency } = this.deps;
    const program = this.program(buildingType);
    const found = await parcels.inBounds(bbox);
    const candidates = found.slice(0, maxSites);
    const buildingCheck = await this.deps.buildingChecker?.check(candidates) ?? null;
    const conflicts = buildingCheck?.conflicts ?? new Set<string>();
    const validation: SiteValidation = {
      buildingContext: !this.deps.buildingChecker ? 'unavailable' : buildingCheck ? 'checked' : 'no-snapshot',
      snapshotId: buildingCheck?.snapshotId ?? null,
      snapshotFetchedAt: buildingCheck?.snapshotFetchedAt ?? null,
      excludedBuildingConflicts: conflicts.size,
    };
    const packs = await this.deps.rules.load();
    const screenedCandidates = candidates.filter((p) => !conflicts.has(p.id));
    const zoneCoverages = await this.deps.zones.zoneForPlots(screenedCandidates.map((p) => p.outline));
    const candidatesWithZones = screenedCandidates.map((parcel, index) => ({ parcel, coverage: zoneCoverages[index] }));
    const sites = await mapLimit(candidatesWithZones, zoneConcurrency, async ({ parcel, coverage }) =>
      this.screen(parcel, buildingType, program, packs, coverage));
    return { source: parcels.info, sites: sites.sort(byBest), validation, truncated: found.length > maxSites };
  }

  async get(id: string, buildingType: string): Promise<Site> {
    const program = this.program(buildingType);
    const parcel = await this.deps.parcels.get(id);
    if (!parcel) throw new NotFoundError('No parcel with this id.');
    const buildingCheck = await this.deps.buildingChecker?.check([parcel]);
    if (this.deps.buildingChecker && !buildingCheck) throw new ServiceUnavailableError('No active building snapshot is available to validate this candidate.');
    if (buildingCheck?.conflicts.has(parcel.id)) throw new ConflictError('This candidate overlaps a building in the active context snapshot.');
    const coverage = await this.deps.zones.zoneForPlot(parcel.outline);
    return this.screen(parcel, buildingType, program, await this.deps.rules.load(), coverage);
  }

  private program(buildingType: string): Program {
    const program = this.deps.programs.resolve(buildingType);
    if (!program) throw new UnprocessableError(`Unknown building type "${buildingType}".`, 'unknown-building-type');
    return program;
  }

  private screen(parcel: Parcel, buildingType: string, program: Program, packs: RulePack[], coverage: ResolvedPlotZoneCoverage): Site {
    const zone = coverage.coveringZone?.code ?? null;
    const accuracies = [...new Set(coverage.zones.map((z) => z.accuracy).filter((x): x is string => x !== null))];
    return {
      parcel,
      screen: this.deps.screener.screen(parcel, {
        zone, buildingType, program, packs,
        zoneCoverage: { status: coverage.status, zones: coverage.zones.map((z) => z.code), accuracy: accuracies.length === 1 ? accuracies[0] : accuracies.length ? 'mixed' : null },
      }),
    };
  }
}
