import type { Footprint, Frontage, LonLat, Program, RegimeId, RulePack } from '@massing/contracts';
import type { PackSelection } from '@massing/rules';

/** Everything one engine run needs. The API resolves zone, packs and program before calling. */
export interface EngineInput {
  plot: LonLat[];
  frontages: Frontage[];
  buildingType: string;
  zone: string;
  packs: RulePack[];
  program: Program;
  selection?: PackSelection;
  disabled?: string[];
  regime?: RegimeId | 'auto';
  maxHeightM?: number; // the designer's own ceiling
  footprint?: Footprint; // the designer's own ground-floor shapes
}
