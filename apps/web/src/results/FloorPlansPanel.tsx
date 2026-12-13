// Floor plans of one option, asked from the API when the tab opens: a plan per distinct floor, its schedule of spaces,
// the fire-escape checks and the layout assumptions. Every figure is the engine's; this panel only lays them out.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DesignRequest, FloorPlanSet, Frontage, LonLat, PlanLevel, Scheme, SpaceKind } from '@massing/contracts';
import { Check, Download, X } from 'lucide-react';
import { api } from '../api/client';
import { Alert, Button, Chip, ChipCount, cn, Spinner, Stat } from '../ui';
import { FloorPlanDrawing } from './FloorPlanDrawing';
import { SPACE_ORDER, SPACE_STYLE } from './space-styles';

interface FloorPlansPanelProps {
  request: DesignRequest; // the request of the run the option came from
  scheme: Scheme;
  plot: LonLat[];
  frontages: Frontage[];
}

const n = (v: number) => Math.round(v).toLocaleString();

/** A level's spaces summed by what they are, in legend order. */
function schedule(level: PlanLevel) {
  const rows = new Map<SpaceKind, { label: string; count: number; areaM2: number }>();
  for (const s of level.spaces) {
    const row = rows.get(s.kind) ?? { label: s.label, count: 0, areaM2: 0 };
    row.count++; row.areaM2 += s.areaM2;
    rows.set(s.kind, row);
  }
  return SPACE_ORDER.filter((k) => rows.has(k)).map((k) => ({ kind: k, ...rows.get(k)! }));
}

function download(svg: SVGSVGElement | null, name: string) {
  if (!svg) return;
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name.replace(/[^\w.-]+/g, '-')}.svg` });
  a.click();
  URL.revokeObjectURL(url);
}

export function FloorPlansPanel({ request, scheme, plot, frontages }: FloorPlansPanelProps) {
  const [plans, setPlans] = useState<FloorPlanSet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [levelId, setLevelId] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setPlans(null); setError(null);
    const option = { id: scheme.id, regime: scheme.regime, heightM: scheme.heightM, floors: scheme.floors, site: scheme.site };
    api.floorPlans({ request, option }, ctrl.signal)
      .then((p) => { setPlans(p); setLevelId((id) => (p.levels.some((l) => l.id === id) ? id : p.levels.find((l) => l.id !== 'G')?.id ?? p.levels[0]?.id ?? null)); })
      .catch((e: unknown) => { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e)); });
    return () => ctrl.abort();
  }, [request, scheme]);

  const level = plans?.levels.find((l) => l.id === levelId) ?? plans?.levels[0] ?? null;
  const rows = useMemo(() => (level ? schedule(level) : []), [level]);

  if (error) return <Alert tone="danger" title="Floor plans could not be made">{error}</Alert>;
  if (!plans || !level) return <div className="grid place-items-center py-16"><Spinner label="Laying out the floors…" /></div>;

  const title = `${scheme.name} · ${level.name}`;
  return (
    <div className="grid min-w-0 gap-3 animate-in">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Units, as laid out" value={plans.units !== null ? n(plans.units) : '—'} hint={scheme.units !== null ? `≈ ${n(scheme.units)} from floor area alone` : undefined} />
        <Stat label="Net area" value={`${n(plans.netM2)} m²`} hint={`${Math.round(plans.efficiency * 100)}% of floor area, as laid out`} />
        <Stat label="Lifts · stairs" value={`${plans.core.lifts} · ${plans.core.stairs}`} hint="on the typical floor" />
        <Stat label="Core, per floor" value={`${n(plans.core.areaM2)} m²`} hint="lifts, stairs and lift lobby" />
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Floor">
        {plans.levels.map((l) => (
          <Chip key={l.id} on={l.id === level.id} onClick={() => setLevelId(l.id)}>
            {l.name}{l.floors.length > 1 && <ChipCount>×{l.floors.length}</ChipCount>}
          </Chip>
        ))}
      </div>

      <figure className="m-0 overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <FloorPlanDrawing ref={svg} plot={plot} frontages={frontages} level={level} siteZones={scheme.site.zones} title={title} />
        <figcaption className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-t border-zinc-100 px-3 py-2 text-[11px] text-zinc-500">
          {rows.map((r) => (
            <span key={r.kind} className="inline-flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-3 rounded-[3px]" style={{ background: SPACE_STYLE[r.kind].fill, border: `1px ${SPACE_STYLE[r.kind].dashed ? 'dashed' : 'solid'} ${SPACE_STYLE[r.kind].stroke}` }} />
              {r.label}
            </span>
          ))}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => download(svg.current, title)}><Download />SVG</Button>
        </figcaption>
      </figure>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-xs">
          <thead className="bg-zinc-50 text-left text-[11px] text-zinc-500">
            <tr><th className="px-3 py-1.5 font-medium">{level.name}{level.floors.length > 1 ? `, each of ${level.floors.length} floors` : ''}</th><th className="px-3 py-1.5 text-right font-medium">Count</th><th className="px-3 py-1.5 text-right font-medium">Area</th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 font-mono">
            {rows.map((r) => (
              <tr key={r.kind}><td className="px-3 py-1.5 font-sans text-zinc-700">{r.label}</td><td className="px-3 py-1.5 text-right">{r.count}</td><td className="px-3 py-1.5 text-right">{n(r.areaM2)} m²</td></tr>
            ))}
            <tr className="bg-zinc-50/60 font-medium"><td className="px-3 py-1.5 font-sans text-zinc-900">Gross floor area</td><td className="px-3 py-1.5 text-right">{level.units ?? ''}</td><td className="px-3 py-1.5 text-right">{n(level.plateM2)} m²</td></tr>
          </tbody>
        </table>
      </div>

      {plans.checks.length > 0 && (
        <ul className="grid gap-1.5">
          {plans.checks.map((c) => (
            <li key={c.rule} className="flex gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2.5">
              <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', c.pass ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700')}>
                {c.pass ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
              </span>
              <span className="min-w-0 text-xs">
                <span className="font-medium text-zinc-900">{c.check}</span>
                <span className="mt-0.5 block font-mono text-[11px] text-zinc-500">{c.actual} · limit {c.limit}</span>
                <span className="block text-[11px] text-zinc-400">{c.source}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-[11px] leading-relaxed text-zinc-500">
        <div className="mb-1 font-medium text-zinc-700">How the plans are laid out</div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {plans.assumptions.map((a) => [<dt key={`${a.label}-t`} className="text-zinc-600">{a.label}</dt>, <dd key={`${a.label}-d`} className="m-0">{a.value}</dd>])}
          <dt className="text-zinc-600">Lifts (assumption)</dt><dd className="m-0">{plans.core.liftBasis}</dd>
          <dt className="text-zinc-600">Stairs (rules)</dt><dd className="m-0">{plans.core.stairBasis}</dd>
        </dl>
      </div>
    </div>
  );
}
