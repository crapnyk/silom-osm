// The feasibility journey as steps. Pure: which steps exist and which the user may open, from what is done.
import type { StepItem } from '../ui';

export const STEPS = [
  { id: 1, label: 'Brief' },
  { id: 2, label: 'Plot' },
  { id: 3, label: 'Roads' },
  { id: 4, label: 'Options' },
  { id: 5, label: 'Details' },
] as const;
export type StepId = (typeof STEPS)[number]['id'];

export interface Progress {
  briefReady: boolean; // a building use is chosen
  plotReady: boolean; // a buildable plot is selected or drawn
  hasResult: boolean; // options have been generated for this plot
  hasOption: boolean; // an option is selected
}

/** The furthest step the user may open. */
export function furthestStep(p: Progress): StepId {
  if (!p.briefReady) return 1;
  if (!p.plotReady) return 2;
  if (!p.hasResult) return 3;
  if (!p.hasOption) return 4;
  return 5;
}

export function stepItems(current: StepId, p: Progress): StepItem[] {
  const furthest = furthestStep(p);
  return STEPS.map((s) => ({
    id: s.id,
    label: s.label,
    state: s.id === current ? 'current' : s.id > furthest ? 'locked' : s.id < current ? 'done' : 'open',
  }));
}
