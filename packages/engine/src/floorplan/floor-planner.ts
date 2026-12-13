// Stage (on request, one option at a time): floor plans. Floors that share a plate get one plan. Cores are sized
// from the lifts the floor area needs (an assumption) and the stairs the rules ask for, placed on the typical plate
// and kept in the same place on every floor so they stack. The ground floor gets an entrance lobby off the drop-off.
import type { CheckRow, FloorPlanOption, FloorPlanSet, PlanLevel, Program, Space, SpaceKind } from '@massing/contracts';
import { fmt } from '@massing/rules';
import {
  area, centroidOf, difference, intersection, isEmpty, type MultiPoly, offset, pointSegDist, rings, rotate, segLength, translate, union, type XY,
} from '@massing/geometry';
import type { CompiledRules } from '../compile/rule-compiler';
import type { Plot } from '../plot/plot';
import { type Core, placeCore, rect, spreadPoints } from './core';
import { LAYOUT, type Layout } from './layout';
import { escapeStairs, layoutPlate, type LocalSpace, type PlateLayout } from './plate-layout';

/** Floors sharing one plate. */
interface Group { floors: number[]; mp: MultiPoly; areaM2: number }

/** A core counts as standing in a plate when this share of it lies inside. */
const CORE_INSIDE_SHARE = 0.5;
const MIN_M2 = 0.5;

const LABELS: Record<SpaceKind, string> = {
  unit: 'Unit', workspace: 'Office space', lift: 'Lift', stair: 'Stair', 'lift-lobby': 'Lift lobby', corridor: 'Corridor',
  lobby: 'Entrance lobby', amenity: 'Shops and amenities', services: 'Services and storage', 'light-well': 'Light well (open to sky)',
  'drop-off': 'Drop-off',
};

const floorName = (floors: number[]) => (floors[0] === 0 ? 'Ground floor'
  : floors.length === 1 ? `Floor ${floors[0]}` : `Floors ${floors[0]}–${floors[floors.length - 1]}`);

export class FloorPlanner {
  constructor(
    private readonly plot: Plot,
    private readonly program: Program,
    private readonly compiled: CompiledRules,
    private readonly buildingType: string,
    private readonly highriseM: number,
    private readonly L: Layout = LAYOUT,
  ) {}

