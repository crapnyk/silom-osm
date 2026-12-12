import type { DesignResult } from '@massing/contracts';
import type { MassingView } from '../map/massing';

export function ViewSwitch({ result, view, onChange }: { result: DesignResult; view: MassingView; onChange: (view: MassingView) => void }) {
  const regime = result.regimes.find((r) => r.id === result.selectedRegime);
  const options: { id: MassingView; label: string; hint: string }[] = [
    { id: 'envelope', label: 'Legal envelope', hint: regime ? `${regime.name} · up to ${regime.envelopeHeightM.toFixed(1)} m · stepped every few metres` : 'No eligible regime' },
    ...result.schemes.map((s) => ({ id: s.id, label: s.name, hint: `${s.floors.length} floors · ${s.heightM.toFixed(1)} m · ${Math.round(s.gfaM2).toLocaleString()} m²` })),
  ];
  const active = options.find((o) => o.id === view) ?? options[0];
  return (
    <div className="view-switch" role="group" aria-label="3D view">
      <div className="button-row">
        {options.map((o) => (
          <button key={o.id} className={o.id === active.id ? 'button primary' : 'button'} aria-pressed={o.id === active.id} onClick={() => onChange(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
      <small>{active.hint}</small>
    </div>
  );
}
