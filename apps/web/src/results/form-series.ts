// Chart colours for the kinds of building: fixed per family (never by rank), validated as an all-pairs set of three
// against the white panel (dataviz reference slots 1-3; a scatter carries at most three hues, as no fourth passes
// all-pairs). Two sit below 3:1 on white, so every form is also named in text (legend, hover card, cards).
// Forms from the footprint library share their family's colour and are drawn as diamonds, not circles. The designer's
// own footprint is ink, a reference mark rather than a fourth hue, drawn as a square.
import type { Scheme } from '@massing/contracts';

type GeneratorRef = Scheme['generator'];

export const FAMILY_SERIES: Record<string, { color: string; label: string }> = {
  podium: { color: '#257de0', label: 'Podium + tower' },
  block: { color: '#f47230', label: 'Slabs and blocks' },
  tower: { color: '#00b894', label: 'Towers' },
  custom: { color: '#0b0b0c', label: 'Your footprint' },
};
export const OTHER_SERIES = { color: '#8a8f98', label: 'Other form' };

export const seriesOf = (g: GeneratorRef) => (g.family && FAMILY_SERIES[g.family]) || OTHER_SERIES;
/** The designer's own footprint, as drawn or fitted. */
export const isCustom = (g: GeneratorRef) => g.family === 'custom';
/** A form made from a library shape (a Y, a courtyard) rather than cut from the envelope. */
export const isLibraryShape = (g: GeneratorRef) => Boolean(g.shape);
