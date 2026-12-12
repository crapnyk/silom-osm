import { SetbackRule, type HeightBand, type RoadTier } from '@massing/contracts';
import type { ConstraintSet } from '../../constraints';
import { fmt } from '../../format';
import type { EdgeFacts, PlotFacts, Resolved, RuleKindHandler } from '../handler';

type R = Resolved<SetbackRule>;

const EDGE_WORDS: Record<R['edge'], string> = { road: 'road edges', side: 'side and rear edges', rear: 'rear edges', all: 'all edges' };

/** Is height z inside the band? A band from 0 includes the ground. */
export function inBand(band: HeightBand | undefined, z: number): boolean {
  if (!band) return true;
  const [from, to] = band;
  return (from <= 0 || z > from + 1e-9) && (to === null || z <= to + 1e-9);
}

/** Distance a road-width tiered setback asks for on a road of this width. */
export function tieredDistance(tiers: RoadTier[], width: number): number {
  const t = tiers.find((x) => x.roadMax === null || width < x.roadMax);
  if (!t) return 0;
  if (t.fromCentreline !== undefined) return t.fromCentreline - width / 2;
  if (t.ratioOfWidth !== undefined) return t.ratioOfWidth * width;
  return t.distance ?? 0;
}

const edgeMatches = (ruleEdge: R['edge'], e: EdgeFacts) => ruleEdge === 'all' || (e.type === 'road' ? ruleEdge === 'road' : ruleEdge !== 'road');

/** A fixed or road-width tiered distance from one class of plot edge, optionally within a height band. */
export class SetbackHandler implements RuleKindHandler<R> {
  readonly kind = 'setback';
  readonly topic = 'setbacks' as const;
  readonly schema = SetbackRule;
  readonly requirement = 'needs edge, and distance or tiers by road width (tiers only on edge "road")';

  distance(rule: R, e: EdgeFacts, z: number): number {
    if (!edgeMatches(rule.edge, e) || !inBand(rule.heightBand, z)) return 0;
    return rule.tiers ? tieredDistance(rule.tiers, e.width) : (rule.distance ?? 0);
  }

  compile(rule: R, _plot: PlotFacts, out: ConstraintSet) {
    const band: (number | null)[] = rule.heightBand ?? [];
    const steps = band.filter((z): z is number => z !== null && z > 0);
    out.addEnvelopeLimit({ ruleId: rule.id, steps, shapesTop: false, distance: (e, z) => this.distance(rule, e, z) });
  }

  check() {
    return null; // checked geometrically on every floor by the engine
  }

  describe(rule: R, plot: PlotFacts) {
    const band = rule.heightBand;
    const where = band ? (band[0] > 0 ? ` above ${band[0]} m` : band[1] !== null ? ` up to ${band[1]} m` : '') : '';
    const part = where ? `The part of the building${where}` : 'The building';
    if (!rule.tiers) {
      return {
        limit: `${rule.distance} m${where}`, forThisPlot: EDGE_WORDS[rule.edge],
        meaning: `${part} must stay at least ${rule.distance} m from the plot's ${EDGE_WORDS[rule.edge]}. The strip left clear gives light, air and room for access around the building.`,
      };
    }
    const perRoad = plot.roads.map((f) => `${f.name ?? 'road'} ${f.widthM} m → ${fmt(Math.max(0, this.distance(rule, { type: 'road', width: f.widthM }, 0)), 1)} m`);
    return {
      limit: `by road width${where}`, forThisPlot: perRoad.join('; ') || 'no road edge',
      meaning: `${part} must stay back from each road by a distance that depends on the road's width${perRoad.length ? `: ${perRoad.join('; ')}` : ''}.`,
    };
  }
}
