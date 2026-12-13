// Adjusts the design assumptions. Sliders come from the building type's tweak data; each change re-runs
// the engine behind the API. The height limit lives with the options, where its effect is compared.
import type { Footprint, Program, ProgramEntry } from '@massing/contracts';
import { RotateCcw } from 'lucide-react';
import { Button, Card, Slider } from '../ui';

/** The designer's own settings for a run: assumption overrides, a height limit and a footprint to test. */
export interface Tweaks { program: Partial<Program>; maxHeightM?: number; footprint?: Footprint }

interface TweakPanelProps {
  entry: ProgramEntry | undefined;
  program: Program; // the assumptions the current result used
  tweaks: Tweaks;
  disabled: boolean;
  onChange: (tweaks: Tweaks) => void;
}

export function TweakPanel({ entry, program, tweaks, disabled, onChange }: TweakPanelProps) {
  const changed = Object.keys(tweaks.program).length > 0;
  const fields = entry?.tweaks ?? [];
  return (
    <Card title="Design assumptions" actions={<Button variant="ghost" size="sm" disabled={disabled || !changed} onClick={() => onChange({ ...tweaks, program: {} })}><RotateCcw />Reset</Button>}>
      <div className="grid gap-5">
        <p className="text-[11px] leading-relaxed text-zinc-500">Assumptions, not law. Each change re-runs every option against the rules.</p>
        {fields.map((t) => {
          const value = (tweaks.program[t.field] ?? program[t.field]) as number;
          return (
            <Slider key={t.field} label={t.label} display={t.percent ? `${Math.round(value * 100)}%` : `${value} ${t.unit}`}
              min={t.min} max={t.max} step={t.step} value={value} disabled={disabled} hint={t.help}
              onChange={(v) => onChange({ ...tweaks, program: { ...tweaks.program, [t.field]: v } })} />
          );
        })}
        {fields.length === 0 && <p className="text-xs text-zinc-500">This building use has no adjustable assumptions.</p>}
      </div>
    </Card>
  );
}
