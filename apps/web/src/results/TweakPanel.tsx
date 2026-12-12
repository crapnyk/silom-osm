// Adjusts the selected option's assumptions. Sliders come from the building type's tweak data;
// each change re-runs the engine behind the API.
import type { Program, ProgramEntry } from '@massing/contracts';

export interface Tweaks { program: Partial<Program>; maxHeightM?: number }

interface TweakPanelProps {
  entry: ProgramEntry | undefined;
  program: Program; // the assumptions the current result used
  tweaks: Tweaks;
  ruleHeightM: number; // what the rules allow for the selected option's height class
  minHeightM: number;
  disabled: boolean;
  onChange: (tweaks: Tweaks) => void;
}

export function TweakPanel({ entry, program, tweaks, ruleHeightM, minHeightM, disabled, onChange }: TweakPanelProps) {
  const height = tweaks.maxHeightM ?? ruleHeightM;
  const changed = tweaks.maxHeightM !== undefined || Object.keys(tweaks.program).length > 0;
  return (
    <section className="control-section tweak-panel">
      <div className="section-heading">
        <span className="step-number">5</span>
        <div><h2>Adjust the design</h2><p>Each change re-runs every option against the rules.</p></div>
      </div>
      <label className="slider-field">
        <span>Height limit you choose <b>{Math.round(height)} m</b></span>
        <input type="range" min={Math.ceil(minHeightM)} max={Math.floor(ruleHeightM)} step={1} value={Math.min(height, ruleHeightM)} disabled={disabled}
          onChange={(e) => { const v = Number(e.target.value); onChange({ ...tweaks, maxHeightM: v >= Math.floor(ruleHeightM) ? undefined : v }); }} />
        <small>The rules allow up to {Math.round(ruleHeightM)} m for this height class. Choose lower to limit cost or keep views.</small>
      </label>
      {(entry?.tweaks ?? []).map((t) => {
        const value = (tweaks.program[t.field] ?? program[t.field]) as number;
        const shown = t.percent ? `${Math.round(value * 100)}%` : `${value} ${t.unit}`;
        return (
          <label className="slider-field" key={t.field}>
            <span>{t.label} <b>{shown}</b></span>
            <input type="range" min={t.min} max={t.max} step={t.step} value={value} disabled={disabled}
              onChange={(e) => onChange({ ...tweaks, program: { ...tweaks.program, [t.field]: Number(e.target.value) } })} />
            <small>{t.help}</small>
          </label>
        );
      })}
      <button className="button" disabled={disabled || !changed} onClick={() => onChange({ program: {} })}>Reset to defaults</button>
    </section>
  );
}
