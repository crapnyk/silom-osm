import { area, difference, intersection, isEmpty, MultiPoly, openingWidth, rings, segmentStrips, shrinkToArea } from './clip';
import { Frame, isSimple, LonLat, makeFrame, openRing, ringsSegDist, segLength, signedArea, toLocal, toLonLat, toRaiNganWah, XY } from './geo';
import { BuildingType, Pack, ResolvedRuleset, resolveRules } from './rules';

export const ENGINE_VERSION = '1.0.0';

// ---------------------------------------------------------------- inputs
export interface Frontage {
  edges: number[]; // plot edge i runs from vertex i to vertex i+1
  widthM: number; // legal road reserve width
  widthSource: 'user' | 'osm-tag' | 'lanes-estimate';
  connectsToMainRoad: boolean;
  roadName?: string;
}

export interface Program {
  groundFloorM: number;
  floorToFloorM: number;
  towerPlateM2: number;
  podiumFloors: number;
  minPlateWidthM: number;
  minPlateM2: number;
  efficiency: number;
  unitM2: number | null;
}

/** Design assumptions (not law); editable in the UI. */
export const PROGRAMS: Record<BuildingType, Program> = {
  condo: { groundFloorM: 4.5, floorToFloorM: 3.0, towerPlateM2: 900, podiumFloors: 4, minPlateWidthM: 6, minPlateM2: 150, efficiency: 0.72, unitM2: 35 },
  office: { groundFloorM: 4.5, floorToFloorM: 4.0, towerPlateM2: 1500, podiumFloors: 4, minPlateWidthM: 6, minPlateM2: 150, efficiency: 0.8, unitM2: null },
  hotel: { groundFloorM: 4.5, floorToFloorM: 3.2, towerPlateM2: 1100, podiumFloors: 4, minPlateWidthM: 6, minPlateM2: 150, efficiency: 0.65, unitM2: 32 },
};

export type RegimeId = 'low' | 'high';

export interface RunInput {
  plot: LonLat[];
  frontages: Frontage[];
  buildingType: BuildingType;
  zone: string;
  packs: Pack[];
  selection?: Record<string, string>;
  disabled?: string[]; // rule ids switched off (study mode)
  regime?: RegimeId | 'auto';
  program?: Partial<Program>;
}

// ---------------------------------------------------------------- outputs
export interface Band { z0: number; z1: number; polys: LonLat[][][] }
export interface CheckRow { rule: string; check: string; actual: string; limit: string; pass: boolean; source: string }
export interface Floor { level: number; z0: number; z1: number; areaM2: number; polys: LonLat[][][] }
export interface Scheme {
  id: 'A' | 'B';
  name: string;
  floors: Floor[];
  gfaM2: number;
  heightM: number;
  footprintM2: number;
  openSpaceM2: number;
  sellableM2: number;
  units: number | null;
  checks: CheckRow[];
  pass: boolean;
}
export interface Regime {
  id: RegimeId;
  name: string;
  eligible: boolean;
  reason: string;
  gfaCapM2: number;
  gfaLimits: { rule: string; label: string; valueM2: number }[];
  bindingGfa: string;
  heightCapM: number | null;
  envelopeHeightM: number;
  bindingHeight: string;
  footprintM2: number;
  volumeM3: number;
  envelope: Band[];
}
export interface RuleRow { id: string; label: string; limit: string; forThisPlot: string; binding: boolean; clause: string; source: string | null; verified: string; pack: string }
export interface RunResult {
  ok: true;
  engineVersion: string;
  rulesetHash: string;
  packs: string[];
  plotAreaM2: number;
  plotThai: { rai: number; ngan: number; wah: number };
  widestRoadM: number;
  frontageOnWidestM: number;
  rules: RuleRow[];
  regimes: Regime[];
  selectedRegime: RegimeId | null;
  schemes: Scheme[];
  ms: number;
}
export interface RunError { ok: false; error: string; code: string }

