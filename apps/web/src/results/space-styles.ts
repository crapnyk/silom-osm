// How floor-plan spaces look on the drawing and in its legend. Presentation only: each space's kind, label and area
// come from the engine. Fills are pale so labels stay readable; lifts and stairs are dark, as on architects' plans.
import type { SpaceKind } from '@massing/contracts';

export const SPACE_STYLE: Record<SpaceKind, { fill: string; stroke: string; dashed?: boolean }> = {
  unit: { fill: '#f6e3c6', stroke: '#b7834a' },
  workspace: { fill: '#f6e3c6', stroke: '#b7834a' },
  amenity: { fill: '#ece3f6', stroke: '#8b6bb8' },
  lobby: { fill: '#dbe8fb', stroke: '#3b74c4' },
  corridor: { fill: '#f7f7f6', stroke: '#c9c7c2' },
  'lift-lobby': { fill: '#e6e5e2', stroke: '#8f8d88' },
  lift: { fill: '#46464d', stroke: '#26262b' },
  stair: { fill: '#b9b9bf', stroke: '#3f3f46' },
  services: { fill: '#e9e9e9', stroke: '#9ca3af' },
  'light-well': { fill: '#ffffff', stroke: '#9ca3af', dashed: true },
  'drop-off': { fill: '#fbeea0', stroke: '#b08a12' },
};

/** Legend and schedule order: what people look for first. */
export const SPACE_ORDER: SpaceKind[] = ['unit', 'workspace', 'amenity', 'lobby', 'corridor', 'lift-lobby', 'lift', 'stair', 'services', 'light-well', 'drop-off'];
