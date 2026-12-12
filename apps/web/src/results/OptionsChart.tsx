// Every option on one chart: height across, floor area up, one mark per option coloured by the kind of building
// (diamonds for library shapes). The line joins
// the options with the most floor area for their height (the engine marks them); the others are faded.
// Click a dot to pick that option. Presentation only: every figure is the engine's.
import { useMemo, useState } from 'react';
import type { Scheme } from '@massing/contracts';
import { cn } from '../ui';
import { FAMILY_SERIES, isCustom, isLibraryShape, seriesOf } from './form-series';

const W = 400, H = 220;
const M = { top: 24, right: 12, bottom: 30, left: 46 };
const PW = W - M.left - M.right, PH = H - M.top - M.bottom;

/** Round tick values from 0 to at least max: the smallest round step that covers it in at most five intervals, so
 * the last tick is the axis end, every mark sits inside, and little space is left over. */
function ticks(max: number): number[] {
  const mag = 10 ** Math.floor(Math.log10(max / 5 || 1));
  const step = [1, 2, 2.5, 5, 10, 20].map((k) => k * mag).find((st) => Math.ceil(max / st - 1e-9) <= 5) ?? max;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}

const kilo = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}k` : String(Math.round(v)));
const n = (v: number) => Math.round(v).toLocaleString();

/** One option's mark: a circle for a general form, a diamond for a library shape, a square for your footprint. */
function Mark({ cx, cy, s, opacity }: { cx: number; cy: number; s: Scheme; opacity: number }) {
  const fill = seriesOf(s.generator).color;
  if (isCustom(s.generator)) return <rect x={cx - 5} y={cy - 5} width={10} height={10} rx={1.5} fill={fill} stroke="#fff" strokeWidth={2} opacity={opacity} />;
  if (isLibraryShape(s.generator)) {
    const r = 6;
    return <path d={`M${cx},${cy - r}L${cx + r},${cy}L${cx},${cy + r}L${cx - r},${cy}Z`} fill={fill} stroke="#fff" strokeWidth={2} strokeLinejoin="round" opacity={opacity} />;
  }
  return <circle cx={cx} cy={cy} r={5} fill={fill} stroke="#fff" strokeWidth={2} opacity={opacity} />;
}

interface OptionsChartProps { schemes: Scheme[]; activeId: string | null; onSelect: (id: string) => void }

export function OptionsChart({ schemes, activeId, onSelect }: OptionsChartProps) {
  const [hover, setHover] = useState<Scheme | null>(null);
  const shown = schemes.filter((s) => s.floors.length);
  const { xMax, yMax, xt, yt } = useMemo(() => {
    const xt = ticks(Math.max(10, ...shown.map((s) => s.heightM)) * 1.05);
    const yt = ticks(Math.max(1000, ...shown.map((s) => s.gfaM2)) * 1.08);
    return { xt, yt, xMax: xt[xt.length - 1] || 1, yMax: yt[yt.length - 1] || 1 };
  }, [shown]);
  const x = (h: number) => M.left + (h / xMax) * PW;
  const y = (a: number) => M.top + PH - (a / yMax) * PH;
  const frontier = shown.filter((s) => s.tradeOff).sort((a, b) => a.heightM - b.heightM);
  const families = [...new Set(shown.map((s) => seriesOf(s.generator)))];
  const anyShapes = shown.some((s) => isLibraryShape(s.generator));

  return (
    <figure className="grid gap-2">
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-600">
        {families.map((f) => (
          <span key={f.label} className="inline-flex items-center gap-1.5"><i className={cn('size-2.5', f === FAMILY_SERIES.custom ? 'rounded-[2px]' : 'rounded-full')} style={{ background: f.color }} />{f.label}</span>
        ))}
        {anyShapes && <span className="inline-flex items-center gap-1.5"><i className="size-2 rotate-45 bg-zinc-500" />Distinct shape</span>}
        <span className="inline-flex items-center gap-1.5"><i className="h-0.5 w-4 rounded bg-zinc-700" />Most floor area for its height</span>
      </figcaption>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img"
          aria-label={`${shown.length} options by height and floor area; ${frontier.length} give the most floor area for their height`}>
          {yt.map((v) => (
            <g key={`y${v}`}>
              <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} stroke="#e4e4e7" strokeWidth={1} />
              <text x={M.left - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-zinc-500 text-[10px] tabular-nums">{kilo(v)}</text>
            </g>
          ))}
          {xt.map((v) => (
            <text key={`x${v}`} x={x(v)} y={H - M.bottom + 14} textAnchor="middle" className="fill-zinc-500 text-[10px] tabular-nums">{v}</text>
          ))}
          <text x={W - M.right} y={H - 2} textAnchor="end" className="fill-zinc-500 text-[10px]">Height (m)</text>
          <text x={4} y={10} className="fill-zinc-500 text-[10px]">Floor area (m²)</text>
          {frontier.length > 1 && (
            <polyline points={frontier.map((s) => `${x(s.heightM)},${y(s.gfaM2)}`).join(' ')} fill="none" stroke="#3f3f46" strokeWidth={2} strokeLinejoin="round" />
          )}
          {/* faded options first, then trade-offs, then the active one on top */}
          {[...shown].sort((a, b) => Number(isCustom(a.generator)) - Number(isCustom(b.generator)) || Number(a.tradeOff) - Number(b.tradeOff) || Number(a.id === activeId) - Number(b.id === activeId)).map((s) => {
            const active = s.id === activeId;
            return (
              <g key={s.id} className="cursor-pointer" onClick={() => onSelect(s.id)}
                onMouseEnter={() => setHover(s)} onMouseLeave={() => setHover((h) => (h?.id === s.id ? null : h))}>
                {active && <circle cx={x(s.heightM)} cy={y(s.gfaM2)} r={9} fill="none" stroke="#0b0b0c" strokeWidth={2} />}
                <Mark cx={x(s.heightM)} cy={y(s.gfaM2)} s={s} opacity={s.tradeOff || active || isCustom(s.generator) ? 1 : 0.35} />
                <circle cx={x(s.heightM)} cy={y(s.gfaM2)} r={12} fill="transparent" />
              </g>
            );
          })}
        </svg>
        {hover && (
          <div className={cn('pointer-events-none absolute z-10 w-64 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-[11px] shadow-[var(--shadow-float)]')}
            style={{
              left: `clamp(0px, calc(${(x(hover.heightM) / W) * 100}% - 128px), calc(100% - 256px))`, top: `${(y(hover.gfaM2) / H) * 100}%`,
              // above the dot, or below it when the dot is in the upper half, so the card never covers the legend
              transform: y(hover.gfaM2) < H / 2 ? 'translateY(14px)' : 'translateY(calc(-100% - 14px))',
            }}>
            <div className="flex items-center gap-1.5 font-semibold text-zinc-900"><i className="size-2 rounded-full" style={{ background: seriesOf(hover.generator).color }} />{hover.name}</div>
            {hover.variant.label && <div className="text-zinc-500">{hover.variant.label}</div>}
            <div className="mt-1 font-mono text-zinc-700">{hover.floors.length} floors · {hover.heightM.toFixed(1)} m · {n(hover.gfaM2)} m²</div>
            <div className="font-mono text-zinc-500">garden {n(hover.site.gardenM2)} m²{hover.units !== null ? ` · ≈ ${n(hover.units)} units` : ''}</div>
            {hover.tradeOff && <div className="mt-1 font-medium text-zinc-900">Most floor area for its height</div>}
          </div>
        )}
      </div>
    </figure>
  );
}
