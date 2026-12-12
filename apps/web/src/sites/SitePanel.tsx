// The ranked list of screened sites in the map view. Every figure is from the API's screen.
// First filter: empty ground with road access. Plots that fail it are listed apart, greyed.
import type { BBox, Site, SiteGrade, SiteList } from '@massing/contracts';
import { GRADE_STYLE, OCCUPANCY_WORDS } from './grades';

interface SitePanelProps {
  list: SiteList | null;
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onShowArea: (bounds: BBox) => void; // move the map to where plots exist
}

const m2 = (v: number) => `${Math.round(v).toLocaleString()} m²`;
const m = (v: number) => `${Math.round(v * 10) / 10} m`;

function SiteRow({ site, selected, disabled, onSelect }: { site: Site; selected: boolean; disabled: boolean; onSelect: (id: string) => void }) {
  const { parcel, screen } = site;
  const zoneCoverage = screen.zoneCoverage;
  return (
    <li>
      <button className={selected ? 'site-row selected' : 'site-row'} disabled={disabled} onClick={() => onSelect(parcel.id)}>
        <i style={{ background: GRADE_STYLE[screen.grade].color }} />
        <span>
          <strong>{parcel.label}{screen.groundEvidence === 'unmapped' && <em className="badge-unverified">Unverified</em>}</strong>
          <small>
            {m2(screen.plotAreaM2)} plot
            {screen.road ? ` · ${m(screen.road.frontageM)} frontage on a ${m(screen.road.widestM)} road` : ' · no road frontage'}
          </small>
          {screen.maxFloorAreaM2 !== null && <small>Up to {m2(screen.maxFloorAreaM2)} of floor area</small>}
          <small className="muted">
            {screen.zone ? `Zone ${screen.zone}` : zoneCoverage ? `Zone status: ${zoneCoverage.status}` : 'Zone coverage not available'}
            {zoneCoverage?.accuracy ? ` · ${zoneCoverage.accuracy} boundary` : ''}
          </small>
          <small className={screen.grade === 'high-rise' ? undefined : 'muted'}>{screen.reason}</small>
          <small className="muted">{OCCUPANCY_WORDS[parcel.occupancy]}</small>
        </span>
      </button>
    </li>
  );
}

export function SitePanel({ list, loading, selectedId, onSelect, onShowArea }: SitePanelProps) {
  if (!list) return <p className="input-hint">{loading ? 'Finding empty plots in view…' : 'Move the map to find empty plots.'}</p>;
  const buildable = list.sites.filter((s) => s.screen.grade === 'high-rise' || s.screen.grade === 'low-rise');
  const ruledOut = list.sites.filter((s) => s.screen.grade === 'needs-review' || s.screen.grade === 'not-buildable');
  const validation = list.validation;
  const canSelect = validation?.buildingContext === 'checked';
  const validationNote = !validation
    ? 'API version mismatch: restart the API to enable validated plot selection. You can draw a plot instead.'
    : validation.buildingContext === 'checked'
      ? `Building conflicts checked against OSM snapshot ${validation.snapshotId} (${validation.snapshotFetchedAt?.slice(0, 10)}); ${validation.excludedBuildingConflicts} overlapping candidates excluded.`
      : validation.buildingContext === 'no-snapshot'
        ? 'No active building snapshot is available. Candidate emptiness is unverified; draw and verify a plot instead.'
        : 'Live building validation is unavailable. Candidate emptiness is unverified; draw and verify a plot instead.';
  const counts = (Object.keys(GRADE_STYLE) as SiteGrade[]).map((g) => [g, list.sites.filter((s) => s.screen.grade === g).length] as const);
  return (
    <div className="site-panel">
      {list.source.kind !== 'cadastre' && (
        <p className="source-note"><strong>{list.source.kind === 'mock' ? 'Mock plots.' : 'Estimated plots.'}</strong> {list.source.note}</p>
      )}
      <p className={canSelect ? 'input-hint' : 'source-note'}>{validationNote}</p>
      {list.source.kind === 'mock' && <p className="input-hint">These are approximate open-ground candidates, not legal parcel boundaries. OSM may omit buildings.</p>}
      <div className="grade-legend">
        {counts.map(([g, n]) => <span key={g}><i style={{ background: GRADE_STYLE[g].color }} />{GRADE_STYLE[g].label} · {n}</span>)}
      </div>
      <p className="input-hint">
        {loading ? 'Updating…' : `${buildable.length} candidate plots with road access in view: land OSM maps as open (car park, construction, vacant) first, then most floor area. Plots marked Unverified only lack a mapped building.`}
        {list.truncated && ' Zoom in to see every plot.'}
      </p>
      {!loading && list.sites.length === 0 && (
        <div className="source-note">
          <p>{list.source.coverage
            ? `No ${list.source.kind === 'mock' ? 'mock ' : ''}plots in this view. Plots exist only inside the dashed outline on the map.`
            : 'This plot source has no plots.'}</p>
          {list.source.coverage && <button className="button quiet" onClick={() => onShowArea(list.source.coverage!)}>Back to the plot area</button>}
        </div>
      )}
      <ul className="site-list">
        {buildable.map((s) => <SiteRow key={s.parcel.id} site={s} selected={s.parcel.id === selectedId} disabled={!canSelect} onSelect={onSelect} />)}
      </ul>
      {ruledOut.length > 0 && (
        <details className="ruled-out">
          <summary>{ruledOut.length} ruled out or needing review</summary>
          <ul className="site-list">
            {ruledOut.map((s) => <SiteRow key={s.parcel.id} site={s} selected={s.parcel.id === selectedId} disabled={!canSelect} onSelect={onSelect} />)}
          </ul>
        </details>
      )}
      {list.source.licence && <p className="input-hint">{list.source.licence}</p>}
    </div>
  );
}
