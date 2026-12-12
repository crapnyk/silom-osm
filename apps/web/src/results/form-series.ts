// Chart colours for the design forms: fixed per form (never by rank), validated as an all-pairs set of three
// against the white panel (dataviz reference slots 1-3). Two sit below 3:1 on white, so every form is also
// named in text (legend, cards). A form beyond these three folds into the neutral "other" colour.
export const FORM_SERIES: Record<string, { color: string; label: string }> = {
  'podium-tower': { color: '#257de0', label: 'Podium + tower' },
  'stepped-slab': { color: '#f47230', label: 'Stepped slab' },
  'slim-tower': { color: '#00b894', label: 'Slim tower' },
};
export const OTHER_SERIES = { color: '#8a8f98', label: 'Other form' };

export const seriesOf = (generatorId: string) => FORM_SERIES[generatorId] ?? OTHER_SERIES;
