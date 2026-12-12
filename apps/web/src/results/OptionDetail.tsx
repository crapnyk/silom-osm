// Explains one option: its plan, floors, open ground, fire access and checklist. Every figure is
// the engine's; the plain-language meanings come from each rule's handler.
import type { DesignResult, Frontage, LonLat, RuleTopic, Scheme } from '@massing/contracts';
import { Metric } from './Metric';
import { PlanDrawing } from './PlanDrawing';

interface OptionDetailProps {
  result: DesignResult;
  scheme: Scheme;
  plot: LonLat[];
  frontages: Frontage[];
}

const n = (v: number) => Math.round(v).toLocaleString();

export function OptionDetail({ result, scheme, plot, frontages }: OptionDetailProps) {
  const topicOf = new Map(result.rules.map((r) => [r.id, r.topic]));
  const rulesIn = (t: RuleTopic) => result.rules.filter((r) => r.topic === t);
  const checksIn = (t: RuleTopic) => scheme.checks.filter((c) => topicOf.get(c.rule) === t);
  const setbackCheck = scheme.checks.find((c) => c.rule === 'setbacks');
  const regime = result.regimes.find((r) => r.id === scheme.regime);
  const ground = scheme.floors[0]?.areaM2 ?? 0;
  const p = result.program;

  return (
    <section className="result-section option-detail">
      <div className="section-heading">
        <span className="step-number">4</span>
        <div><h2>{scheme.name}</h2><p>{scheme.summary}</p></div>
      </div>
      <PlanDrawing plot={plot} frontages={frontages} scheme={scheme} detailed />

      <h3>Floor plan</h3>
      <div className="metric-grid compact">
        <Metric label="Ground floor" value={`${n(ground)} m²`} />
        <Metric label="Typical upper floor" value={`${n(scheme.typicalFloorM2)} m²`} />
        <Metric label="Floors" value={`${scheme.floors.length}, ${scheme.heightM.toFixed(1)} m`} />
        <Metric label="Total floor area" value={`${n(scheme.gfaM2)} m²`} />
        <Metric label="FAR (modelled)" value={scheme.far.toFixed(2)} />
        <Metric label="Regime GFA cap" value={regime ? `${n(regime.gfaCapM2)} m²` : 'n/a'} />
        <Metric label="Usable (net) area" value={`${n(scheme.sellableM2)} m²`} />
        <Metric label={p.unitM2 ? `Units of ${p.unitM2} m²` : 'Units'} value={scheme.units !== null ? `about ${n(scheme.units)}` : 'n/a'} />
      </div>
      <p className="input-hint">
        Ground floor {p.groundFloorM} m high, then {p.floorToFloorM} m per floor. Net area assumes {Math.round(p.efficiency * 100)}% of each floor is usable;
        the rest is lifts, stairs, corridors and walls. These are assumptions, not law, and can be adjusted below.
      </p>
      <p className="not-modelled">FAR shown uses the active rule packs. FAR bonuses and their eligibility conditions are not included in this estimate.</p>

      <h3>Open ground</h3>
      <p className="explain">
        {n(scheme.openSpaceM2)} m² ({Math.round(scheme.openSpaceRatio * 100)}% of the plot) stays open with no building on it.
        This can include planting, driveways, drop-off and fire-engine access; it is not a measurement of planted or pervious area.
      </p>
      <ul className="check-list">
        {checksIn('open-space').map((c, i) => (
          <li key={i}><span className={c.pass ? 'check-mark good' : 'check-mark bad'}>{c.pass ? '✓' : '×'}</span><span>{c.check}<small>{c.actual} open · needs {c.limit}</small></span></li>
        ))}
      </ul>
      {rulesIn('open-space').map((r) => <p key={r.id} className="input-hint">{r.meaning}</p>)}
      <p className="not-modelled">Legal green coverage (planted or pervious area) is not modelled yet. Do not treat the open-ground percentage above as green-coverage compliance.</p>

      <h3>Setbacks and fire access</h3>
      {setbackCheck && (
        <p className="explain">
          <span className={setbackCheck.pass ? 'check-mark good' : 'check-mark bad'}>{setbackCheck.pass ? '✓' : '×'}</span>
          Every floor keeps the required distance from the plot edges ({setbackCheck.actual}).
        </p>
      )}
      {[...rulesIn('setbacks'), ...rulesIn('building-class')].map((r) => (
        <p key={r.id} className="input-hint"><strong>{r.label}.</strong> {r.meaning}{r.verified === 'to-verify' && <em className="verify"> Value still to verify against the Thai source.</em>}</p>
      ))}
      <p className="not-modelled">
        Not modelled yet: the number of fire stairs and their travel distance, lift and stair cores, parking and ramps.
        These are checked at detailed design.
      </p>

      <details className="rule-panel">
        <summary>Full checklist for this option ({scheme.checks.length})</summary>
        <ul className="check-list">
          {scheme.checks.map((c, i) => (
            <li key={i}><span className={c.pass ? 'check-mark good' : 'check-mark bad'}>{c.pass ? '✓' : '×'}</span><span>{c.check}<small>{c.actual} · limit {c.limit} · {c.source}</small></span></li>
          ))}
        </ul>
      </details>
    </section>
  );
}
