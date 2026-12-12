// Step 2: choose a plot, either a screened candidate from the map or one drawn by hand.
import type { BBox, Site, SiteList } from '@massing/contracts';
import { Eraser, MousePointerClick, PenTool, Search } from 'lucide-react';
import { SitePanel } from '../sites/SitePanel';
import type { SiteFilter } from '../sites/site-filter';
import { Alert, Button, Card, Segmented } from '../ui';

export type PlotMode = 'pick' | 'draw';

interface PlotStepProps {
  mode: PlotMode;
  onMode: (m: PlotMode) => void;
  // pick
  list: SiteList | null;
  shown: Site[];
  filter: SiteFilter;
  loading: boolean;
  error: string;
  selectedId: string | null;
  onFilter: (f: SiteFilter) => void;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onShowArea: (b: BBox) => void;
  // draw
  corners: number;
  drawing: boolean;
  onStartDrawing: () => void;
  onFinishDrawing: () => void;
  onClear: () => void;
}

export function PlotStep(p: PlotStepProps) {
  return (
    <div className="grid min-w-0 gap-4">
      <Segmented label="How to choose a plot" value={p.mode} onChange={p.onMode}
        options={[{ value: 'pick', label: 'Find a plot', icon: <Search /> }, { value: 'draw', label: 'Draw a plot', icon: <PenTool /> }]} />
      {p.mode === 'pick' ? (
        <>
          <SitePanel list={p.list} shown={p.shown} filter={p.filter} loading={p.loading} selectedId={p.selectedId}
            onFilter={p.onFilter} onSelect={p.onSelect} onHover={p.onHover} onShowArea={p.onShowArea} />
          {p.error && <Alert tone="danger">{p.error}</Alert>}
        </>
      ) : (
        <Card>
          <div className="grid gap-4">
            <div className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-zinc-100 text-zinc-600"><MousePointerClick className="size-4.5" /></span>
              <p className="text-xs leading-relaxed text-zinc-600">Click the map to place each corner in order, then finish. Corner numbers label the edges: edge 0 runs from corner 0 to corner 1.</p>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-zinc-50 px-3 py-2 text-xs">
              <span className="text-zinc-500">Corners placed</span>
              <span className="font-mono text-sm font-semibold">{p.corners}{p.corners > 0 && p.corners < 3 && <span className="ml-2 font-sans text-[11px] font-normal text-amber-700">at least 3</span>}</span>
            </div>
            <div className="flex gap-2">
              <Button variant="primary" className="flex-1" onClick={p.onStartDrawing} disabled={p.drawing}><PenTool />{p.drawing ? 'Drawing…' : p.corners ? 'Continue' : 'Start drawing'}</Button>
              <Button onClick={p.onFinishDrawing} disabled={!p.drawing || p.corners < 3}>Finish</Button>
              <Button variant="ghost" onClick={p.onClear} disabled={p.corners === 0}><Eraser />Clear</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
