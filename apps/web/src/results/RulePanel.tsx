// Every rule that shaped this plot, grouped by what it controls, with its meaning in plain words.
import type { DesignResult } from '@massing/contracts';
import { ExternalLink } from 'lucide-react';
import { Alert, Badge, Eyebrow } from '../ui';
import { TOPIC_ORDER, TOPIC_TITLES } from './topics';

export function RulePanel({ result }: { result: DesignResult }) {
  const topics = TOPIC_ORDER.filter((t) => result.rules.some((r) => r.topic === t));
  return (
    <div className="grid gap-5">
      {topics.map((t) => (
        <section key={t} className="grid gap-2">
          <Eyebrow>{TOPIC_TITLES[t]}</Eyebrow>
          <ul className="grid gap-2">
            {result.rules.filter((r) => r.topic === t).map((rule) => (
              <li key={`${rule.pack}-${rule.id}`} className="rounded-lg border border-zinc-200 bg-white p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-zinc-900">{rule.label}</span>
                  {rule.binding && <Badge tone="info">Sets the limit</Badge>}
                </div>
                <p className="mt-1 leading-relaxed text-zinc-600">{rule.meaning}</p>
                <div className="mt-2 grid grid-cols-2 gap-2 rounded-md bg-zinc-50 px-2.5 py-2 font-mono text-[11px]">
                  <span><span className="block font-sans text-zinc-400">Limit</span>{rule.limit}</span>
                  <span><span className="block font-sans text-zinc-400">This plot</span>{rule.forThisPlot}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-400">
                  <span>{rule.clause}</span><span>·</span><span>{rule.pack}</span><span>·</span>
                  {rule.verified === 'to-verify' ? <Badge tone="warning">Value to verify</Badge> : <span>verified ({rule.verified} source)</span>}
                  {rule.source && <a href={rule.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">Source <ExternalLink className="size-3" /></a>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {result.ignoredRules.length > 0 && (
        <Alert tone="danger" title={`${result.ignoredRules.length} rule${result.ignoredRules.length === 1 ? ' was' : 's were'} not applied; this result may be incomplete`}>
          <ul className="mt-1 grid gap-1">
            {result.ignoredRules.map((rule) => <li key={`${rule.pack}-${rule.id}`}><b>{rule.id}</b> · {rule.pack} · {rule.reason}</li>)}
          </ul>
        </Alert>
      )}
    </div>
  );
}
