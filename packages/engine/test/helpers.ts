// Shared test setup: the shipped rule packs from rules/, and a run helper with defaults.
import path from 'node:path';
import type { DesignError, DesignResult, Footprint, Frontage, LonLat, RulePack } from '@massing/contracts';
import { makeFrame, toLonLat, XY } from '@massing/geometry';
import { FileRuleSource } from '@massing/rules/node';
import { DesignEngine, type EngineInput, ProgramCatalog } from '../src';

export const packs: RulePack[] = await new FileRuleSource(path.resolve(__dirname, '../../../rules')).load();
export const engine = new DesignEngine();
export const catalog = new ProgramCatalog();

// Local metre shapes placed on Silom Road
export const origin = makeFrame([[100.53, 13.725]]);
export const ll = (pts: XY[]): LonLat[] => pts.map((p) => toLonLat(origin, p));
/** A footprint of one drawn polygon, from local corners. */
export const polygon = (pts: XY[]): Footprint => [{ kind: 'polygon', points: ll(pts) }];
export const road = (edges: number[], widthM: number, connects = true): Frontage => ({ edges, widthM, widthSource: 'user', connectsToMainRoad: connects });

export type RunOptions = Partial<Omit<EngineInput, 'plot' | 'frontages'>>;

export function tryRun(plot: LonLat[], frontages: Frontage[], extra: RunOptions = {}): DesignResult | DesignError {
  const buildingType = extra.buildingType ?? 'condo';
  return engine.run({ plot, frontages, buildingType, zone: 'P5', packs, program: catalog.resolve(buildingType)!, ...extra });
}

export function go(plot: LonLat[], frontages: Frontage[], extra: RunOptions = {}): DesignResult {
  const r = tryRun(plot, frontages, extra);
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** A draft copy of a shipped pack, selected in place of the original. */
export function withDraft(id: string, change: (p: RulePack) => void): RunOptions {
  const draft: RulePack = JSON.parse(JSON.stringify(packs.find((p) => p.manifest.id === id)));
  draft.manifest.version = '9999.0.0-test';
  draft.manifest.status = 'draft';
  change(draft);
  return { packs: [...packs, draft], selection: { [id]: '9999.0.0-test' } };
}
