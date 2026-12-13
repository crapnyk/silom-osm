// Floor plans of an option: cores sized for lifts and the fire-escape rules, units along the facade, a ground
// floor with an entrance lobby and a drop-off. Figures come from the plans, and the fire-escape rows from the rules.
import { describe, expect, it } from 'vitest';
import type { FloorPlanSet, LonLat, PlanLevel, Scheme } from '@massing/contracts';
import { area, difference, intersection, type MultiPoly, toLocal, union } from '@massing/geometry';
import { catalog, engine, go, ll, origin, packs, polygon, road } from './helpers';

const PLOT = ll([[0, 0], [70, 0], [70, 60], [0, 60]]);
const ROADS = [road([0], 30)];

function plans(s: Scheme, plot = PLOT, buildingType = 'condo'): FloorPlanSet {
  const r = engine.floorPlans(
    { plot, frontages: ROADS, buildingType, zone: 'P5', packs, program: catalog.resolve(buildingType)! },
    { id: s.id, regime: s.regime, heightM: s.heightM, floors: s.floors, site: s.site },
  );
  if ('ok' in r) throw new Error(r.error);
  return r;
}

const local = (polys: LonLat[][][]): MultiPoly => polys.map((poly) => poly.map((ring) => ring.map((p) => toLocal(origin, p))));
const kinds = (l: PlanLevel) => new Set(l.spaces.map((s) => s.kind));
const inBuilding = (l: PlanLevel) => l.spaces.filter((s) => s.kind !== 'drop-off');
const scheme = (r: ReturnType<typeof go>, id: string) => r.schemes.find((s) => s.id === id)!;

describe('floor plans', () => {
  const run = go(PLOT, ROADS);

  it('a tower: every floor has two fire-escape stairs and lifts, the cores stack, and the rules pass', () => {
    const p = plans(scheme(run, 'high-shape-square-tower'));
    expect(p.core.stairs).toBeGreaterThanOrEqual(2);
    expect(p.core.lifts).toBeGreaterThanOrEqual(2);
    expect(p.checks.length).toBeGreaterThan(0);
    expect(p.checks.every((c) => c.pass)).toBe(true);
    expect(p.checks.map((c) => c.source).join()).toContain('mr33');
    const upper = p.levels.filter((l) => l.id !== 'G');
    for (const l of upper) {
      expect(l.spaces.filter((s) => s.kind === 'stair').length).toBeGreaterThanOrEqual(2);
      expect(kinds(l).has('lift')).toBe(true);
    }
    // the lifts stand in the same place on every floor they reach
    const lifts = (l: PlanLevel) => union(l.spaces.filter((s) => s.kind === 'lift').flatMap((s) => local(s.polys as LonLat[][][])));
    const [a, b] = [lifts(upper[0]), lifts(upper[upper.length - 1])];
    expect(area(difference(b, a))).toBeLessThan(0.5);
  });

  it('spaces fill each floor without overlapping or leaving it', () => {
    const s = scheme(run, 'high-podium-tower');
    const p = plans(s);
    const plates = new Map<number, MultiPoly>();
    let plate: MultiPoly = [];
    s.floors.forEach((f, i) => { if (f.polys) plate = local(f.polys as LonLat[][][]); plates.set(i, plate); });
    for (const l of p.levels) {
      const own = plates.get(l.floors[0])!;
      const parts = inBuilding(l).map((x) => local(x.polys as LonLat[][][]));
      const sum = parts.reduce((t, x) => t + area(x), 0);
      const all = union(parts.flat());
      expect(sum - area(all), `${l.name}: overlap`).toBeLessThan(1);
      expect(area(difference(all, own)), `${l.name}: outside the floor`).toBeLessThan(0.5);
      expect(area(all) / area(own), `${l.name}: floor covered`).toBeGreaterThan(0.95);
      expect(l.plateM2).toBeCloseTo(area(own), -1);
    }
  });

  it('units are about the planned size and add up to the net area', () => {
    const program = catalog.resolve('condo')!;
    const p = plans(scheme(run, 'high-slim-tower'));
    const typical = p.levels.find((l) => l.id !== 'G')!;
    const units = typical.spaces.filter((x) => x.kind === 'unit');
    expect(units.length).toBe(typical.units);
    for (const u of units) expect(u.areaM2).toBeGreaterThanOrEqual(program.unitM2! * 0.5);
    expect(units.reduce((t, u) => t + u.areaM2, 0)).toBeCloseTo(typical.netM2, 0);
    expect(p.efficiency).toBeGreaterThan(0.5);
    expect(p.efficiency).toBeLessThan(0.9);
  });

  it('the ground floor: lobby to the core, the rest in shops, a drop-off outside the door on the plot', () => {
    const s = scheme(run, 'high-podium-tower');
    const g = plans(s).levels[0];
    expect(g.id).toBe('G');
    expect(g.name).toBe('Ground floor');
    for (const k of ['lobby', 'amenity', 'stair', 'lift', 'drop-off'] as const) expect(kinds(g).has(k), k).toBe(true);
    const drop = local(g.spaces.find((x) => x.kind === 'drop-off')!.polys as LonLat[][][]);
    const ground = local(s.floors[0].polys as LonLat[][][]);
    expect(area(intersection(drop, ground))).toBeLessThan(0.5);
    expect(area(difference(drop, local([[PLOT]])))).toBeLessThan(0.5);
  });

  it('offices get open floors round the core, not units', () => {
    const r = go(PLOT, ROADS, { buildingType: 'office' });
    const p = plans(r.schemes.find((x) => x.variant.base && x.regime === 'high')!, PLOT, 'office');
    expect(p.units).toBeNull();
    const typical = p.levels.find((l) => l.id !== 'G')!;
    expect(kinds(typical).has('workspace')).toBe(true);
    expect(kinds(typical).has('unit')).toBe(false);
  });

  it('a long block gets extra stairs so no point is farther than the rules allow', () => {
    const plot = ll([[0, 0], [150, 0], [150, 40], [0, 40]]);
    const r = go(plot, ROADS, { footprint: polygon([[10, 14], [130, 14], [130, 28], [10, 28]]), maxHeightM: 20 });
    const s = r.schemes.find((x) => x.generator.id === 'custom-as-drawn')!;
    const p = plans(s, plot);
    const row = p.checks.find((c) => c.rule === 'fire_stairs_4_floors')!;
    expect(row.pass, row.actual).toBe(true);
    const upper = p.levels.find((l) => l.id !== 'G')!;
    expect(upper.spaces.filter((x) => x.kind === 'stair').length).toBeGreaterThanOrEqual(2);
  });
});

