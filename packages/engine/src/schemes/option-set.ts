// Turns the explored variants into the option set the user sees: one option per distinct building, and the best
// trade-offs marked. Pure functions over schemes; geometry comes in as a predicate.
import type { Scheme } from '@massing/contracts';

/** Buildings this close are the same option. */
const SAME = { gfaM2: 1, heightM: 0.05, footprintM2: 1 };

/** Drops repeats (a variant that the rules or the plot turned into a building already listed) and empty variants.
 * Base options win over variants, so each form's own option stays; order is otherwise kept. An empty base option
 * stays, to report that no floor fits. Equal figures are not enough to be the same building: sameGround, when
 * given, tells shapes and positions apart (an L and a U of one area, a tower at the front or the back). */
export function uniqueOptions(schemes: Scheme[], sameGround: (a: Scheme, b: Scheme) => boolean = () => true): Scheme[] {
  const same = (a: Scheme, b: Scheme) => a.regime === b.regime && Math.abs(a.gfaM2 - b.gfaM2) < SAME.gfaM2
    && Math.abs(a.heightM - b.heightM) < SAME.heightM && Math.abs(a.footprintM2 - b.footprintM2) < SAME.footprintM2
    && sameGround(a, b);
  const kept: Scheme[] = [];
  const byPriority = [...schemes.filter((s) => s.variant.base), ...schemes.filter((s) => !s.variant.base)];
  for (const s of byPriority) {
    if (!s.floors.length && !s.variant.base) continue;
    if (!kept.some((k) => same(k, s))) kept.push(s);
  }
  return schemes.filter((s) => kept.includes(s));
}

/** b gives at least as much floor area for no more height, and is better on one. Garden is not traded: every
 * passing option already holds the garden the rules ask for. */
function dominates(b: Scheme, a: Scheme): boolean {
  const ge = b.gfaM2 >= a.gfaM2 - SAME.gfaM2 && b.heightM <= a.heightM + SAME.heightM;
  const gt = b.gfaM2 > a.gfaM2 + SAME.gfaM2 || b.heightM < a.heightM - SAME.heightM;
  return ge && gt;
}

/** Marks the passing options with the most floor area for their height: none other is as tall or lower with more. */
export function markTradeOffs(schemes: Scheme[]): Scheme[] {
  const passing = schemes.filter((s) => s.pass && s.floors.length);
  return schemes.map((s) => ({ ...s, tradeOff: passing.includes(s) && !passing.some((o) => o !== s && dominates(o, s)) }));
}
