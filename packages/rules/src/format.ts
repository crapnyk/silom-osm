/** Numbers as the UI shows them: grouped thousands, fixed decimals. */
export const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