  plan(option: FloorPlanOption): FloorPlanSet {
    const groups = this.groups(option);
    const floorCount = option.floors.length;
    const highrise = option.heightM >= this.highriseM;
    const demand = this.compiled.constraints.escapeDemand(floorCount, highrise);
    const gfaM2 = option.floors.reduce((s, f) => s + f.areaM2, 0);

    // cores: sized for the whole building, placed on the plate most floors share
    const upper = groups.filter((g) => g.floors[0] > 0);
    const ref = upper.length ? upper.reduce((m, g) => (g.floors.length > m.floors.length ? g : m)) : groups[0];
    const lifts = this.liftCount(floorCount, gfaM2, highrise);
    const stairsPerCore = Math.max(1, demand?.stairs ?? 1);
    const refParts = ref.mp.map((poly) => [poly]).filter((p) => !isEmpty(p, this.program.minPlateM2 / 2));
    const refArea = refParts.reduce((s, p) => s + area(p), 0);
    const cores = refParts.flatMap((part) => {
      const share = refArea ? area(part) / refArea : 1;
      const own = lifts ? Math.max(this.minLifts(highrise), Math.round(lifts * share)) : 0;
      // many lifts: several cores, spread out, sharing the lifts
      const k = Math.max(1, Math.ceil(own / this.L.maxLiftsPerCore));
      return spreadPoints(part, k).map((at, i) => placeCore(part, Math.floor(own / k) + (i < own % k ? 1 : 0), stairsPerCore, this.L, at));
    });

    const spec = { unitM2: this.program.unitM2, unitDepthM: this.program.unitDepthM, corridorWidthM: this.program.corridorWidthM, demand };
    const laid = groups.map((g) => ({ g, layout: g.floors[0] === 0 ? this.ground(g.mp, cores, spec, option) : this.upper(g.mp, cores, spec) }));

    // totals over every floor, figures from the plans
    const units = this.program.unitM2 === null ? null : laid.reduce((s, x) => s + (x.g.floors[0] === 0 ? 0 : x.layout.units * x.g.floors.length), 0);
    const netM2 = laid.reduce((s, x) => s + x.layout.netM2 * x.g.floors.length, 0);
    const stairs = Math.min(...laid.map((x) => x.layout.stairs));
    const maxTravelM = Math.max(...laid.map((x) => x.layout.maxTravelM));
    const refLayout = laid.find((x) => x.g === ref)!.layout;
    const coreKinds: SpaceKind[] = ['lift', 'stair', 'lift-lobby'];

    return {
      schemeId: option.id,
      levels: this.shown(laid).map(({ g, layout }) => this.level(g, layout, demand !== null)),
      core: {
        lifts: cores.reduce((s, c) => s + c.lifts, 0),
        stairs: refLayout.stairs,
        areaM2: refLayout.spaces.filter((s) => coreKinds.includes(s.kind)).reduce((s, x) => s + area(x.mp), 0),
        liftBasis: lifts
          ? `1 lift per ${fmt(this.program.floorAreaPerLiftM2)} m² of floor area, at least ${this.minLifts(highrise)} per core (assumption)`
          : `no lifts under ${this.L.liftsFromFloors} floors (assumption)`,
        stairBasis: demand ? `${demand.stairs} or more per floor, none farther than ${fmt(demand.maxTravelM)} m: ${demand.ruleIds.map((id) => this.source(id)).join('; ')}` : 'one stair; no fire-escape rule applies',
      },
      units, netM2, efficiency: gfaM2 ? netM2 / gfaM2 : 0,
      checks: this.checks({ floors: floorCount, highrise, stairs, maxTravelM }),
      assumptions: [
        ...(this.program.unitM2 !== null ? [{ label: 'Unit size', value: `about ${fmt(this.program.unitM2)} m²` }] : []),
        { label: this.program.unitM2 !== null ? 'Unit depth' : 'Office depth', value: `${fmt(this.program.unitDepthM, 1)} m from the facade` },
        { label: 'Corridor width', value: `${fmt(this.program.corridorWidthM, 1)} m` },
        { label: 'Lift shaft · stair', value: `${this.L.liftShaftM.join(' × ')} m · ${this.L.stairM.join(' × ')} m` },
        { label: 'Drop-off', value: `${fmt(this.L.dropOff.lengthM)} × ${fmt(this.L.dropOff.depthM, 1)} m lay-by at the entrance` },
        { label: 'Escape distance', value: 'straight line from the facade to the nearest stair' },
      ],
    };
  }

  /** Floors grouped by plate; the ground floor always on its own. A floor sent as null repeats the one below. */
  private groups(option: FloorPlanOption): Group[] {
    const groups: Group[] = [];
    let mp: MultiPoly = [];
    // floors are numbered from the ground (0) up, by position
    option.floors.forEach((f, i) => {
      const fresh = f.polys !== null;
      if (fresh) mp = f.polys!.map((poly) => poly.map((ring) => this.plot.toLocalRing(ring)));
      const last = groups[groups.length - 1];
      if (!fresh && last && i > 1) last.floors.push(i);
      else groups.push({ floors: [i], mp, areaM2: f.areaM2 });
    });
    return groups.filter((g) => !isEmpty(g.mp, MIN_M2));
  }

  private minLifts(highrise: boolean) { return highrise ? this.L.minLifts.high : this.L.minLifts.low; }

  private liftCount(floors: number, gfaM2: number, highrise: boolean): number {
    if (floors < this.L.liftsFromFloors) return 0;
    return Math.max(this.minLifts(highrise), Math.ceil(gfaM2 / this.program.floorAreaPerLiftM2));
  }

