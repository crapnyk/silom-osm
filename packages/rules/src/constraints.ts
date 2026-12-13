// The engine's vocabulary. Handlers compile rules into constraints; the engine reads
// only constraints, never a rule, so it does not change when a pack or a kind is added.
import type { EdgeFacts } from './kinds/handler';

export type RegimeScope = 'all' | 'low' | 'high';
export type BuildingClass = 'highrise' | 'extra-large';

export interface GateContext {
  highriseHeightM: number;
  heightCappedBelowHighrise: boolean; // a height cap already keeps the plot low-rise
}

/** A condition that can rule a regime out; returns the reasons (empty = passes). */
export interface Gate { ruleId: string; scope: RegimeScope; reasons(ctx: GateContext): string[] }
/** An upper limit on total floor area. */
export interface FloorAreaLimit { ruleId: string; label: string; valueM2: number; scope: RegimeScope }
/** An upper limit on building height (strictly below). */
export interface HeightCap { ruleId: string; heightM: number }
/** Ground that must stay open, given a scheme's floor area and class. */
export interface OpenSpaceNeed { ruleId: string; needM2(floorAreaM2: number, highrise: boolean): number }
/** A distance the building keeps from a plot edge at height z. */
export interface EnvelopeLimit { ruleId: string; distance(edge: EdgeFacts, z: number): number; steps: number[]; shapesTop: boolean }
/** Garden (planted ground) an option needs, given its floor area. Met on the option's site plan. */
export interface GardenNeed { ruleId: string; needM2(floorAreaM2: number): number }
/** Ground that must stay clear of building, as a band this wide inside every plot edge (e.g. a fire lane). */
export interface GroundReserve { ruleId: string; label: string; widthM: number; scope: RegimeScope }
/** Fire-escape stairs a building needs once it has this many floors (or is in the rule's class). */
export interface FireEscapeNeed { ruleId: string; minStairs: number; maxTravelM: number; applies(floors: number, highrise: boolean): boolean }
/** What a floor plan must provide for escape: the most stairs and the shortest travel distance any applicable rule asks. */
export interface EscapeDemand { stairs: number; maxTravelM: number; ruleIds: string[] }
/** A value that defines a building class (e.g. the high-rise height). */
export interface ClassBoundary { ruleId: string; defines: BuildingClass; value: number }

export class ConstraintSet {
  readonly gates: Gate[] = [];
  readonly floorAreaLimits: FloorAreaLimit[] = [];
  readonly heightCaps: HeightCap[] = [];
  readonly openSpace: OpenSpaceNeed[] = [];
  readonly envelope: EnvelopeLimit[] = [];
  readonly classes: ClassBoundary[] = [];
  readonly groundReserves: GroundReserve[] = [];
  readonly gardenNeeds: GardenNeed[] = [];
  readonly fireEscapes: FireEscapeNeed[] = [];

  addGate(g: Gate) { this.gates.push(g); }
  addFloorAreaLimit(l: FloorAreaLimit) { this.floorAreaLimits.push(l); }
  addHeightCap(c: HeightCap) { this.heightCaps.push(c); }
  addOpenSpace(n: OpenSpaceNeed) { this.openSpace.push(n); }
  addEnvelopeLimit(e: EnvelopeLimit) { this.envelope.push(e); }
  addClassBoundary(b: ClassBoundary) { this.classes.push(b); }
  addGroundReserve(r: GroundReserve) { this.groundReserves.push(r); }
  addGardenNeed(n: GardenNeed) { this.gardenNeeds.push(n); }
  addFireEscape(n: FireEscapeNeed) { this.fireEscapes.push(n); }

  /** The largest garden any rule asks for at this floor area, or 0. */
  gardenNeedM2(floorAreaM2: number): number {
    return Math.max(0, ...this.gardenNeeds.map((n) => n.needM2(floorAreaM2)));
  }

  /** Escape stairs for a building of this many floors, or null when no rule asks for any. */
  escapeDemand(floors: number, highrise: boolean): EscapeDemand | null {
    const needs = this.fireEscapes.filter((n) => n.applies(floors, highrise));
    if (!needs.length) return null;
    return { stairs: Math.max(...needs.map((n) => n.minStairs)), maxTravelM: Math.min(...needs.map((n) => n.maxTravelM)), ruleIds: needs.map((n) => n.ruleId) };
  }

  /** The widest ground reserve for a regime, or 0. */
  groundReserveM(regime: Exclude<RegimeScope, 'all'>): number {
    return Math.max(0, ...this.inScope(this.groundReserves, regime).map((r) => r.widthM));
  }

  classBoundary(defines: BuildingClass): ClassBoundary | undefined {
    return this.classes.find((c) => c.defines === defines);
  }

  inScope<T extends { scope: RegimeScope }>(items: T[], regime: Exclude<RegimeScope, 'all'>): T[] {
    return items.filter((x) => x.scope === 'all' || x.scope === regime);
  }

  /** The binding distance from an edge at height z: the largest any envelope limit asks, never negative. */
  distanceAt(edge: EdgeFacts, z: number): number {
    let d = 0;
    for (const l of this.envelope) d = Math.max(d, l.distance(edge, z));
    return d;
  }

  /** Heights where the envelope can step. */
  envelopeSteps(): number[] {
    return this.envelope.flatMap((l) => l.steps);
  }
}
