import type { DesignRun } from '@massing/contracts';
import { Metric } from './Metric';

export function ResultPanel({ run }: { run: DesignRun }) {
  const { result } = run;
  return (
    <section className="result-section">
      <div className="section-heading">
        <span className="step-number">3</span>
        <div><h2>Modeled result</h2><p>Zone {run.zone} · {result.ms} ms · {result.packs.join(', ')}</p></div>
      </div>
      <div className="metric-grid">
        <Metric label="Plot area" value={`${Math.round(result.plotAreaM2).toLocaleString()} m²`} />
        <Metric label="Selected regime" value={result.selectedRegime ?? 'None'} />
      </div>
      {result.schemes.length === 0 && <p className="input-hint">No eligible regime with the current inputs.</p>}
      <div className="scheme-list">
        {result.schemes.map((scheme) => (
          <article className="scheme-card" key={scheme.id}>
            <div className="scheme-heading">
              <h3>{scheme.name}</h3>
              <span className={scheme.pass ? 'pill pass' : 'pill fail'}>{scheme.pass ? 'Modeled checks pass' : 'Modeled checks fail'}</span>
            </div>
            <div className="metric-grid compact">
              <Metric label="GFA" value={`${Math.round(scheme.gfaM2).toLocaleString()} m²`} />
              <Metric label="Height" value={`${scheme.heightM.toFixed(1)} m`} />
              <Metric label="Floors" value={String(scheme.floors.length)} />
            </div>
            <ul className="check-list">
              {scheme.checks.map((check, index) => (
                <li key={`${scheme.id}-${check.rule}-${index}`}>
                  <span className={check.pass ? 'check-mark good' : 'check-mark bad'}>{check.pass ? '✓' : '×'}</span>
                  <span>{check.check}<small>{check.actual} · limit {check.limit}</small></span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
