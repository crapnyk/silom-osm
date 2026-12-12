// Map overlay: show the legal envelope or the selected option in 3D.
import type { DesignResult } from '@massing/contracts';

export type View3d = 'envelope' | 'option';

export function ViewSwitch({ result, optionId, view, onChange }: { result: DesignResult; optionId: string | null; view: View3d; onChange: (view: View3d) => void }) {
  const regime = result.regimes.find((r) => r.id === result.selectedRegime);
  const option = result.schemes.find((s) => s.id === optionId);
  const hint = view === 'envelope'
    ? regime ? `Everything the rules allow (${regime.name}), up to ${regime.envelopeHeightM.toFixed(0)} m` : 'No eligible height class'
    : option ? `${option.floors.length} floors · ${option.heightM.toFixed(1)} m · ${Math.round(option.gfaM2).toLocaleString()} m²` : 'Pick an option';
  return (
    <div className="view-switch" role="group" aria-label="3D view">
      <div className="button-row">
        <button className={view === 'option' ? 'button primary' : 'button'} aria-pressed={view === 'option'} disabled={!option} onClick={() => onChange('option')}>
          {option ? option.name : 'Option'}
        </button>
        <button className={view === 'envelope' ? 'button primary' : 'button'} aria-pressed={view === 'envelope'} onClick={() => onChange('envelope')}>Legal envelope</button>
      </div>
      <small>{hint}</small>
    </div>
  );
}