// ---------------------------------------------------------------- engine
interface Edge { a: XY; b: XY; type: 'road' | 'side'; width: number; frontage: number | null }

const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

export function run(input: RunInput): RunResult | RunError {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const ll = openRing(input.plot);
  if (ll.length < 3) return { ok: false, code: 'too-few-points', error: 'The plot needs at least 3 corners.' };
  const frame = makeFrame(ll);
  let ring = ll.map((p) => toLocal(frame, p));
  if (!isSimple(ring)) return { ok: false, code: 'self-intersecting', error: 'The plot outline crosses itself. Move a corner so the edges do not cross.' };
  const A = Math.abs(signedArea(ring));
  if (A < 50) return { ok: false, code: 'too-small', error: 'The plot is smaller than 50 m².' };

  const rs = resolveRules(input.packs, { zone: input.zone, buildingType: input.buildingType, selection: input.selection, disabled: input.disabled });
  const R = rs.rules;
  const prog: Program = { ...PROGRAMS[input.buildingType], ...input.program };

  // edges
  const edgeFront = new Map<number, number>();
  input.frontages.forEach((f, fi) => f.edges.forEach((e) => edgeFront.set(e, fi)));
  const edges: Edge[] = ring.map((a, i) => {
    const fi = edgeFront.get(i);
    const f = fi !== undefined ? input.frontages[fi] : null;
    return { a, b: ring[(i + 1) % ring.length], type: f ? 'road' : 'side', width: f ? f.widthM : 0, frontage: fi ?? null };
  });
  const plot: MultiPoly = [[ring]];

  const roadFronts = input.frontages.filter((f) => f.edges.length && f.widthM > 0);
  const widest = roadFronts.reduce((m, f) => Math.max(m, f.widthM), 0);
  const widestFronts = roadFronts.filter((f) => f.widthM === widest);
  const frontageLen = widestFronts.reduce((s, f) => s + f.edges.reduce((t, e) => t + segLength(edges[e].a, edges[e].b), 0), 0);
  const connects = widestFronts.some((f) => f.connectsToMainRoad);

  const thrH = R.highrise_threshold?.value ?? 23;
  const thrA = R.extra_large_threshold?.value ?? 10000;

  // ---- setbacks at height z (the core of the envelope)
  function setback(e: Edge, z: number): number {
    let d = 0;
    if (e.type === 'side') {
      const low = R.side_setback_low, mid = R.side_setback_mid;
      if (low && z <= low.heightBand[1] + 1e-9) d = Math.max(d, low.value);
      if (mid && z > mid.heightBand[0] + 1e-9) d = Math.max(d, mid.value);
    } else {
      const fs = R.front_setback;
      if (fs) {
        for (const t of fs.tiers) {
          if (e.width < t.roadMax) {
            if (t.fromCentreline !== undefined) d = Math.max(d, t.fromCentreline - e.width / 2);
            else if (t.ratioOfWidth !== undefined) d = Math.max(d, t.ratioOfWidth * e.width);
            else d = Math.max(d, t.value);
            break;
          }
        }
      }
      const sp = R.sky_plane;
      if (sp) d = Math.max(d, z / sp.ratio - e.width);
    }
    const hs = R.highrise_setback;
    if (hs && z > hs.heightBand[0] + 1e-9) d = Math.max(d, hs.value);
    return Math.max(0, d);
  }

  const cache = new Map<number, MultiPoly>();
  function slice(z: number): MultiPoly {
    const k = Math.round(z * 1000);
    const hit = cache.get(k);
    if (hit) return hit;
    const strips = segmentStrips(edges.map((e) => ({ a: e.a, b: e.b, d: setback(e, z) })));
    const s = strips.length ? difference(plot, strips) : plot;
    cache.set(k, s);
    return s;
  }

  const toLL = (mp: MultiPoly): LonLat[][][] => mp.map((poly) => poly.map((r) => r.map((p) => toLonLat(frame, p))));

  // ---- regimes
  const useOk = !R.use || R.use.value.includes(input.buildingType);
  const farCap = R.far ? R.far.value * A : Infinity;
  const narrow = !!R.narrow_road_cap && widest < R.narrow_road_cap.when.roadWidthLt;
  const access = R.highrise_access;

  function envelope(hCap: number): { bands: Band[]; top: number; foot: number; vol: number } {
    const top = Math.min(hCap, 400);
    const marks = new Set<number>([thrH, 9]);
    for (let z = 3; z < top; z += 3) marks.add(z);
    marks.add(top);
    const zs = [...marks].filter((z) => z > 0 && z <= top).sort((a, b) => a - b);
    const bands: Band[] = [];
    let z0 = 0, foot = 0, reached = 0, vol = 0;
    for (const z1 of zs) {
      const s = slice(z1 - 1e-6);
      if (isEmpty(s, 1)) break;
      if (!bands.length) foot = area(s);
      vol += area(s) * (z1 - z0);
      bands.push({ z0, z1, polys: toLL(s) });
      reached = z1;
      z0 = z1;
    }
    return { bands, top: reached, foot, vol };
  }

  const regimes: Regime[] = [];
  {
    // Low-rise: under 23 m and under 10,000 m2
    const limits = [
      { rule: 'far', label: 'FAR', valueM2: farCap },
      { rule: 'extra_large_threshold', label: 'Low-rise: under 10,000 m²', valueM2: thrA - 1 },
    ];
    const cap = Math.min(...limits.map((l) => l.valueM2));
    const reasons: string[] = [];
    if (!useOk) reasons.push(`${input.buildingType} is not permitted in zone ${input.zone}`);
    if (!roadFronts.length) reasons.push('the plot has no road frontage');
    const env = envelope(thrH - 0.01);
    regimes.push({
      id: 'low', name: 'Low-rise (under 23 m)', eligible: !reasons.length, reason: reasons.join('; ') || 'Eligible',
      gfaCapM2: cap, gfaLimits: limits, bindingGfa: limits.find((l) => l.valueM2 === cap)!.rule,
      heightCapM: thrH, envelopeHeightM: env.top, bindingHeight: env.top >= thrH - 3.1 ? 'highrise_threshold' : 'setbacks', footprintM2: env.foot, volumeM3: env.vol, envelope: env.bands,
    });
  }
  {
    const reasons: string[] = [];
    if (!useOk) reasons.push(`${input.buildingType} is not permitted in zone ${input.zone}`);
    if (narrow) reasons.push(`the road is ${fmt(widest, 1)} m; under ${R.narrow_road_cap.when.roadWidthLt} m caps height at 23 m`);
    const tier0 = access?.tiers?.[0];
    if (tier0 && widest < tier0.minRoad && !narrow) reasons.push(`high-rise needs a road of at least ${tier0.minRoad} m`);
    if (tier0 && frontageLen < tier0.minFrontage) reasons.push(`frontage on the widest road is ${fmt(frontageLen, 1)} m; high-rise needs ${tier0.minFrontage} m`);
    if (roadFronts.length && !connects) reasons.push('road connection to a main road is not confirmed');
    if (!roadFronts.length) reasons.push('the plot has no road frontage');
    const limits = [{ rule: 'far', label: 'FAR', valueM2: farCap }];
    if (access) {
      const ok = access.tiers.filter((t: any) => widest >= t.minRoad).map((t: any) => t.gfaMax);
      const accessCap = ok.length ? Math.max(...ok) : 0;
      if (Number.isFinite(accessCap) && accessCap < 1e11) limits.push({ rule: 'highrise_access', label: `Road under ${access.tiers[1]?.minRoad ?? '?'} m: up to ${fmt(accessCap)} m²`, valueM2: accessCap });
    }
    const cap = Math.min(...limits.map((l) => l.valueM2));
    const env = reasons.length ? { bands: [] as Band[], top: 0, foot: 0, vol: 0 } : envelope(400);
    regimes.push({
      id: 'high', name: 'High-rise (23 m and over)', eligible: !reasons.length, reason: reasons.join('; ') || 'Eligible',
      gfaCapM2: cap, gfaLimits: limits, bindingGfa: limits.find((l) => l.valueM2 === cap)!.rule,
      heightCapM: null, envelopeHeightM: env.top, bindingHeight: R.sky_plane ? 'sky_plane' : 'setbacks', footprintM2: env.foot, volumeM3: env.vol, envelope: env.bands,
    });
  }

  // choose regime
  const eligible = regimes.filter((r) => r.eligible);
  let selected: Regime | null = null;
  if (input.regime && input.regime !== 'auto') selected = regimes.find((r) => r.id === input.regime && r.eligible) ?? null;
  if (!selected && eligible.length) selected = eligible.reduce((a, b) => (b.gfaCapM2 > a.gfaCapM2 ? b : a));

  // ---- schemes
  const schemes: Scheme[] = [];
  if (selected) {
    const high = selected.id === 'high';
    const hCap = high ? 400 : thrH - 0.01;
    const gfaCap = selected.gfaCapM2;
    const openNeed = Math.max(R.osr ? R.osr.value * gfaCap : 0, high && R.open_land_residential ? R.open_land_residential.value * A : 0);
    const coverMax = Math.max(0, A - openNeed);

    const usable = (p: MultiPoly) => {
      const q = openingWidth(p, prog.minPlateWidthM);
      return isEmpty(q, prog.minPlateM2) ? null : q;
    };

    function stack(id: 'A' | 'B', name: string, plateFn: (i: number, env: MultiPoly, prev: MultiPoly | null) => MultiPoly | null): Scheme {
      const floors: { level: number; z0: number; z1: number; mp: MultiPoly; a: number }[] = [];
      let z = 0, gfa = 0, prev: MultiPoly | null = null;
      for (let i = 0; i < 200; i++) {
        const z1 = z + (i === 0 ? prog.groundFloorM : prog.floorToFloorM);
        if (z1 > hCap + 1e-9) break;
        const env = slice(z1);
        const raw = plateFn(i, env, prev);
        if (!raw) break;
        const plate = usable(raw);
        if (!plate) break;
        const a = area(plate);
        if (gfa + a > gfaCap + 1e-6) break;
        floors.push({ level: i + 1, z0: z, z1, mp: plate, a });
        gfa += a;
        prev = plate;
        z = z1;
      }
      const foot = floors.length ? floors[0].a : 0;
      const sellable = gfa * prog.efficiency;
      const sch: Scheme = {
        id, name,
        floors: floors.map((f) => ({ level: f.level, z0: f.z0, z1: f.z1, areaM2: f.a, polys: toLL(f.mp) })),
        gfaM2: gfa, heightM: z, footprintM2: foot, openSpaceM2: A - foot, sellableM2: sellable,
        units: prog.unitM2 ? Math.floor(sellable / prog.unitM2) : null, checks: [], pass: false,
      };
      sch.checks = check(sch, floors.map((f) => f.mp), high);
      sch.pass = sch.checks.every((c) => c.pass);
      return sch;
    }

    const src = (id: string) => (R[id] ? `${R[id].clause} (${R[id].pack})` : 'derived');
    function check(s: Scheme, plates: MultiPoly[], highRegime: boolean): CheckRow[] {
      const rows: CheckRow[] = [];
      const row = (rule: string, chk: string, actual: string, limit: string, pass: boolean) => rows.push({ rule, check: chk, actual, limit, pass, source: src(rule) });
      row('viable', 'At least one usable floor fits', `${s.floors.length} floors`, '≥ 1', s.floors.length >= 1);
      if (R.use) row('use', 'Use permitted in zone', input.buildingType, R.use.value.join(', '), useOk);
      if (R.far) row('far', 'Total floor area within FAR', `${fmt(s.gfaM2)} m²`, `${fmt(farCap)} m²`, s.gfaM2 <= farCap + 1e-6);
      if (R.osr) { const need = R.osr.value * s.gfaM2; row('osr', 'Open space ≥ OSR × floor area', `${fmt(s.openSpaceM2)} m²`, `${fmt(need)} m²`, s.openSpaceM2 >= need - 1e-6); }
      const isHigh = s.heightM >= thrH;
      if (!highRegime) {
        row('highrise_threshold', 'Height under 23 m (low-rise)', `${fmt(s.heightM, 1)} m`, `< ${thrH} m`, s.heightM < thrH);
        row('extra_large_threshold', 'Floor area under 10,000 m² (low-rise)', `${fmt(s.gfaM2)} m²`, `< ${fmt(thrA)} m²`, s.gfaM2 < thrA);
      }
      if (narrow) row('narrow_road_cap', 'Road under 10 m: height and floor area', `${fmt(s.heightM, 1)} m, ${fmt(s.gfaM2)} m²`, `< ${R.narrow_road_cap.maxHeight} m, < ${fmt(R.narrow_road_cap.maxGfa)} m²`, s.heightM < R.narrow_road_cap.maxHeight && s.gfaM2 < R.narrow_road_cap.maxGfa);
      if (isHigh && R.open_land_residential) { const need = R.open_land_residential.value * A; row('open_land_residential', 'High-rise residential: open land', `${fmt(s.openSpaceM2)} m²`, `${fmt(need)} m²`, s.openSpaceM2 >= need - 1e-6); }
      if (isHigh && access) {
        const tier = access.tiers.find((t: any) => s.gfaM2 <= t.gfaMax) ?? access.tiers[access.tiers.length - 1];
        row('highrise_access', 'High-rise: frontage, road width, connection', `${fmt(frontageLen, 1)} m on a ${fmt(widest, 1)} m road${connects ? '' : ', connection unconfirmed'}`,
          `≥ ${tier.minFrontage} m on ≥ ${tier.minRoad} m`, frontageLen >= tier.minFrontage && widest >= tier.minRoad && connects);
      }
      // independent geometric check: every plate keeps every edge distance at its top height, and stays in the plot
      let worst = Infinity, outside = 0;
      plates.forEach((p, i) => {
        const z1 = s.floors[i].z1;
        for (const e of edges) worst = Math.min(worst, ringsSegDist(rings(p), e.a, e.b) - setback(e, z1));
        outside = Math.max(outside, area(difference(p, plot)));
      });
      rows.push({ rule: 'setbacks', check: 'Setbacks and sky-plane met on every floor', actual: Number.isFinite(worst) ? `min margin ${fmt(worst, 2)} m` : 'n/a', limit: '≥ 0 m', pass: plates.length === 0 || worst >= -0.02, source: [R.side_setback_low, R.front_setback, R.sky_plane, R.highrise_setback].filter(Boolean).map((r) => r!.clause).join('; ') });
      rows.push({ rule: 'inside', check: 'Every floor inside the plot', actual: `${fmt(outside, 2)} m² outside`, limit: '0 m²', pass: outside < 0.01, source: 'derived' });
      const sum = s.floors.reduce((t, f) => t + f.areaM2, 0);
      rows.push({ rule: 'sum', check: 'Floor plates add up to the total', actual: `${fmt(sum, 1)} m²`, limit: `${fmt(s.gfaM2, 1)} m²`, pass: Math.abs(sum - s.gfaM2) < 0.01, source: 'derived' });
      return rows;
    }

    schemes.push(
      stack('A', 'A · Podium + tower', (i, env, prev) => {
        if (i === 0) return shrinkToArea(env, coverMax);
        const base = intersection(prev!, env);
        if (i < prog.podiumFloors || !high) return base;
        if (i === prog.podiumFloors) return shrinkToArea(base, prog.towerPlateM2);
        return base;
      }),
    );
    schemes.push(
      stack('B', 'B · Stepped slab', (i, env, prev) => {
        if (i === 0) return shrinkToArea(env, Math.min(coverMax, 0.6 * area(env)));
        return intersection(prev!, env);
      }),
    );
  }

  // ---- rules table
  const bindingSet = new Set<string>([selected?.bindingGfa ?? '', selected?.bindingHeight ?? '']);
  const lim = (id: string): [string, string] => {
    const r = R[id];
    switch (id) {
      case 'far': return [`${r.value} × plot area`, `${fmt(farCap)} m² max floor area`];
      case 'osr': return [`${r.value * 100}% of floor area`, selected ? `${fmt(r.value * selected.gfaCapM2)} m² open at max floor area` : '-'];
      case 'use': return [r.value.join(', '), useOk ? 'permitted' : 'not permitted'];
      case 'highrise_threshold': return [`${r.value} m`, 'splits low-rise and high-rise'];
      case 'extra_large_threshold': return [`${fmt(r.value)} m²`, 'low-rise must stay under it'];
      case 'side_setback_low': case 'side_setback_mid': return [`${r.value} m`, 'side and rear edges'];
      case 'front_setback': return ['by road width', roadFronts.map((f) => `${f.roadName ?? 'road'} ${f.widthM} m → ${fmt(setback({ a: [0, 0], b: [0, 0], type: 'road', width: f.widthM, frontage: 0 }, 0), 1)} m`).join('; ') || 'no road edge'];
      case 'sky_plane': return [`height ≤ ${r.ratio} × distance`, roadFronts.length ? `${fmt(r.ratio * widest, 0)} m at the road edge, rising inward` : '-'];
      case 'highrise_setback': return [`${r.value} m above 23 m`, 'all edges'];
      case 'highrise_access': return r.tiers.map((t: any) => `≥${t.minFrontage} m on ≥${t.minRoad} m`).slice(0, 2).join(' / ') ? [`frontage ≥ ${r.tiers[0].minFrontage} m, road ≥ ${r.tiers[0].minRoad} m (≥ ${r.tiers[1].minRoad} m over ${fmt(r.tiers[0].gfaMax)} m²)`, `${fmt(frontageLen, 1)} m on ${fmt(widest, 1)} m`] : ['', ''];
      case 'open_land_residential': return [`${r.value * 100}% of plot`, `${fmt(r.value * A)} m² (high-rise)`];
      case 'narrow_road_cap': return [`under ${r.maxHeight} m and ${fmt(r.maxGfa)} m²`, narrow ? 'applies: road under 10 m' : 'does not apply'];
      default: return [String(r.value ?? ''), ''];
    }
  };
  const order = ['use', 'far', 'osr', 'highrise_threshold', 'extra_large_threshold', 'narrow_road_cap', 'front_setback', 'sky_plane', 'side_setback_low', 'side_setback_mid', 'highrise_setback', 'highrise_access', 'open_land_residential'];
  const ruleRows: RuleRow[] = order.filter((id) => R[id]).map((id) => {
    const [limit, forThisPlot] = lim(id);
    return { id, label: R[id].label, limit, forThisPlot, binding: bindingSet.has(id), clause: R[id].clause, source: R[id].source ?? null, verified: R[id].verified, pack: R[id].pack };
  });

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    ok: true, engineVersion: ENGINE_VERSION, rulesetHash: rs.hash, packs: rs.packs,
    plotAreaM2: A, plotThai: toRaiNganWah(A), widestRoadM: widest, frontageOnWidestM: frontageLen,
    rules: ruleRows, regimes, selectedRegime: selected?.id ?? null, schemes, ms: Math.round(t1 - t0),
  };
}

export type { Frame };
