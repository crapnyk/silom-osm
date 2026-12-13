// Test your own design: place one or more shapes on the map (a polygon, rectangle, circle, ellipse or regular
// polygon) and the engine adds them as two options, kept as drawn and fitted to the rules. Presentation and input
// only; the outline, the area and the verdict come from the API.
import type { DesignResult, FootprintShapeKind } from '@massing/contracts';
import { Circle, Ellipse, Hexagon, Pentagon, PenTool, RectangleHorizontal, Trash2, Undo2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FootprintDraft } from '../design/useFootprintDraft';
import { Badge, Button, Card, Chip } from '../ui';

interface FootprintCardProps {
  result: DesignResult;
  draft: FootprintDraft;
  drawing: boolean;
  hasFootprint: boolean; // a finished footprint is part of the current run
  running: boolean;
  onStart: () => void;
  onFinish: () => void;
  onCancel: () => void;
  onRemove: () => void;
}

/** Each tool: its name, icon, and what each click places (a polygon takes corners until it is closed). */
const TOOLS: Record<FootprintShapeKind, { label: string; icon: ReactNode; steps: string[] }> = {
  polygon: { label: 'Polygon', icon: <Pentagon />, steps: ['Click each corner, then close the shape'] },
  rectangle: { label: 'Rectangle', icon: <RectangleHorizontal />, steps: ['Click one end of a side', 'Click the other end of that side', 'Click how deep it is'] },
  circle: { label: 'Circle', icon: <Circle />, steps: ['Click the centre', 'Click a point on the edge'] },
  ellipse: { label: 'Ellipse', icon: <Ellipse />, steps: ['Click the centre', 'Click the end of the long side', 'Click how wide it is'] },
  regular: { label: 'Regular', icon: <Hexagon />, steps: ['Click the centre', 'Click one corner'] },
};
const SIDES = [3, 4, 5, 6, 8, 10, 12];

const n = (v: number) => Math.round(v).toLocaleString();
const shapeName = (kind: FootprintShapeKind, sides?: number) => (kind === 'regular' ? `${sides}-sided` : TOOLS[kind].label);

function Drawing({ draft, onFinish, onCancel }: { draft: FootprintDraft; onFinish: () => void; onCancel: () => void }) {
  const { tool, clicks, shapes, preview } = draft;
  const steps = TOOLS[tool].steps;
  const hint = draft.full ? 'That is as many shapes as one footprint takes.' : steps[Math.min(clicks.length, steps.length - 1)];
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Shape tool">
        {(Object.keys(TOOLS) as FootprintShapeKind[]).map((k) => (
          <Chip key={k} on={tool === k} onClick={() => draft.setTool(k)}>
            <span className="[&_svg]:size-3.5">{TOOLS[k].icon}</span>{TOOLS[k].label}
          </Chip>
        ))}
      </div>
      {tool === 'regular' && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
          Sides
          {SIDES.map((s) => <Chip key={s} on={draft.sides === s} onClick={() => draft.setSides(s)}>{s}</Chip>)}
        </div>
      )}
      <p className="text-[13px] leading-relaxed text-zinc-600" aria-live="polite">
        {draft.pending ? 'Building the shape…' : hint}
        {tool !== 'polygon' && !draft.full && <> · <span className="font-mono">{clicks.length}/{steps.length}</span></>}
        {tool === 'polygon' && clicks.length > 0 && <> · <span className="font-mono">{clicks.length}</span> placed</>}
      </p>
      {draft.error && <p className="text-[13px] text-red-700">{draft.error}</p>}
      {shapes.length > 0 && (
        <ul className="grid gap-1 text-[13px]">
          {shapes.map((s, i) => (
            <li key={i} className="flex items-center justify-between rounded-md bg-zinc-50 px-2 py-1">
              <span>{i + 1}. {shapeName(s.kind, s.kind === 'regular' ? s.sides : undefined)}</span>
              <button type="button" className="text-zinc-400 hover:text-zinc-900" aria-label={`Remove shape ${i + 1}`} onClick={() => draft.removeShape(i)} disabled={draft.pending}><X className="size-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      {preview && (
        <p className="text-[13px] text-zinc-600">
          Footprint <b className="font-mono">{n(preview.areaM2)} m²</b>{preview.parts > 1 && <>, in {preview.parts} separate parts</>}
          {shapes.length > 1 && preview.parts === 1 && <>, the shapes joined into one</>}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {tool === 'polygon' && <Button onClick={draft.closePolygon} disabled={clicks.length < 3 || draft.pending}>Close shape</Button>}
        <Button variant="ghost" onClick={draft.undo} disabled={(!clicks.length && !shapes.length) || draft.pending}><Undo2 />Undo</Button>
      </div>
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" onClick={onFinish} disabled={!shapes.length || draft.pending || clicks.length > 0}>Test this footprint</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export function FootprintCard({ result, draft, drawing, hasFootprint, running, onStart, onFinish, onCancel, onRemove }: FootprintCardProps) {
  const drawn = result.schemes.filter((s) => s.generator.id === 'custom-as-drawn');
  // the height class where the footprint gives the most as drawn, and its fitted twin there
  const best = [...drawn].filter((s) => s.floors.length).sort((a, b) => Number(b.pass) - Number(a.pass) || b.gfaM2 - a.gfaM2)[0];
  const fitted = best && result.schemes.find((s) => s.generator.id === 'custom-fitted' && s.regime === best.regime);
  const verdict = drawn.length ? (drawn.some((s) => s.pass) ? 'pass' : 'fail') : null;

  return (
    <Card title="Test your own footprint"
      actions={hasFootprint && verdict && !drawing
        ? <Badge tone={verdict === 'pass' ? 'success' : 'warning'}>{verdict === 'pass' ? 'Within the rules as drawn' : 'Breaks a rule as drawn'}</Badge>
        : null}>
      {drawing ? <Drawing draft={draft} onFinish={onFinish} onCancel={onCancel} /> : hasFootprint ? (
        <div className="grid gap-3">
          <p className="text-[13px] leading-relaxed text-zinc-600">
            {drawn.length
              ? best
                ? <>Your {n(best.footprintM2)} m² footprint rises <b>as drawn</b> to {best.heightM.toFixed(1)} m ({best.floors.length} floors, {n(best.gfaM2)} m²) before the height rules reach it.
                  {fitted && fitted.gfaM2 > best.gfaM2 + 1 && <> <b>Fitted</b>, stepping back where they do, it reaches {fitted.heightM.toFixed(1)} m and {n(fitted.gfaM2)} m².</>}</>
                : <>No floor of your footprint fits as drawn.</>
              : running ? 'Testing your footprint…' : 'No height class this plot allows takes your footprint.'}
          </p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={onStart} disabled={running}><PenTool />Edit shapes</Button>
            <Button variant="ghost" onClick={onRemove} disabled={running}><Trash2 />Remove</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-[13px] leading-relaxed text-zinc-600">
            Have a shape in mind? Place its ground floor on the plot: corners, a rectangle, a circle, an ellipse or a regular polygon, or several joined. See how tall it can rise, how much floor area it gives, and which rules it meets.
          </p>
          <Button onClick={onStart} disabled={running}><PenTool />Draw a footprint</Button>
        </div>
      )}
    </Card>
  );
}
