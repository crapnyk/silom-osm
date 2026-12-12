// The extension points: a new rule kind or design form plugs in without engine changes.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { RuleBase } from '@massing/contracts';
import { createDefaultRegistry, type RuleKindHandler } from '@massing/rules';
import { DesignEngine, createDefaultGenerators, ProgramCatalog, type SchemeGenerator } from '../src';
import { catalog, ll, packs, road, withDraft } from './helpers';

const RECT = ll([[0, 0], [40, 0], [40, 60], [0, 60]]);

describe('plugins', () => {
  it('a registered rule kind is compiled by its own handler', () => {
    const DemoCap = RuleBase.extend({ kind: z.literal('demo-floor-cap'), maxM2: z.number() });
    const handler: RuleKindHandler<z.infer<typeof DemoCap> & { pack: string }> = {
      kind: 'demo-floor-cap', schema: DemoCap, requirement: 'needs maxM2',
      compile: (rule, _plot, out) => out.addFloorAreaLimit({ ruleId: rule.id, label: rule.label, valueM2: rule.maxM2, scope: 'all' }),
      check: () => null,
      topic: 'floor-area', describe: (rule) => ({ limit: `${rule.maxM2} m²`, forThisPlot: '', meaning: '' }),
    };
    const engine = new DesignEngine(createDefaultRegistry().register(handler));
    const opts = withDraft('bkk-plan', (p) => { p.rules.push({ id: 'demo', label: 'Demo cap', kind: 'demo-floor-cap', maxM2: 5000, clause: 'test', verified: 'to-verify' }); });
    const r = engine.run({ plot: RECT, frontages: [road([0], 30)], buildingType: 'condo', zone: 'P5', program: catalog.resolve('condo')!, ...opts, packs: opts.packs! });
    if (!r.ok) throw new Error(r.error);
    expect(r.regimes.find((g) => g.id === 'high')!.gfaCapM2).toBe(5000);
    expect(r.ignoredRules).toEqual([]);
  });

  it('registering a kind twice is an error', () => {
    const registry = createDefaultRegistry();
    expect(() => registry.register({ ...({} as RuleKindHandler), kind: 'setback' })).toThrow(/already registered/);
  });

  it('a new generator adds a scheme with its own provenance', () => {
    const box: SchemeGenerator = {
      id: 'single-floor-test', version: '0.0.1', label: () => ({ name: 'One floor', summary: 'test' }),
      plate: (i, env) => (i === 0 ? env : null),
    };
    const engine = new DesignEngine(undefined, [...createDefaultGenerators(), box]);
    const r = engine.run({ plot: RECT, frontages: [road([0], 30)], buildingType: 'condo', zone: 'P5', packs, program: catalog.resolve('condo')! });
    if (!r.ok) throw new Error(r.error);
    const c = r.schemes.find((s) => s.id === 'high-single-floor-test')!;
    expect(c.floors.length).toBe(1);
    expect(c.generator).toEqual({ id: 'single-floor-test', version: '0.0.1' });
  });

  it('program assumptions come from data, with overrides', () => {
    const programs = new ProgramCatalog();
    expect(programs.list().map((p) => p.buildingType)).toEqual(['condo', 'office', 'hotel']);
    expect(programs.resolve('condo', { floorToFloorM: 3.5 })!.floorToFloorM).toBe(3.5);
    expect(programs.resolve('warehouse')).toBeNull();
  });
});
