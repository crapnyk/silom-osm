// A plan drawing of one option: its site plan (garden, paving, driveway, fire lane), the ground-floor footprint and
// the typical upper floor, with the roads it faces. Drawing only: every zone and area is the engine's.
import type { Frontage, LonLat, Scheme } from '@massing/contracts';
import { GROUND_ZONES, SITE_ZONE_STYLE } from '../map/site-zones';
import { drawnFloors } from './floors';

type Polys = [number, number][][][];

interface PlanDrawingProps {
  plot: LonLat[];
  frontages: Frontage[];
  scheme: Scheme;
  detailed?: boolean; // road labels, scale bar and legend
}

/** Local metres around the plot, for drawing only (y down for SVG). */
function projector(plot: LonLat[]) {
  const lon0 = plot.reduce((s, p) => s + p[0], 0) / plot.length;
  const lat0 = plot.reduce((s, p) => s + p[1], 0) / plot.length;
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111_320, ky = 110_540;
  return (p: number[]): [number, number] => [(p[0] - lon0) * kx, -(p[1] - lat0) * ky];
}

const ringPath = (ring: [number, number][]) => `M${ring.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}Z`;

/** The upper floor whose area is the typical one, else the top floor. */
function typicalFloor(scheme: Scheme) {
  const upper = drawnFloors(scheme).slice(1);
  return upper.find((f) => Math.round(f.areaM2) === Math.round(scheme.typicalFloorM2)) ?? upper[upper.length - 1] ?? null;
}

export function PlanDrawing({ plot, frontages, scheme, detailed = false }: PlanDrawingProps) {
  const at = projector(plot);
  const outline = plot.map(at);
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const pad = detailed ? 14 : 4;
  const [minX, maxX, minY, maxY] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad];
  const w = maxX - minX, h = maxY - minY;
  const polysPath = (polys: Polys) => polys.map((poly) => poly.map((ring) => ringPath(ring.map((p) => at(p)))).join('')).join('');
  const ground = drawnFloors(scheme)[0];
  const typical = typicalFloor(scheme);
  const stroke = Math.max(w, h) / (detailed ? 260 : 90);
  const bar = [10, 20, 50, 100].find((b) => b >= w / 6) ?? 100;

  return (
    <figure className={detailed ? 'plan-drawing detailed' : 'plan-drawing'}>
      <svg viewBox={`${minX} ${minY} ${w} ${h}`} role="img" aria-label={`Plan of ${scheme.name}`}>
        <path d={ringPath(outline)} className="plan-open" strokeWidth={stroke} />
        {scheme.site.zones.filter((z) => GROUND_ZONES.includes(z.kind)).map((z, i) => (
          <path key={i} d={polysPath(z.polys as Polys)} fill={SITE_ZONE_STYLE[z.kind].fill} stroke={SITE_ZONE_STYLE[z.kind].stroke} strokeWidth={stroke * 0.6} fillRule="evenodd" />
        ))}
        {ground && <path d={polysPath(ground.polys as Polys)} className="plan-ground" strokeWidth={stroke} fillRule="evenodd" />}
        {typical && <path d={polysPath(typical.polys as Polys)} className="plan-typical" strokeWidth={stroke * 1.6} strokeDasharray={`${stroke * 4} ${stroke * 2}`} fillRule="evenodd" />}
        {frontages.flatMap((f) => f.edges.map((e) => {
          const a = outline[e], b = outline[(e + 1) % outline.length];
          return <line key={`${e}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="plan-road" strokeWidth={stroke * 4} />;
        }))}
        {detailed && frontages.map((f, i) => {
          const e = f.edges[0], a = outline[e], b = outline[(e + 1) % outline.length];
          return <text key={i} x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2} className="plan-label" fontSize={Math.max(w, h) / 28} textAnchor="middle">{f.roadName ?? 'Road'} · {f.widthM} m</text>;
        })}
        {detailed && (
          <g className="plan-scale">
            <line x1={minX + 4} y1={maxY - 4} x2={minX + 4 + bar} y2={maxY - 4} strokeWidth={stroke * 1.5} />
            <text x={minX + 4} y={maxY - 4 - stroke * 3} fontSize={Math.max(w, h) / 32}>{bar} m</text>
          </g>
        )}
      </svg>
      {detailed && (
        <figcaption className="plan-legend">
          {scheme.site.zones.filter((z) => z.kind !== 'building').map((z) => (
            <span key={z.kind}><i style={{ background: SITE_ZONE_STYLE[z.kind].fill, border: `1px solid ${SITE_ZONE_STYLE[z.kind].stroke}` }} />
              {SITE_ZONE_STYLE[z.kind].label} <b className="font-mono font-medium text-zinc-700">{Math.round(z.areaM2).toLocaleString()} m²</b></span>
          ))}
          <span><i className="plan-ground" /> Ground floor</span>
          {typical && <span><i className="plan-typical" /> Typical upper floor</span>}
          <span><i className="plan-road" /> Road frontage</span>
        </figcaption>
      )}
    </figure>
  );
}
