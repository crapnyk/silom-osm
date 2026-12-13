// One floor plan as an architect's drawing: the plot and its roads, the site zones under the ground floor, every
// space of the floor with unit areas written in, overall dimensions, a scale bar and north. Styles are inline so the
// downloaded SVG looks the same. Drawing only: spaces, labels and areas are the engine's.
import { forwardRef } from 'react';
import type { Frontage, LonLat, PlanLevel, SiteZone } from '@massing/contracts';
import { GROUND_ZONES, SITE_ZONE_STYLE } from '../map/site-zones';
import { bounds, labelPoint, polysPath, projector, ringPath, type Polys } from './plan-geometry';
import { SPACE_ORDER, SPACE_STYLE } from './space-styles';

interface FloorPlanDrawingProps {
  plot: LonLat[];
  frontages: Frontage[];
  level: PlanLevel;
  siteZones: SiteZone[]; // drawn under the ground floor
  title: string; // written on the drawing, for a downloaded copy
}

const INK = '#27272a', MUTED = '#71717a', FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
/** Spaces big enough to carry a written name (m²); units always carry their area. */
const NAMED_MIN_M2 = 60;
const NAMED = new Set(['amenity', 'lobby', 'light-well', 'drop-off', 'workspace']);

export const FloorPlanDrawing = forwardRef<SVGSVGElement, FloorPlanDrawingProps>(function FloorPlanDrawing({ plot, frontages, level, siteZones, title }, ref) {
  const at = projector(plot);
  const outline = plot.map(at);
  const ground = level.id === 'G';
  const spaces = [...level.spaces].sort((a, b) => SPACE_ORDER.indexOf(a.kind) - SPACE_ORDER.indexOf(b.kind));
  const building = spaces.filter((s) => s.kind !== 'drop-off').flatMap((s) => (s.polys as Polys).flatMap((poly) => poly[0].map((p) => at(p))));

  const [px0, py0, px1, py1] = bounds(outline);
  const span = Math.max(px1 - px0, py1 - py0);
  const pad = span * 0.12;
  const [minX, minY] = [px0 - pad, py0 - pad * 1.6];
  const [w, h] = [px1 - px0 + pad * 2, py1 - py0 + pad * 2.6];
  const s = span / 70; // one text/line unit, in metres of drawing
  const [bx0, by0, bx1, by1] = building.length ? bounds(building) : [px0, py0, px1, py1];
  const bar = [5, 10, 20, 50].find((b) => b >= span / 6) ?? 50;

  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`${minX} ${minY} ${w} ${h}`} role="img" aria-label={title}
      style={{ display: 'block', width: '100%', height: 'auto', fontFamily: FONT }}>
      <rect x={minX} y={minY} width={w} height={h} fill="#ffffff" />
      <text x={minX + s * 2} y={minY + s * 3.2} fontSize={s * 2.2} fontWeight={600} fill={INK}>{title}</text>

      <path d={ringPath(outline)} fill={ground ? '#f4f8f4' : 'none'} stroke="#a3a3a3" strokeWidth={s * 0.25} strokeDasharray={`${s} ${s * 0.6}`} />
      {ground && siteZones.filter((z) => GROUND_ZONES.includes(z.kind)).map((z, i) => (
        <path key={`z${i}`} d={polysPath(z.polys as Polys, at)} fill={SITE_ZONE_STYLE[z.kind].fill} fillOpacity={0.55} stroke={SITE_ZONE_STYLE[z.kind].stroke} strokeWidth={s * 0.12} fillRule="evenodd" />
      ))}
      {frontages.flatMap((f) => f.edges.map((e) => {
        const a = outline[e], b = outline[(e + 1) % outline.length];
        return <line key={`r${e}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#a1a1aa" strokeWidth={s * 1.2} strokeLinecap="round" />;
      }))}
      {frontages.map((f, i) => {
        const e = f.edges[0], a = outline[e], b = outline[(e + 1) % outline.length];
        return <text key={`rl${i}`} x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2 - s * 1.2} fontSize={s * 1.6} textAnchor="middle" fill={MUTED}>{f.roadName ?? 'Road'} · {f.widthM} m</text>;
      })}

      {spaces.map((sp, i) => {
        const st = SPACE_STYLE[sp.kind];
        return <path key={i} d={polysPath(sp.polys as Polys, at)} fill={st.fill} stroke={st.stroke} strokeWidth={s * (sp.kind === 'unit' ? 0.22 : 0.15)}
          strokeDasharray={st.dashed ? `${s * 0.8} ${s * 0.5}` : undefined} fillRule="evenodd" />;
      })}
      {spaces.map((sp, i) => {
        const named = NAMED.has(sp.kind) && sp.areaM2 >= NAMED_MIN_M2;
        if (sp.kind !== 'unit' && !named) return null;
        const p = labelPoint(sp.polys as Polys, at);
        if (!p) return null;
        return (
          <text key={`t${i}`} x={p[0]} y={p[1]} textAnchor="middle" dominantBaseline="middle" fill={INK} fontSize={s * (sp.kind === 'unit' ? 1.15 : 1.3)}>
            {sp.kind === 'unit' ? `${Math.round(sp.areaM2)} m²` : sp.label}
          </text>
        );
      })}

      {/* overall dimensions of the building on this floor */}
      {building.length > 0 && (
        <g stroke={INK} strokeWidth={s * 0.12} fill={INK} fontSize={s * 1.4}>
          <line x1={bx0} y1={by1 + s * 3} x2={bx1} y2={by1 + s * 3} />
          <line x1={bx0} y1={by1 + s * 2} x2={bx0} y2={by1 + s * 4} />
          <line x1={bx1} y1={by1 + s * 2} x2={bx1} y2={by1 + s * 4} />
          <text x={(bx0 + bx1) / 2} y={by1 + s * 5.4} textAnchor="middle" stroke="none">{(bx1 - bx0).toFixed(1)} m</text>
          <line x1={bx1 + s * 3} y1={by0} x2={bx1 + s * 3} y2={by1} />
          <line x1={bx1 + s * 2} y1={by0} x2={bx1 + s * 4} y2={by0} />
          <line x1={bx1 + s * 2} y1={by1} x2={bx1 + s * 4} y2={by1} />
          <text x={bx1 + s * 4.4} y={(by0 + by1) / 2} dominantBaseline="middle" stroke="none">{(by1 - by0).toFixed(1)} m</text>
        </g>
      )}

      {/* scale bar and north (the drawing is north up) */}
      <g fill={INK} stroke={INK} fontSize={s * 1.4}>
        <line x1={minX + s * 2} y1={minY + h - s * 2.5} x2={minX + s * 2 + bar} y2={minY + h - s * 2.5} strokeWidth={s * 0.5} />
        <text x={minX + s * 2} y={minY + h - s * 4} stroke="none">{bar} m</text>
        <path d={`M${minX + w - s * 4},${minY + h - s * 2} l${s * 1.4},${-s * 4} l${s * 1.4},${s * 4} z`} stroke="none" />
        <text x={minX + w - s * 2.6} y={minY + h - s * 7} textAnchor="middle" stroke="none" fontWeight={600}>N</text>
      </g>
    </svg>
  );
});
