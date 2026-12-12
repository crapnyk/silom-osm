// The roads the plot faces. Suggested frontages arrive with an estimated width and say so;
// editing a width marks it as the user's own figure.
import type { Frontage } from '@massing/contracts';
import { Plus, Route, Trash2 } from 'lucide-react';
import { Badge, Button, Checkbox, Field, inputClass } from '../ui';

const SOURCE_NOTE: Record<Frontage['widthSource'], string> = {
  user: 'Your figure',
  'osm-tag': 'OSM width tag',
  'lanes-estimate': 'From lane count',
  'class-default': 'From road type',
};

interface FrontageEditorProps {
  frontages: Frontage[];
  edgeCount: number;
  disabled: boolean;
  onChange: (frontages: Frontage[]) => void;
}

const parseEdges = (text: string, edgeCount: number) =>
  [...new Set(text.split(/[\s,]+/).filter(Boolean).map(Number))].filter((e) => Number.isInteger(e) && e >= 0 && e < edgeCount);

export function FrontageEditor({ frontages, edgeCount, disabled, onChange }: FrontageEditorProps) {
  const update = (i: number, patch: Partial<Frontage>) => onChange(frontages.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const used = new Set(frontages.flatMap((f) => f.edges));
  const free = Array.from({ length: edgeCount }, (_, e) => e).find((e) => !used.has(e));

  return (
    <div className="grid min-w-0 gap-2.5">
      {frontages.length === 0 && <p className="text-xs text-zinc-500">No road frontage yet. A plot needs at least one road to be buildable.</p>}
      {frontages.map((f, i) => (
        <div className="grid gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs" key={`${i}:${f.edges.join(',')}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-zinc-100 text-zinc-600"><Route className="size-4" /></span>
              <span className="truncate">{f.roadName || 'Unnamed road'}</span>
            </span>
            <Badge tone={f.widthSource === 'user' ? 'success' : 'warning'}>{SOURCE_NOTE[f.widthSource]}</Badge>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Road width (m)">
              <input className={`${inputClass} font-mono`} type="number" min="0" step="0.5" value={Number.isFinite(f.widthM) ? f.widthM : ''} disabled={disabled}
                onChange={(e) => update(i, { widthM: e.target.value === '' ? NaN : Number(e.target.value), widthSource: 'user' })} />
            </Field>
            <Field label="Plot edges">
              <input className={`${inputClass} font-mono`} defaultValue={f.edges.join(', ')} disabled={disabled}
                onBlur={(e) => { const edges = parseEdges(e.target.value, edgeCount); if (edges.length) update(i, { edges }); e.target.value = (edges.length ? edges : f.edges).join(', '); }} />
            </Field>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Checkbox checked={f.connectsToMainRoad} disabled={disabled} onChange={(v) => update(i, { connectsToMainRoad: v })}>Connects to a main road</Checkbox>
            <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onChange(frontages.filter((_, j) => j !== i))}><Trash2 />Remove</Button>
          </div>
        </div>
      ))}
      <Button size="sm" disabled={disabled || free === undefined} className="border-dashed"
        onClick={() => onChange([...frontages, { edges: [free!], widthM: NaN, widthSource: 'user', connectsToMainRoad: false }])}>
        <Plus />Add a road edge
      </Button>
      <p className="text-[11px] text-zinc-400">Edge numbers follow the numbered corners on the map: edge 0 runs from corner 0 to corner 1.</p>
    </div>
  );
}

/** True when every frontage has edges and a positive width. */
export const frontagesComplete = (frontages: Frontage[]) => frontages.every((f) => f.edges.length > 0 && f.widthM > 0);
