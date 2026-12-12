import type { DesignResult } from '@massing/contracts';

export function RulePanel({ result }: { result: DesignResult }) {
  return (
    <details className="rule-panel">
      <summary>Rule provenance ({result.rules.length})</summary>
      <ul>
        {result.rules.map((rule) => (
          <li key={`${rule.pack}-${rule.id}`}>
            <strong>{rule.label}</strong>
            <span>{rule.forThisPlot || rule.limit}</span>
            <small>{rule.clause} · {rule.pack} · verification: {rule.verified}</small>
            {rule.source && <a href={rule.source} target="_blank" rel="noreferrer">View source</a>}
          </li>
        ))}
      </ul>
      {result.ignoredRules.length > 0 && (
        <>
          <p className="error-message">
            {result.ignoredRules.length} rule{result.ignoredRules.length === 1 ? ' was' : 's were'} not applied, so this result may be incomplete:
          </p>
          <ul>
            {result.ignoredRules.map((rule) => (
              <li key={`${rule.pack}-${rule.id}`}>
                <strong>{rule.id}</strong>
                <small>{rule.pack} · {rule.reason}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