  /** The cores standing in a plate polygon; one of its own (stairs only) when none does. */
  private coresIn(part: MultiPoly, cores: Core[], stairs: number): Core[] {
    const inside = cores
      .filter((c) => area(intersection(c.outline, part)) >= area(c.outline) * CORE_INSIDE_SHARE)
      .map((c) => ({ ...c, parts: c.parts.map((p) => ({ ...p, mp: intersection(p.mp, part) })).filter((p) => !isEmpty(p.mp, 0.1)) }));
    return inside.length ? inside : [placeCore(part, 0, stairs, this.L)];
  }

  private upper(mp: MultiPoly, cores: Core[], spec: Parameters<typeof layoutPlate>[2]): PlateLayout {
    const stairs = Math.max(1, spec.demand?.stairs ?? 1);
    return this.merge(mp.map((poly) => layoutPlate([poly], this.coresIn([poly], cores, stairs), spec, this.L)));
  }

  /** Ground floor: cores, an entrance lobby from the door nearest the driveway to the core, the rest in the
   * building type's ground-floor use, and a drop-off lay-by outside the door. */
  private ground(mp: MultiPoly, cores: Core[], spec: Parameters<typeof layoutPlate>[2], option: FloorPlanOption): PlateLayout {
    const stairs = Math.max(1, spec.demand?.stairs ?? 1);
    const arrival = this.arrivalPoint(option);
    const door = this.nearestOnBoundary(mp, arrival);
    const parts = mp.map((poly) => {
      const part: MultiPoly = [poly];
      const here = this.coresIn(part, cores, stairs);
      const coreSpaces: LocalSpace[] = here.flatMap((c) => c.parts.map((p) => ({ kind: p.kind, mp: p.mp })));
      const coreAll = union(coreSpaces.map((s) => s.mp).flat());
      const { added, maxTravelM } = escapeStairs(part, coreSpaces.filter((s) => s.kind === 'stair').map((s) => s.mp), here[0]?.angle ?? 0, spec.demand, this.L);
      const taken = union(coreAll, added.flat());
      // the lobby wraps the core and runs to the door (on the plate the door is on)
      let lobby = intersection(offset(coreAll, this.L.lobbyDepthM), part);
      if (door && this.onPart(door.point, part)) {
        const c = here[0]?.centre ?? centroidOf(part);
        const len = segLength(door.point, c);
        const ang = Math.atan2(c[1] - door.point[1], c[0] - door.point[0]);
        const hall = translate(rotate(rect(-0.5, len + 0.5, -this.L.lobbyWidthM / 2, this.L.lobbyWidthM / 2), ang), door.point);
        lobby = union(lobby, intersection(hall, part));
      }
      lobby = difference(lobby, taken);
      const use = difference(difference(part, taken), lobby);
      const spaces: LocalSpace[] = [
        { kind: 'amenity', mp: use }, { kind: 'lobby', mp: lobby }, ...coreSpaces, ...added.map((s) => ({ kind: 'stair' as const, mp: s })),
      ];
      return { spaces: spaces.filter((s) => !isEmpty(s.mp, MIN_M2)), units: 0, netM2: area(use), stairs: coreSpaces.filter((s) => s.kind === 'stair').length + added.length, maxTravelM };
    });
    const merged = this.merge(parts);
    if (door) {
      const dropOff = this.dropOff(mp, door);
      if (!isEmpty(dropOff, MIN_M2)) merged.spaces.push({ kind: 'drop-off', mp: dropOff });
    }
    return merged;
  }

  /** Where cars arrive: the end of the driveway on the site plan, else the middle of the widest road edge. */
  private arrivalPoint(option: FloorPlanOption): XY {
    const drive = option.site.zones.find((z) => z.kind === 'driveway');
    if (drive) return centroidOf(drive.polys.map((poly) => poly.map((ring) => this.plot.toLocalRing(ring))));
    const road = this.plot.mainRoadEdge();
    if (road) return [(road.a[0] + road.b[0]) / 2, (road.a[1] + road.b[1]) / 2];
    return centroidOf(this.plot.polygon);
  }

