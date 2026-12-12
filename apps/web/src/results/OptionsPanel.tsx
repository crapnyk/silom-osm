// Design options from the engine, grouped by height class: each card shows the form's plan and
// its figures. Clicking one shows it in 3D and opens its explanation.
import type { DesignResult, Frontage, LonLat, Scheme } from '@massing/contracts';
import { PlanDrawing } from './PlanDrawing';

interface OptionsPanelProps {
  result: DesignResult;
  plot: LonLat[];
  frontages: Frontage[];
  activeId: string | null;
  onSelect: (id: string) => void;
}

const n = (v: number) => Math.round(v).toLocaleString();

function OptionCard({ scheme, result, plot, frontages, active, onSelect }: { scheme: Scheme; result: DesignResult; plot: LonLat[]; frontages: Frontage[]; active: boolean; onSelect: (id: string) => void }) {
  return (
    <button className={active ? 'option-card active' : 'option-card'} onClick={() => onSelect(scheme.id)} aria-pressed={active}>
      <PlanDrawing plot={plot} frontages={frontages} scheme={scheme} />
      <span className="option-body">
        <span className="option-title">
          <strong>{scheme.name}</strong>
          {result.recommended === scheme.id && <em className="tag">Most floor area</em>}
        </span>
        <span>{scheme.floors.length} floors · {scheme.heightM.toFixed(1)} m tall</span>
        <span>{n(scheme.gfaM2)} m² floor area · FAR {scheme.far.toFixed(2)}</span>
        <span>{Math.round(scheme.openSpaceRatio * 100)}% open ground{scheme.units !== null ? ` · about ${n(scheme.units)} units` : ''}</span>
        <span className={scheme.pass ? 'pill pass' : 'pill fail'}>{scheme.pass ? 'Passes modelled checks' : 'Fails a modelled check'}</span>
      </span>
    </button>
  );
}

export function OptionsPanel({ result, plot, frontages, activeId, onSelect }: OptionsPanelProps) {
  const groups = result.regimes.filter((r) => r.eligible).map((r) => ({ regime: r, schemes: result.schemes.filter((s) => s.regime === r.id) }))
    .sort((a, b) => Number(b.regime.id === result.selectedRegime) - Number(a.regime.id === result.selectedRegime));
  const ineligible = result.regimes.filter((r) => !r.eligible);
  return (
    <section className="result-section">
      <div className="section-heading">
        <span className="step-number">3</span>
        <div><h2>Building options</h2><p>{result.schemes.length} options that fit the rules on this {n(result.plotAreaM2)} m² plot. Pick one to see it in 3D and to adjust it.</p></div>
      </div>
      {groups.map(({ regime, schemes }) => (
        <div className="option-group" key={regime.id}>
          <h3>{regime.name}</h3>
          <p className="input-hint">
            Up to {n(regime.gfaCapM2)} m² of floor area{regime.heightCapM !== null ? `, under ${regime.heightCapM} m` : `, envelope up to ${regime.envelopeHeightM.toFixed(0)} m`}.
          </p>
          <div className="option-grid">
            {schemes.map((s) => <OptionCard key={s.id} scheme={s} result={result} plot={plot} frontages={frontages} active={s.id === activeId} onSelect={onSelect} />)}
          </div>
        </div>
      ))}
      {ineligible.map((r) => <p key={r.id} className="input-hint"><strong>{r.name} is not allowed here:</strong> {r.reason}.</p>)}
      {result.schemes.length === 0 && <p className="input-hint">No building fits the rules with these inputs.</p>}
    </section>
  );
}
