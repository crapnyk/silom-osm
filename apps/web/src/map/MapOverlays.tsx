// Floating panels over the map: what the colours mean, and what the 3D view is showing.
import type { ReactNode } from 'react';
import type { DesignResult, Scheme } from '@massing/contracts';
import { Box, Layers3 } from 'lucide-react';
import { GRADE_STYLE } from '../sites/grades';
import { Checkbox, cn } from '../ui';

const panel = 'absolute z-10 rounded-xl border border-zinc-200/80 bg-white/90 p-3 text-xs shadow-[var(--shadow-float)] backdrop-blur-md animate-in';

function Row({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return <div className="flex items-center gap-2 text-zinc-600">{swatch}{children}</div>;
}

export function PlotLegend() {
  return (
    <div className={cn(panel, 'bottom-9 left-3 grid min-w-[190px] gap-1.5')} aria-label="Map legend">
      <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Plots</div>
      {(['high-rise', 'low-rise', 'not-buildable'] as const).map((g) => (
        <Row key={g} swatch={<i className="h-2.5 w-3.5 rounded-sm" style={{ background: GRADE_STYLE[g].color }} />}>{GRADE_STYLE[g].label}</Row>
      ))}
      <Row swatch={<i className="h-2.5 w-3.5 rounded-sm border-[1.5px] border-dashed border-zinc-400" />}>Unverified open ground</Row>
      <Row swatch={<i className="h-2.5 w-3.5 rounded-sm border-[1.5px] border-dashed border-zinc-600" />}>Area with plot data</Row>
    </div>
  );
}

export function MassingLegend({ result, scheme, showEnvelope, onToggleEnvelope }:
  { result: DesignResult; scheme: Scheme | null; showEnvelope: boolean; onToggleEnvelope: (on: boolean) => void }) {
  const regime = result.regimes.find((r) => r.id === (scheme?.regime ?? result.selectedRegime));
  return (
    <div className={cn(panel, 'left-3 top-14 grid min-w-[250px] gap-2.5 p-3.5')} aria-label="3D view">
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-lg bg-massing/15 text-massing"><Box className="size-4" /></span>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold tracking-tight text-zinc-900">{scheme?.name ?? 'Legal envelope'}</div>
          {scheme && <div className="font-mono text-[11px] text-zinc-500">{scheme.floors.length} floors · {scheme.heightM.toFixed(0)} m · {Math.round(scheme.gfaM2).toLocaleString()} m²</div>}
        </div>
      </div>
      <div className="grid gap-1.5 border-t border-zinc-100 pt-2.5">
        {scheme && <Row swatch={<i className="h-2.5 w-3.5 rounded-sm bg-massing" />}>Proposed floors</Row>}
        <Checkbox checked={showEnvelope} onChange={onToggleEnvelope}>
          <span className="inline-flex items-center gap-1.5"><Layers3 className="size-3.5 text-envelope" />Legal envelope{regime ? ` · up to ${regime.envelopeHeightM.toFixed(0)} m` : ''}</span>
        </Checkbox>
      </div>
    </div>
  );
}