  /** The point of a plate's outline nearest a point, with the outline edge it lies on. */
  private nearestOnBoundary(mp: MultiPoly, p: XY): { point: XY; a: XY; b: XY } | null {
    let best: { point: XY; a: XY; b: XY; d: number } | null = null;
    for (const poly of mp) {
      const ring = poly[0];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
        const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len2)) : 0;
        const q: XY = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        const d = segLength(p, q);
        if (!best || d < best.d) best = { point: q, a, b, d };
      }
    }
    return best;
  }

  private onPart(p: XY, part: MultiPoly): boolean {
    return rings(part).some((r) => r.some((a, i) => pointSegDist(p, a, r[(i + 1) % r.length]) < 0.05));
  }

  /** A lay-by along the facade at the door, on open ground inside the plot. */
  private dropOff(mp: MultiPoly, door: { point: XY; a: XY; b: XY }): MultiPoly {
    const ang = Math.atan2(door.b[1] - door.a[1], door.b[0] - door.a[0]);
    const { lengthM, depthM } = this.L.dropOff;
    const both = [rect(-lengthM / 2, lengthM / 2, 0, depthM), rect(-lengthM / 2, lengthM / 2, -depthM, 0)]
      .map((r) => difference(intersection(translate(rotate(r, ang), door.point), this.plot.polygon), mp));
    return both.reduce((m, x) => (area(x) > area(m) ? x : m));
  }

  /** One layout from the layouts of a floor's separate polygons. */
  private merge(parts: PlateLayout[]): PlateLayout {
    return {
      spaces: parts.flatMap((p) => p.spaces),
      units: parts.reduce((s, p) => s + p.units, 0),
      netM2: parts.reduce((s, p) => s + p.netM2, 0),
      stairs: parts.length ? Math.min(...parts.map((p) => p.stairs)) : 0,
      maxTravelM: parts.length ? Math.max(...parts.map((p) => p.maxTravelM)) : 0,
    };
  }

  /** The plans to return: all of them, or the ground floor and the plates most floors share. */
  private shown<T extends { g: Group }>(laid: T[]): T[] {
    if (laid.length <= this.L.maxPlans) return laid;
    const [ground, ...rest] = laid;
    const keep = new Set([...rest].sort((a, b) => b.g.floors.length - a.g.floors.length).slice(0, this.L.maxPlans - 1));
    return [ground, ...rest.filter((x) => keep.has(x))];
  }

  private level(g: Group, layout: PlateLayout, fireRules: boolean): PlanLevel {
    const spaces: Space[] = layout.spaces.map((s) => ({
      kind: s.kind,
      label: s.kind === 'amenity' ? this.L.groundUse[this.buildingType] ?? this.L.groundUse.default
        : s.kind === 'stair' && fireRules ? 'Fire-escape stair' : LABELS[s.kind],
      areaM2: area(s.mp), polys: this.plot.toLonLat(s.mp),
    }));
    return {
      id: g.floors[0] === 0 ? 'G' : `L${g.floors[0]}`, name: floorName(g.floors), floors: g.floors, plateM2: g.areaM2,
      netM2: layout.netM2, units: this.program.unitM2 === null || g.floors[0] === 0 ? null : layout.units, spaces,
    };
  }

  private source(ruleId: string): string {
    const r = this.compiled.valid.find((v) => v.rule.id === ruleId)?.rule;
    return r ? `${r.clause} (${r.pack})` : ruleId;
  }

  /** Rows from the rules that test floor plans. */
  private checks(facts: { floors: number; highrise: boolean; stairs: number; maxTravelM: number }): CheckRow[] {
    const rows: CheckRow[] = [];
    for (const { rule, handler } of this.compiled.valid) {
      const r = handler.checkPlan?.(rule, facts, this.plot.facts);
      if (r) rows.push({ rule: rule.id, ...r, source: this.source(rule.id) });
    }
    return rows;
  }
}
