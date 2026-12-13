// Layout values for floor plans: sizes of lifts, stairs and lobbies, and how a ground floor is used. Design choices,
// not law (the law's stairs and distances come from the rule packs); kept as data so they change without code.
import data from './layout.json';

export interface Layout {
  liftShaftM: [number, number]; // one lift shaft: width along the bank, depth
  liftLobbyM: number; // depth of the lobby the lifts open onto
  stairM: [number, number]; // one stair with its landings: width, length
  minLifts: { low: number; high: number }; // fewest passenger lifts once a building has lifts
  liftsFromFloors: number;
  maxLiftsPerCore: number; // more lifts than this get further cores, spread across the floor // buildings with fewer floors get stairs only
  wallM: number; // party wall between units
  minUnitDepthM: number; // units get no shallower than this to make room for a core
  minUnitShare: number; // a piece smaller than this share of a unit is storage, not a unit
  lobbyDepthM: number; // entrance lobby around the core on the ground floor
  lobbyWidthM: number; // entrance hall from the door to the core
  dropOff: { lengthM: number; depthM: number }; // the lay-by at the entrance
  groundUse: Record<string, string>; // what the rest of the ground floor holds, by building type ("default" otherwise)
  maxPlans: number; // most plan drawings returned for one option
}

export const LAYOUT = data as unknown as Layout;
