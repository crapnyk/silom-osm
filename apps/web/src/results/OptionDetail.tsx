// Explains one option in tabs: summary, checklist, rules and assumptions to adjust. Every figure is
// the engine's; the plain-language meanings come from each rule's handler.
import { useState } from 'react';
import type { DesignResult, Frontage, LonLat, ProgramEntry, Scheme } from '@massing/contracts';
import type { CheckRow } from '@massing/contracts';
import { Check, TriangleAlert, X } from 'lucide-react';
import { Alert, Badge, cn, Stat, Tabs } from '../ui';
import { PlanDrawing } from './PlanDrawing';
import { RulePanel } from './RulePanel';
import { TweakPanel, type Tweaks } from './TweakPanel';

type Tab = 'summary' | 'checks' | 'rules' | 'adjust';

interface OptionDetailProps {
  result: DesignResult;
  scheme: Scheme;
  plot: LonLat[];
  frontages: Frontage[];
  entry: ProgramEntry | undefined;
  tweaks: Tweaks;
  onTweaks: (t: Tweaks) => void;
}

const n = (v: number) => Math.round(v).toLocaleString();

/** A check row's state: passes, fails the law, or tests an assumption that needs review. */
type CheckState = 'pass' | 'fail' | 'review';
const stateOf = (c: CheckRow): CheckState => (c.pass ? 'pass' : c.advisory ? 'review' : 'fail');
const STATE_RANK: Record<CheckState, number> = { fail: 0, review: 1, pass: 2 };
const STATE_STYLE: Record<CheckState, { badge: string; icon: typeof Check }> = {
  pass: { badge: 'bg-emerald-100 text-emerald-700', icon: Check },
  fail: { badge: 'bg-rose-100 text-rose-700', icon: X },
  review: { badge: 'bg-amber-100 text-amber-700', icon: TriangleAlert },
};

export function OptionDetail({ result, scheme, plot, frontages, entry, tweaks, onTweaks }: OptionDetailProps) {
  const [tab, setTab] = useState<Tab>('summary');
  const regime = result.regimes.find((r) => r.id === scheme.regime);
  const ground = scheme.floors[0]?.areaM2 ?? 0;
  const p = result.program;
  const failed = scheme.checks.filter((c) => stateOf(c) === 'fail');
  const review = scheme.checks.filter((c) => stateOf(c) === 'review');
  const passed = scheme.checks.length - failed.length - review.length;

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="display text-[28px]">{scheme.name}</h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500">{scheme.summary}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge tone={scheme.pass ? 'success' : 'danger'}>{scheme.pass ? `${passed}/${scheme.checks.length} checks pass` : `${failed.length} failing`}</Badge>
          {review.length > 0 && <Badge tone="warning">{review.length} to review</Badge>}
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'summary', label: 'Summary' },
        { value: 'checks', label: `Checks · ${scheme.checks.length}` },
        { value: 'rules', label: `Rules · ${result.rules.length}` },
        { value: 'adjust', label: 'Adjust' },
      ]} />

      {tab === 'summary' && (
        <div className="grid min-w-0 gap-3 animate-in">
          <PlanDrawing plot={plot} frontages={frontages} scheme={scheme} detailed />
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Total floor area" value={`${n(scheme.gfaM2)} m²`} hint={regime ? `cap ${n(regime.gfaCapM2)} m²` : undefined} />
            <Stat label="Floors · height" value={`${scheme.floors.length} · ${scheme.heightM.toFixed(1)} m`} />
            <Stat label="Units" value={scheme.units !== null ? `≈ ${n(scheme.units)}` : '—'} hint={p.unitM2 ? `${p.unitM2} m² each` : undefined} />
            <Stat label="Usable (net) area" value={`${n(scheme.sellableM2)} m²`} hint={`${Math.round(p.efficiency * 100)}% efficiency`} />
            <Stat label="Ground floor" value={`${n(ground)} m²`} />
            <Stat label="Typical upper floor" value={`${n(scheme.typicalFloorM2)} m²`} />
            <Stat label="FAR (modelled)" value={scheme.far.toFixed(2)} />
            <Stat label="Open ground" value={`${Math.round(scheme.openSpaceRatio * 100)}%`} hint={`${n(scheme.openSpaceM2)} m²`} />
            <Stat label="Garden" value={`${n(scheme.site.gardenM2)} m²`} hint={`${Math.round((scheme.site.gardenM2 / result.plotAreaM2) * 100)}% of the plot, on the site plan`} />
            <Stat label="Clear to boundary" value={`${scheme.site.minClearanceM.toFixed(1)} m`} hint="tightest side of the ground floor" />
          </div>
          <Alert tone="warning" title="Not modelled yet">
            FAR bonuses, pervious (water-absorbing) ground, fire stairs and travel distance, lift cores, parking ramp layout and drop-off.
            The site plan is a first test fit: one straight driveway from the widest road, garden wherever ground is at least the narrowest-strip width.
            Floor heights, efficiency, parking area per car and basement levels are assumptions, not law; change them under Adjust.
          </Alert>
        </div>
      )}

      {tab === 'checks' && (
        <ul className="grid gap-1.5 animate-in">
          {[...scheme.checks].sort((a, b) => STATE_RANK[stateOf(a)] - STATE_RANK[stateOf(b)]).map((c, i) => {
            const state = stateOf(c);
            const { badge, icon: Icon } = STATE_STYLE[state];
            return (
              <li key={i} className="flex gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2.5">
                <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', badge)}>
                  <Icon className="size-3" strokeWidth={3} />
                </span>
                <span className="min-w-0 text-xs">
                  <span className="font-medium text-zinc-900">{c.check}</span>
                  <span className="mt-0.5 block font-mono text-[11px] text-zinc-500">{c.actual} · {c.advisory ? 'assumed' : 'limit'} {c.limit}</span>
                  {state === 'review' && <span className="mt-0.5 block text-[11px] text-amber-700">Meets the law, but not within your assumption. Adjust it under Adjust, or plan for this.</span>}
                  <span className="block text-[11px] text-zinc-400">{c.source}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {tab === 'rules' && <div className="animate-in"><RulePanel result={result} /></div>}

      {tab === 'adjust' && <div className="animate-in"><TweakPanel entry={entry} program={result.program} tweaks={tweaks} disabled={false} onChange={onTweaks} /></div>}
    </div>
  );
}
