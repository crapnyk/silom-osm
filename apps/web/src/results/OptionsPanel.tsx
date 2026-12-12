// Compare the engine's design options for one plot. The builder can cap the height they want; every
// option is then re-run by the API within that cap and the rules. Figures are all the engine's.
import { useState } from 'react';
import type { DesignResult, Frontage, LonLat, Scheme } from '@massing/contracts';
import { ArrowDownWideNarrow, Layers, Sparkles, TrendingUp, Trees } from 'lucide-react';
import { Badge, Card, Chip, ChipCount, cn, Segmented, Slider, Spinner } from '../ui';
import { OptionsChart } from './OptionsChart';
import { PlanDrawing } from './PlanDrawing';
import { isCustom, isLibraryShape } from './form-series';

type OptionSort = 'floor-area' | 'height-low' | 'open-ground';
const SORTS = [
  { value: 'floor-area' as const, label: 'Floor area', icon: <ArrowDownWideNarrow /> },
  { value: 'height-low' as const, label: 'Lowest', icon: <Layers /> },
  { value: 'open-ground' as const, label: 'Open ground', icon: <Trees /> },
];
/** best: the trade-offs; shapes: each library shape's own option, once; all: everything explored. */
type OptionScope = 'best' | 'shapes' | 'all';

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
/** A library shape at its own size and position: one card per shape. */
const isShapeBase = (s: Scheme) => isLibraryShape(s.generator) && s.variant.base;

function Figure({ value, unit }: { value: string; unit: string }) {
  return <span className="min-w-0"><span className="block text-[17px] font-extrabold tracking-[-0.03em] tabular-nums text-ink">{value}</span><span className="eyebrow text-[9.5px] text-zinc-500">{unit}</span></span>;
}

function OptionCard({ scheme, regimeName, recommended, plot, frontages, active, onSelect }:
  { scheme: Scheme; regimeName: string; recommended: boolean; plot: LonLat[]; frontages: Frontage[]; active: boolean; onSelect: (id: string) => void }) {
  return (
    <button onClick={() => onSelect(scheme.id)} aria-pressed={active}
      className={cn('grid w-full grid-cols-[88px_1fr] gap-4 rounded-2xl border-2 bg-white p-3.5 text-left transition-all',
        active ? 'border-ink shadow-[6px_6px_0_0] shadow-brand-600' : 'border-zinc-900/10 hover:border-zinc-900/40 hover:-translate-y-0.5')}>
      <PlanDrawing plot={plot} frontages={frontages} scheme={scheme} />
      <span className="grid min-w-0 content-start gap-2">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-extrabold tracking-[-0.03em]">{scheme.name}</span>
            <span className="eyebrow mt-0.5 block text-[9.5px] leading-snug text-zinc-500">{regimeName}</span>
            {scheme.variant.label && <span className="mt-0.5 block text-[11px] leading-snug text-zinc-600">{scheme.variant.label}</span>}
          </span>
          {recommended ? <Badge tone="info"><Sparkles className="size-3" />Most area</Badge>
            : scheme.tradeOff ? <Badge tone="neutral"><TrendingUp className="size-3" />Best for its height</Badge> : null}
        </span>
        <span className="block">
          <span className="display block text-[34px] tabular-nums">{n(scheme.gfaM2)}<span className="ml-1 text-sm font-bold tracking-normal text-zinc-400">m² floor area</span></span>
        </span>
        <span className="grid grid-cols-3 gap-2">
          <Figure value={String(scheme.floors.length)} unit="floors" />
          <Figure value={`${scheme.heightM.toFixed(0)} m`} unit="tall" />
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
  const [scope, setScope] = useState<OptionScope>('best');
  const eligible = result.regimes.filter((r) => r.eligible);
  const [regimes, setRegimes] = useState<string[]>(eligible.map((r) => r.id));
  const regimeName = new Map(result.regimes.map((r) => [r.id, r.name]));
  const inClass = result.schemes.filter((s) => regimes.includes(s.regime));
  const shown = inClass
    .filter((s) => s.id === activeId || (scope === 'all' ? true : scope === 'shapes' ? isShapeBase(s) : s.tradeOff || !s.pass || isCustom(s.generator)))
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

      <Card title={`${inClass.filter((s) => s.floors.length).length} buildings fit this plot`}
        actions={<span className="text-[11px] text-zinc-500">hover a dot · click to view</span>}>
        <OptionsChart schemes={inClass} activeId={activeId} onSelect={onSelect} />
      </Card>

      <div className="grid gap-2.5">
        <Segmented label="Which options to list" value={scope} onChange={setScope} options={[
          { value: 'best', label: `Best for their height · ${inClass.filter((s) => s.tradeOff).length}` },
          ...(inClass.some(isShapeBase) ? [{ value: 'shapes' as const, label: `Shapes · ${inClass.filter(isShapeBase).length}` }] : []),
          { value: 'all', label: `All · ${inClass.length}` },
        ]} />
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
