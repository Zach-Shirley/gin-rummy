import { rankOf, suitOf, valueOf, type Card } from "./cards";

export interface Arrangement {
  melds: Card[][];
  deadwood: Card[];
  points: number;
}

export const sumValues = (cards: readonly Card[]) => cards.reduce((n, c) => n + valueOf(c), 0);

/** Every possible set (3 or 4 of a rank) and run (3+ in suit order, ace low) in these cards. */
export function allMelds(cards: readonly Card[]): Card[][] {
  const out: Card[][] = [];
  const has = new Set(cards);
  for (let rank = 0; rank < 13; rank++) {
    const same: Card[] = [];
    for (let s = 0; s < 4; s++) if (has.has(s * 13 + rank)) same.push(s * 13 + rank);
    if (same.length < 3) continue;
    out.push(same);
    if (same.length === 4) for (const skip of same) out.push(same.filter((c) => c !== skip));
  }
  for (let suit = 0; suit < 4; suit++) {
    for (let from = 0; from < 11; from++) {
      const run: Card[] = [];
      for (let r = from; r < 13 && has.has(suit * 13 + r); r++) {
        run.push(suit * 13 + r);
        if (run.length >= 3) out.push([...run]);
      }
    }
  }
  return out;
}

/** Visit every way of choosing non-overlapping melds (including none). */
function visit(cards: readonly Card[], fn: (melds: Card[][], melded: number, used: number) => void) {
  const melds = allMelds(cards);
  const masks = melds.map((m) => m.reduce((bits, c) => bits | (1 << cards.indexOf(c)), 0));
  const values = melds.map(sumValues);
  const chosen: Card[][] = [];
  const walk = (start: number, used: number, melded: number) => {
    fn(chosen, melded, used);
    for (let i = start; i < melds.length; i++) {
      if (masks[i] & used) continue;
      chosen.push(melds[i]);
      walk(i + 1, used | masks[i], melded + values[i]);
      chosen.pop();
    }
  };
  walk(0, 0, 0);
}

/** The lowest deadwood count possible for these cards. */
export function deadwoodPoints(cards: readonly Card[]): number {
  let best = 0;
  visit(cards, (_, melded) => {
    if (melded > best) best = melded;
  });
  return sumValues(cards) - best;
}

/** Quick estimate for bots: lowest deadwood after also throwing the dearest unmatched card. */
export function deadwoodAfterThrow(cards: readonly Card[]): number {
  const total = sumValues(cards);
  let best = total;
  visit(cards, (_, melded, used) => {
    let dearest = 0;
    for (let i = 0; i < cards.length; i++) if (!(used & (1 << i))) dearest = Math.max(dearest, valueOf(cards[i]));
    best = Math.min(best, total - melded - dearest);
  });
  return best;
}

const isSet = (meld: readonly Card[]) => rankOf(meld[0]) === rankOf(meld[1]);

/** Does this card extend this meld? */
export function canLayOff(card: Card, meld: readonly Card[]): boolean {
  if (isSet(meld)) return meld.length === 3 && rankOf(card) === rankOf(meld[0]);
  if (suitOf(card) !== suitOf(meld[0])) return false;
  const ranks = meld.map(rankOf);
  return rankOf(card) === Math.min(...ranks) - 1 || rankOf(card) === Math.max(...ranks) + 1;
}

const without = (cards: readonly Card[], melds: readonly Card[][]) => {
  const used = new Set(melds.flat());
  return cards.filter((c) => !used.has(c));
};

/** The best arrangement: lowest deadwood, then the fewest cards an opponent could lay off on it. */
export function bestArrangement(cards: readonly Card[]): Arrangement {
  let best: Card[][] = [];
  let bestValue = 0;
  let bestOpen = 99;
  const held = new Set(cards);
  const openEnds = (melds: Card[][]) => {
    let n = 0;
    for (let c = 0; c < 52; c++) if (!held.has(c) && melds.some((m) => canLayOff(c, m))) n++;
    return n;
  };
  visit(cards, (melds, value) => {
    if (value < bestValue || value === 0) return;
    const open = openEnds(melds);
    if (value > bestValue || open < bestOpen) {
      best = melds.map((m) => [...m]);
      bestValue = value;
      bestOpen = open;
    }
  });
  const deadwood = without(cards, best);
  return { melds: best, deadwood, points: sumValues(deadwood) };
}

export interface LayOff {
  card: Card;
  /** Which of the knocker's melds it went on. */
  meld: number;
}

export interface Defence extends Arrangement {
  layOffs: LayOff[];
}

function layOffAll(deadwood: readonly Card[], knockerMelds: readonly Card[][]) {
  const melds = knockerMelds.map((m) => [...m]);
  let left = [...deadwood];
  const layOffs: LayOff[] = [];
  // Runs first: a card on a run can open the way for the next one; a card on a set never does.
  for (const runs of [true, false]) {
    for (let moved = true; moved; ) {
      moved = false;
      for (const card of left) {
        const i = melds.findIndex((m) => isSet(m) !== runs && canLayOff(card, m));
        if (i < 0) continue;
        melds[i].push(card);
        layOffs.push({ card, meld: i });
        left = left.filter((c) => c !== card);
        moved = true;
        break;
      }
    }
  }
  return { left, layOffs };
}

/** The defender's best reply to a knock: own melds plus lay-offs, whichever mix leaves the least deadwood. */
export function bestDefence(cards: readonly Card[], knockerMelds: readonly Card[][]): Defence {
  const found: Defence[] = [];
  visit(cards, (melds) => {
    const { left, layOffs } = layOffAll(without(cards, melds), knockerMelds);
    found.push({ melds: melds.map((m) => [...m]), deadwood: left, points: sumValues(left), layOffs });
  });
  return found.reduce((a, b) => (b.points < a.points || (b.points === a.points && b.layOffs.length < a.layOffs.length) ? b : a));
}

/** Legal discards from an 11-card hand with the deadwood each leaves, lowest first. */
export function discardOptions(hand: readonly Card[], taken: Card | null): { card: Card; points: number }[] {
  return hand
    .filter((c) => c !== taken)
    .map((card) => ({ card, points: deadwoodPoints(hand.filter((c) => c !== card)) }))
    .sort((a, b) => a.points - b.points || valueOf(b.card) - valueOf(a.card));
}
