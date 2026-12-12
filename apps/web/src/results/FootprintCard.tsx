// Test your own design: draw a ground-floor shape on the map and the engine adds it as two options, kept as drawn
// and fitted to the rules. Presentation and input only; the area and the verdict come from the engine's result.
import type { DesignResult } from '@massing/contracts';
import { PenTool, Trash2 } from 'lucide-react';
import { Badge, Button, Card } from '../ui';

interface FootprintCardProps {
  result: DesignResult;
  drawing: boolean;
  corners: number; // placed so far while drawing
  hasFootprint: boolean; // a finished footprint is part of the current run
  running: boolean;
  onStart: () => void;
  onFinish: () => void;
  onCancel: () => void;
  onRemove: () => void;
}

const n = (v: number) => Math.round(v).toLocaleString();

export function FootprintCard({ result, drawing, corners, hasFootprint, running, onStart, onFinish, onCancel, onRemove }: FootprintCardProps) {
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
      {drawing ? (
        <div className="grid gap-3">
          <p className="text-[13px] leading-relaxed text-zinc-600">
            Click the map to place the corners of your ground floor. <span className="font-mono">{corners}</span> placed.
          </p>
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" onClick={onFinish} disabled={corners < 3}>Test this footprint</Button>
            <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      ) : hasFootprint ? (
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
            <Button className="flex-1" onClick={onStart} disabled={running}><PenTool />Draw again</Button>
            <Button variant="ghost" onClick={onRemove} disabled={running}><Trash2 />Remove</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-[13px] leading-relaxed text-zinc-600">
            Have a shape in mind? Draw its ground floor on the plot to see how tall it can rise, how much floor area it gives, and which rules it meets.
          </p>
          <Button onClick={onStart} disabled={running}><PenTool />Draw a footprint</Button>
        </div>
      )}
    </Card>
  );
}
