// Every rule that shaped this plot, grouped by what it controls, with its meaning in plain words.
import type { DesignResult } from '@massing/contracts';
import { TOPIC_ORDER, TOPIC_TITLES } from './topics';

export function RulePanel({ result }: { result: DesignResult }) {
  const topics = TOPIC_ORDER.filter((t) => result.rules.some((r) => r.topic === t));
  return (
    <details className="rule-panel" open>
      <summary>The rules explained ({result.rules.length})</summary>
      {topics.map((t) => (
        <div key={t} className="rule-topic">
          <h4>{TOPIC_TITLES[t]}</h4>
          <ul>
            {result.rules.filter((r) => r.topic === t).map((rule) => (
              <li key={`${rule.pack}-${rule.id}`}>
                <strong>{rule.label}</strong>{rule.binding && <em className="tag">Sets the limit here</em>}
                <p>{rule.meaning}</p>
                <span>Limit: {rule.limit} · For this plot: {rule.forThisPlot}</span>
                <small>
                  {rule.clause} · {rule.pack} · {rule.verified === 'to-verify' ? <em className="verify">value to verify</em> : `verified (${rule.verified} source)`}
                </small>
                {rule.source && <a href={rule.source} target="_blank" rel="noreferrer">View source</a>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {result.ignoredRules.length > 0 && (
        <>
          <p className="error-message">
            {result.ignoredRules.length} rule{result.ignoredRules.length === 1 ? ' was' : 's were'} not applied, so this result may be incomplete:
          </p>
          <ul>
            {result.ignoredRules.map((rule) => (
              <li key={`${rule.pack}-${rule.id}`}><strong>{rule.id}</strong><small>{rule.pack} · {rule.reason}</small></li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
