// The list of screened plots in the map view, with filters. Every figure is from the API's screen.
import type { BBox, Site, SiteGrade, SiteList } from '@massing/contracts';
import { ArrowRight, Building2, MapPinned, Ruler, SearchX } from 'lucide-react';
import { Alert, Badge, Button, Checkbox, Chip, ChipCount, cn, EmptyState, Spinner } from '../ui';
import { GRADE_STYLE, OCCUPANCY_WORDS } from './grades';
import { SORT_LABELS, type SiteFilter, type SiteSort } from './site-filter';

interface SitePanelProps {
  list: SiteList | null;
  shown: Site[]; // the list after filters, in display order
  filter: SiteFilter;
  loading: boolean;
  selectedId: string | null;
  onFilter: (f: SiteFilter) => void;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onShowArea: (bounds: BBox) => void;
}

const m2 = (v: number) => `${Math.round(v).toLocaleString()} m²`;
const GRADES = Object.keys(GRADE_STYLE) as SiteGrade[];

function SiteRow({ site, selected, disabled, onSelect, onHover }: { site: Site; selected: boolean; disabled: boolean; onSelect: (id: string) => void; onHover: (id: string | null) => void }) {
  const { parcel, screen } = site;
  const style = GRADE_STYLE[screen.grade];
  return (
    <li>
      <button disabled={disabled} onClick={() => onSelect(parcel.id)}
        onMouseEnter={() => onHover(parcel.id)} onMouseLeave={() => onHover(null)} onFocus={() => onHover(parcel.id)} onBlur={() => onHover(null)}
        className={cn('group flex w-full items-stretch overflow-hidden rounded-xl border bg-white text-left transition-all disabled:opacity-60',
          selected ? 'border-zinc-900 ring-4 ring-zinc-900/5' : 'border-zinc-200 hover:border-zinc-300 hover:shadow-[var(--shadow-float)]')}>
        <span className="w-1 shrink-0" style={{ background: style.color }} />
        <span className="grid min-w-0 flex-1 gap-1.5 px-3.5 py-3">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-[13px] font-semibold tracking-tight">{parcel.label}</span>
            {screen.groundEvidence === 'unmapped' ? <Badge tone="warning" dashed>Unverified</Badge> : <ArrowRight className="size-4 shrink-0 text-zinc-300 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-500" />}
          </span>
          <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1"><Building2 className="size-3.5 text-zinc-400" /><b className="font-mono font-semibold text-zinc-900">{screen.maxFloorAreaM2 !== null ? m2(screen.maxFloorAreaM2) : '—'}</b></span>
            <span className="inline-flex items-center gap-1"><MapPinned className="size-3.5 text-zinc-400" /><b className="font-mono font-medium text-zinc-700">{m2(screen.plotAreaM2)}</b></span>
            <span className="inline-flex items-center gap-1"><Ruler className="size-3.5 text-zinc-400" /><b className="font-mono font-medium text-zinc-700">{screen.road ? `${Math.round(screen.road.widestM * 10) / 10} m` : 'no road'}</b></span>
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: style.color }}><i className="size-1.5 rounded-full" style={{ background: style.color }} />{style.label}</span>
            <span>{OCCUPANCY_WORDS[parcel.occupancy]}</span>
          </span>
          {screen.grade !== 'high-rise' && <span className="text-[11px] leading-snug text-zinc-400">{screen.reason}</span>}
        </span>
      </button>
    </li>
  );
}

export function SitePanel({ list, shown, filter, loading, selectedId, onFilter, onSelect, onHover, onShowArea }: SitePanelProps) {
  if (!list) return <div className="grid place-items-center py-10">{loading ? <Spinner label="Finding plots in view…" /> : <EmptyState title="Move the map to find plots" />}</div>;
  const canSelect = list.validation?.buildingContext === 'checked';
  const count = (g: SiteGrade) => list.sites.filter((s) => s.screen.grade === g).length;
  const toggleGrade = (g: SiteGrade) =>
    onFilter({ ...filter, grades: filter.grades.includes(g) ? filter.grades.filter((x) => x !== g) : [...filter.grades, g] });

  return (
    <div className="grid min-w-0 gap-3">
      {!canSelect && (
        <Alert tone="danger" title="Plots cannot be selected right now">
          {list.validation?.buildingContext === 'no-snapshot' ? 'No building snapshot is available' : 'Live building validation is unavailable'}; plot emptiness cannot be checked. Draw a plot instead.
        </Alert>
      )}

      <div className="grid gap-2.5">
        <div className="flex flex-wrap gap-1.5" aria-label="Filter by grade">
          {GRADES.map((g) => (
            <Chip key={g} on={filter.grades.includes(g)} swatch={GRADE_STYLE[g].color} onClick={() => toggleGrade(g)}>
              {GRADE_STYLE[g].label} <ChipCount>{count(g)}</ChipCount>
            </Chip>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Checkbox checked={filter.verifiedOnly} onChange={(v) => onFilter({ ...filter, verifiedOnly: v })}>Verified open land only</Checkbox>
          <select aria-label="Sort plots" value={filter.sort} onChange={(e) => onFilter({ ...filter, sort: e.target.value as SiteSort })}
            className="h-8 rounded-lg border border-zinc-200 bg-white pl-2.5 pr-7 text-xs font-medium shadow-xs hover:border-zinc-300 focus:outline-none">
            {(Object.keys(SORT_LABELS) as SiteSort[]).map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span><b className="font-mono font-semibold text-zinc-900">{shown.length}</b> of {list.sites.length} plots in view{list.truncated && ' · zoom in for all'}</span>
        {loading && <Spinner label="Updating" />}
      </div>

      {list.sites.length === 0 && !loading ? (
        <EmptyState title="No plots in this view" icon={<MapPinned className="size-5" />}
          action={list.source.coverage && <Button variant="primary" size="sm" onClick={() => onShowArea(list.source.coverage!)}>Go to the plot area</Button>}>
          Plots exist only inside the dashed outline on the map.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState title="No plots match these filters" icon={<SearchX className="size-5" />} />
      ) : (
        <ul className="grid min-w-0 gap-2">
          {shown.map((s) => <SiteRow key={s.parcel.id} site={s} selected={s.parcel.id === selectedId} disabled={!canSelect} onSelect={onSelect} onHover={onHover} />)}
        </ul>
      )}
      <p className="text-[11px] leading-relaxed text-zinc-400">
        {list.source.kind === 'mock' && 'Demo plots: approximate open ground from OpenStreetMap, not legal parcel boundaries. '}
        Unverified means OSM shows no building but does not tag the land as open; check on site. {list.source.licence}
      </p>
    </div>
  );
}
