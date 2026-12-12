// Compare the engine's design options for one plot. The builder can cap the height they want; every
// option is then re-run by the API within that cap and the rules. Figures are all the engine's.
import { useState } from 'react';
import type { DesignResult, Frontage, LonLat, Scheme } from '@massing/contracts';
import { ArrowDownWideNarrow, Layers, Sparkles, Trees } from 'lucide-react';
import { Badge, Card, Chip, ChipCount, cn, Segmented, Slider, Spinner } from '../ui';
import { PlanDrawing } from './PlanDrawing';

type OptionSort = 'floor-area' | 'height-low' | 'open-ground';
const SORTS = [
  { value: 'floor-area' as const, label: 'Floor area', icon: <ArrowDownWideNarrow /> },
  { value: 'height-low' as const, label: 'Lowest', icon: <Layers /> },
  { value: 'open-ground' as const, label: 'Open ground', icon: <Trees /> },
];
const sortKey: Record<OptionSort, (s: Scheme) => number> = {
  'floor-area': (s) => -s.gfaM2,
  'height-low': (s) => s.heightM,
  'open-ground': (s) => -s.openSpaceRatio,
};

interface OptionsPanelProps {
  result: DesignResult;
  plot: LonLat[];
  frontages: Frontage[];
  activeId: string | null;
  running: boolean;
  heightLimitM: number | undefined; // the builder's own cap, undefined = whatever the rules allow
  ruleHeightM: number; // the tallest the rules (or model ceiling) allow on this plot
  minHeightM: number;
  onHeightLimit: (m: number | undefined) => void;
  onSelect: (id: string) => void;
}

const n = (v: number) => Math.round(v).toLocaleString();

function Figure({ value, unit }: { value: string; unit: string }) {
  return <span className="min-w-0"><span className="block font-mono text-[15px] font-semibold tracking-tight tabular-nums text-zinc-900">{value}</span><span className="text-[11px] text-zinc-500">{unit}</span></span>;
}

function OptionCard({ scheme, regimeName, recommended, plot, frontages, active, onSelect }:
  { scheme: Scheme; regimeName: string; recommended: boolean; plot: LonLat[]; frontages: Frontage[]; active: boolean; onSelect: (id: string) => void }) {
  return (
    <button onClick={() => onSelect(scheme.id)} aria-pressed={active}
      className={cn('grid w-full grid-cols-[88px_1fr] gap-3.5 rounded-xl border bg-white p-3 text-left transition-all',
        active ? 'border-zinc-900 ring-4 ring-zinc-900/5' : 'border-zinc-200 hover:border-zinc-300 hover:shadow-[var(--shadow-float)]')}>
      <PlanDrawing plot={plot} frontages={frontages} scheme={scheme} />
      <span className="grid min-w-0 content-start gap-2">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold tracking-tight">{scheme.name}</span>
            <span className="block truncate text-[11px] text-zinc-500">{regimeName}</span>
          </span>
          {recommended && <Badge tone="info"><Sparkles className="size-3" />Most area</Badge>}
        </span>
        <span className="grid grid-cols-4 gap-2">
          <Figure value={String(scheme.floors.length)} unit="floors" />
          <Figure value={`${scheme.heightM.toFixed(0)} m`} unit="tall" />
          <Figure value={n(scheme.gfaM2)} unit="m² GFA" />
          <Figure value={scheme.units !== null ? n(scheme.units) : '—'} unit="units" />
        </span>
        <span className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-2 text-[11px] text-zinc-500">
          <span className="font-mono">FAR {scheme.far.toFixed(2)} · {Math.round(scheme.openSpaceRatio * 100)}% open</span>
          <Badge tone={scheme.pass ? 'success' : 'danger'}>{scheme.pass ? 'Within the rules' : 'Fails a check'}</Badge>
        </span>
      </span>
    </button>
  );
}

export function OptionsPanel({ result, plot, frontages, activeId, running, heightLimitM, ruleHeightM, minHeightM, onHeightLimit, onSelect }: OptionsPanelProps) {
  const [sort, setSort] = useState<OptionSort>('floor-area');
  const eligible = result.regimes.filter((r) => r.eligible);
  const [regimes, setRegimes] = useState<string[]>(eligible.map((r) => r.id));
  const regimeName = new Map(result.regimes.map((r) => [r.id, r.name]));
  const shown = result.schemes
    .filter((s) => regimes.includes(s.regime))
    .sort((a, b) => Number(b.pass) - Number(a.pass) || sortKey[sort](a) - sortKey[sort](b));
  const height = heightLimitM ?? ruleHeightM;
  const max = Math.floor(ruleHeightM), min = Math.ceil(minHeightM);

  return (
    <div className="grid min-w-0 gap-4">
      <Card title="Your height limit" actions={running ? <Spinner label="Re-running" /> : heightLimitM !== undefined
        ? <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => onHeightLimit(undefined)}>Reset</button> : <Badge>Rules maximum</Badge>}>
        <Slider label="Build no taller than" display={`${Math.round(height)} m`} min={min} max={max} step={1} value={Math.min(height, max)}
          onChange={(v) => onHeightLimit(v >= max ? undefined : v)}
          hint={<>The rules allow up to <b className="font-mono">{Math.round(ruleHeightM)} m</b> here. Lower it to cut cost or keep views; every option stays within the rules.</>} />
      </Card>

      <div className="grid gap-2.5">
        <div className="flex flex-wrap gap-1.5" aria-label="Height class">
          {eligible.map((r) => (
            <Chip key={r.id} on={regimes.includes(r.id)} onClick={() => setRegimes(regimes.includes(r.id) ? regimes.filter((x) => x !== r.id) : [...regimes, r.id])}>
              {r.name} <ChipCount>{result.schemes.filter((s) => s.regime === r.id).length}</ChipCount>
            </Chip>
          ))}
        </div>
        <Segmented label="Sort options" value={sort} options={SORTS} onChange={setSort} />
      </div>

      <div className={cn('grid min-w-0 gap-2.5 transition-opacity', running && 'opacity-60')}>
        {shown.map((s) => (
          <OptionCard key={s.id} scheme={s} regimeName={regimeName.get(s.regime) ?? s.regime} recommended={result.recommended === s.id}
            plot={plot} frontages={frontages} active={s.id === activeId} onSelect={onSelect} />
        ))}
      </div>
      {result.schemes.length === 0 && <p className="text-xs text-zinc-500">No building fits the rules with these inputs. Try a higher height limit.</p>}
      {result.regimes.filter((r) => !r.eligible).map((r) => <p key={r.id} className="text-xs text-zinc-500"><b className="text-zinc-700">{r.name} is not allowed here:</b> {r.reason}.</p>)}
    </div>
  );
}
