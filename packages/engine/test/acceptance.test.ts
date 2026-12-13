import { describe, expect, it } from 'vitest';
import { DesignResult } from '@massing/contracts';
import { go, ll, packs, road, tryRun, withDraft } from './helpers';

const RECT = ll([[0, 0], [40, 0], [40, 60], [0, 60]]);
const L = ll([[0, 0], [60, 0], [60, 25], [25, 25], [25, 60], [0, 60]]);
const THIN = ll([[0, 0], [8, 0], [8, 80], [0, 80]]);
const CORNER = ll([[0, 0], [50, 0], [50, 45], [0, 45]]);

const allPass = (r: DesignResult) => r.schemes.every((s) => s.pass);
const high = (r: DesignResult) => r.regimes.find((g) => g.id === 'high')!;

describe('acceptance', () => {
  it('AT-01 rectangle on a 30 m road: FAR binds, both schemes pass', () => {
    const r = go(RECT, [road([0], 30)]);
    expect(r.plotAreaM2).toBeCloseTo(2400, 0);
    expect(high(r).eligible).toBe(true);
    expect(high(r).gfaCapM2).toBeCloseTo(24000, 0);
    expect(r.selectedRegime).toBe('high');
    expect(allPass(r)).toBe(true);
    expect(r.schemes[0].gfaM2).toBeGreaterThan(20000);
    expect(r.schemes[0].gfaM2).toBeLessThanOrEqual(24000);
  });

  it('AT-02 road narrowed to 8 m: high-rise ineligible, low-rise under 23 m and 10,000 m2', () => {
    const r = go(RECT, [road([0], 8)]);
    expect(high(r).eligible).toBe(false);
    expect(r.selectedRegime).toBe('low');
    for (const s of r.schemes) {
      expect(s.heightM).toBeLessThan(23);
      expect(s.gfaM2).toBeLessThan(10000);
    }
    expect(allPass(r)).toBe(true);
  });

  it('AT-03 concave L: envelope follows the plot, no violations', () => {
    const r = go(L, [road([0], 30)]);
    expect(r.plotAreaM2).toBeCloseTo(2375, 0);
    expect(allPass(r)).toBe(true);
  });

  it('AT-04 thin plot: no usable floor, reported not crashed', () => {
    const r = go(THIN, [road([0], 12)]);
    for (const s of r.schemes) {
      expect(s.floors.length).toBe(0);
      expect(s.checks.find((c) => c.rule === 'viable')!.pass).toBe(false);
    }
  });

  it('AT-05 corner plot: both roads apply, all pass', () => {
    const r = go(CORNER, [road([0], 30), road([3], 12)]);
    expect(allPass(r)).toBe(true);
    expect(high(r).envelopeHeightM).toBeGreaterThan(60);
  });

  it('AT-07 self-intersecting outline is rejected with a clear message', () => {
    const r = tryRun(ll([[0, 0], [40, 40], [40, 0], [0, 40]]), [road([0], 30)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('self-intersecting');
  });

  it('AT-08 building type changes floor-to-floor and the open-land rule', () => {
    const c = go(RECT, [road([0], 30)]);
    const o = go(RECT, [road([0], 30)], { buildingType: 'office' });
    expect(o.schemes[0].floors.length).not.toBe(c.schemes[0].floors.length);
    expect(c.rules.some((x) => x.id === 'open_land_residential')).toBe(true);
    expect(o.rules.some((x) => x.id === 'open_land_residential')).toBe(false);
  });

  it('AT-10 switching each envelope rule off changes the envelope', () => {
    const base = go(CORNER, [road([0], 30), road([3], 12)]);
    for (const id of ['sky_plane', 'front_setback', 'side_setback_mid', 'highrise_setback']) {
      const r = go(CORNER, [road([0], 30), road([3], 12)], { disabled: [id] });
      expect(Math.abs(high(r).volumeM3 - high(base).volumeM3), id).toBeGreaterThan(100);
    }
  });

  it('AT-12 60-vertex plot: valid result', () => {
    const pts: [number, number][] = [];
    for (let i = 0; i < 60; i++) {
      const a = (2 * Math.PI * i) / 60;
      const rad = 38 + 8 * Math.sin(3 * a) + 2 * Math.sin(7 * a);
      pts.push([rad * Math.cos(a), rad * Math.sin(a)]);
    }
    const r = go(ll(pts), [road([44, 45, 46, 47, 48, 49], 30)]);
    expect(allPass(r)).toBe(true);
    // eslint-disable-next-line no-console
    console.log(`AT-12: ${r.ms} ms, GFA A ${Math.round(r.schemes[0].gfaM2)} m2`);
  }, 15_000); // validity, not speed: speed is tracked on its own (CLAUDE.md)

  it('every result matches the published DesignResult contract', () => {
    expect(() => DesignResult.parse(go(CORNER, [road([0], 30), road([3], 12)]))).not.toThrow();
  });

  it('R1 labels and thresholds follow the packs, not code', () => {
    const r = go(RECT, [road([0], 8)], withDraft('bca-definitions', (p) => {
      p.rules.find((x) => x.id === 'highrise_threshold')!.value = 25;
      p.rules.find((x) => x.id === 'extra_large_threshold')!.value = 12000;
    }));
    expect(r.regimes.find((g) => g.id === 'low')!.name).toBe('Low-rise (under 25 m)');
    const labels = r.schemes.flatMap((s) => s.checks.map((c) => c.check)).join(' | ');
    expect(labels).toContain('Height under 25 m');
    expect(labels).toContain('Floor area under 12,000 m²');
    expect(labels).not.toMatch(/23 m|10,000 m²/);
  });

  it('R1 missing threshold rules are an error, never a silent default', () => {
    const r = tryRun(RECT, [road([0], 30)], { packs: packs.filter((p) => p.manifest.id !== 'bca-definitions') });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('missing-rule');
  });

  it('R4 shipped packs are fully applied', () => {
    expect(go(RECT, [road([0], 30)]).ignoredRules).toEqual([]);
  });

  it('R4 a renamed rule still applies', () => {
    const r = go(RECT, [road([0], 30)], withDraft('bkk-plan', (p) => { p.rules.find((x) => x.id === 'far')!.id = 'plot_ratio'; }));
    expect(high(r).gfaCapM2).toBeCloseTo(24000, 0);
    expect(r.rules.some((x) => x.id === 'plot_ratio')).toBe(true);
  });

  it('R4 a new rule of a known kind changes the result with no code change', () => {
    const base = go(CORNER, [road([0], 30), road([3], 12)]);
    const r = go(CORNER, [road([0], 30), road([3], 12)], withDraft('mr55', (p) => {
      p.rules.push({ id: 'canal_setback_demo', label: 'Demo: 10 m from side boundaries', kind: 'setback', edge: 'side', distance: 10, clause: 'test only', verified: 'to-verify' });
    }));
    expect(high(r).volumeM3).toBeLessThan(high(base).volumeM3 - 100);
  });

  it('R4 an unsupported or malformed rule is reported, never silently dropped', () => {
    const r = go(RECT, [road([0], 30)], withDraft('mr55', (p) => {
      p.rules.push({ id: 'airport_cap', label: 'Airport height zone', kind: 'height-zone', clause: 'test only', verified: 'to-verify' });
      p.rules.push({ id: 'bad_setback', label: 'Broken setback', kind: 'setback', edge: 'side', clause: 'test only', verified: 'to-verify' });
    }));
    expect(r.ignoredRules.map((x) => x.id).sort()).toEqual(['airport_cap', 'bad_setback']);
    expect(r.ignoredRules.find((x) => x.id === 'airport_cap')!.reason).toContain('does not support kind');
  });

  it('ruleset hash is stable and changes with a new pack version', () => {
    const a = go(RECT, [road([0], 30)]);
    const b = go(RECT, [road([0], 30)]);
    expect(a.rulesetHash).toBe(b.rulesetHash);
    const c = go(RECT, [road([0], 30)], withDraft('bkk-plan', (p) => { p.rules.find((x) => x.id === 'far')!.value = 12; }));
    expect(c.rulesetHash).not.toBe(a.rulesetHash);
    expect(high(c).gfaCapM2).toBeCloseTo(28800, 0);
  });
});
