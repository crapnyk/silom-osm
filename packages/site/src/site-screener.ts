// Grades one parcel against the rules: high-rise possible, low-rise only, or not buildable,
// with the reason in plain words and the floor area the rules allow. No geometry beyond the
// plot itself, so a whole map view can be screened in one request.
import type { GroundEvidence, Occupancy, Parcel, PlotZoneCoverage, Program, RulePack, SiteScreen } from '@massing/contracts';
import type { DesignEngine } from '@massing/engine';
import { makeFrame, signedArea, toLocal } from '@massing/geometry';
import { fmt, type PackSelection } from '@massing/rules';

export interface ScreenContext {
  zone: string | null;
  zoneCoverage?: PlotZoneCoverage;
  buildingType: string;
  program: Program;
  packs: RulePack[];
  selection?: PackSelection;
}

const EVIDENCE: Record<Occupancy, GroundEvidence> = {
  'vacant-land': 'osm-tagged', 'surface-parking': 'osm-tagged', construction: 'osm-tagged', 'open-unmapped': 'unmapped', built: 'built',
};

const areaOf =(outline: [number, number][]) => {
  const f = makeFrame(outline);
  return Math.abs(signedArea(outline.map((p) => toLocal(f, p))));
};

export class SiteScreener {
  constructor(private readonly engine: DesignEngine) {}

  screen(parcel: Parcel, ctx: ScreenContext): SiteScreen {
    // empty ground has nothing to demolish; a built plot's floor area is known only when OSM gives floors
    const existing = parcel.occupancy !== 'built' ? 0 : parcel.existing?.floors ? parcel.existing.footprintM2 * parcel.existing.floors : null;
    const zoneCoverage = ctx.zoneCoverage ?? {
      status: ctx.zone ? 'single-zone' : 'outside',
      zones: ctx.zone ? [ctx.zone] : [],
      accuracy: null,
    } satisfies PlotZoneCoverage;
    const base = { groundEvidence: EVIDENCE[parcel.occupancy], zone: ctx.zone, zoneCoverage, existingFloorAreaM2: existing, road: null, regimes: [], bestRegime: null, maxFloorAreaM2: null, upsideM2: null, rulesetHash: null };
    const notBuildable = (reason: string): SiteScreen => ({ ...base, grade: 'not-buildable', reason, plotAreaM2: areaOf(parcel.outline) });
    const needsReview = (reason: string): SiteScreen => ({ ...base, zone: null, grade: 'needs-review', reason, plotAreaM2: areaOf(parcel.outline) });

    if (zoneCoverage.status === 'outside') return notBuildable('Outside every mapped planning zone');
    if (zoneCoverage.status === 'crosses-zones') return needsReview(`Plot crosses mapped planning zones (${zoneCoverage.zones.join(', ')}); confirm the legal boundary before assessing.`);
    if (zoneCoverage.status === 'unavailable') return needsReview('Whole-plot zone coverage could not be verified.');
    if (!ctx.zone) return notBuildable('No single mapped planning zone covers the whole plot');
    const r = this.engine.screen({
      plot: parcel.outline, frontages: parcel.frontages, buildingType: ctx.buildingType, zone: ctx.zone,
      packs: ctx.packs, program: ctx.program, selection: ctx.selection,
    });
    if (!r.ok) return notBuildable(r.error);

    const low = r.regimes.find((g) => g.id === 'low');
    const high = r.regimes.find((g) => g.id === 'high');
    const best = r.regimes.find((g) => g.id === r.best) ?? null;
    const max = best?.gfaCapM2 ?? null;
    const grade = high?.eligible ? 'high-rise' : low?.eligible ? 'low-rise' : 'not-buildable';
    const reason = grade === 'high-rise'
      ? `High-rise allowed, up to ${fmt(max ?? 0)} m² of floor area`
      : grade === 'low-rise'
        ? `Low-rise only: ${high?.reason ?? 'high-rise not assessed'}`
        : `Not buildable: ${low?.reason ?? 'no regime is allowed'}`;
    return {
      ...base, grade, reason, plotAreaM2: r.plotAreaM2, road: r.widestRoadM > 0 ? { widestM: r.widestRoadM, frontageM: r.frontageOnWidestM } : null, regimes: r.regimes, bestRegime: r.best, maxFloorAreaM2: max,
      upsideM2: max !== null && existing !== null ? max - existing : null, rulesetHash: r.rulesetHash,
    };
  }
}
