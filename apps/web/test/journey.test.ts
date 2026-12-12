import { describe, expect, it } from 'vitest';
import type { Site } from '@massing/contracts';
import { applySiteFilter, DEFAULT_FILTER } from '../src/sites/site-filter';
import { furthestStep, stepItems } from '../src/wizard/steps';

describe('journey steps', () => {
  const none = { briefReady: false, plotReady: false, hasResult: false, hasOption: false };

  it('unlocks one step at a time as work is done', () => {
    expect(furthestStep(none)).toBe(1);
    expect(furthestStep({ ...none, briefReady: true })).toBe(2);
    expect(furthestStep({ ...none, briefReady: true, plotReady: true })).toBe(3);
    expect(furthestStep({ briefReady: true, plotReady: true, hasResult: true, hasOption: true })).toBe(5);
    // a result without a plot does not skip ahead
    expect(furthestStep({ ...none, briefReady: true, hasResult: true, hasOption: true })).toBe(2);
  });

  it('marks earlier steps done, the current one current and later ones locked', () => {
    const items = stepItems(2, { ...none, briefReady: true });
    expect(items.map((s) => s.state)).toEqual(['done', 'current', 'locked', 'locked', 'locked']);
    // going back keeps reachable later steps open
    expect(stepItems(1, { briefReady: true, plotReady: true, hasResult: false, hasOption: false }).map((s) => s.state))
      .toEqual(['current', 'open', 'open', 'locked', 'locked']);
  });
});

describe('plot filters', () => {
  const site = (id: string, grade: Site['screen']['grade'], evidence: Site['screen']['groundEvidence'], floor: number, plot: number) =>
    ({ parcel: { id }, screen: { grade, groundEvidence: evidence, maxFloorAreaM2: floor, plotAreaM2: plot } }) as unknown as Site;
  const sites = [
    site('a', 'high-rise', 'osm-tagged', 5000, 900),
    site('b', 'low-rise', 'unmapped', 9000, 2000),
    site('c', 'not-buildable', 'osm-tagged', 0, 3000),
    site('d', 'high-rise', 'unmapped', 20000, 1500),
  ];
  const ids = (xs: Site[]) => xs.map((s) => s.parcel.id);

  it('shows buildable plots in the API order by default', () => {
    expect(ids(applySiteFilter(sites, DEFAULT_FILTER))).toEqual(['a', 'b', 'd']);
  });

  it('narrows to verified open land and re-sorts on request', () => {
    expect(ids(applySiteFilter(sites, { ...DEFAULT_FILTER, verifiedOnly: true }))).toEqual(['a']);
    expect(ids(applySiteFilter(sites, { ...DEFAULT_FILTER, sort: 'floor-area' }))).toEqual(['d', 'b', 'a']);
    expect(ids(applySiteFilter(sites, { ...DEFAULT_FILTER, grades: ['not-buildable'], sort: 'plot-area' }))).toEqual(['c']);
  });
});
