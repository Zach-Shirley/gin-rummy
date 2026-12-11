// Bots decide from a PlayerView only, so they never see the stock or the other hand.
import { rankOf, suitOf, valueOf, type Card } from "../engine/cards";
import { KNOCK_LIMIT, discard, drawStock, knock, passOffer, resolveShowdown, takePile, topOfPile, viewFor, type GameState, type PlayerView } from "../engine/game";
import { bestArrangement, deadwoodAfterThrow, deadwoodPoints, discardOptions } from "../engine/melds";
import { shuffleInPlace, type Rng } from "../engine/rng";

export type Difficulty = "easy" | "normal" | "hard";
export const DIFFICULTIES: Difficulty[] = ["easy", "normal", "hard"];

export type DrawChoice = "take" | "stock" | "pass";
export interface DiscardChoice {
  card: Card;
  knock: boolean;
}

/** Cards this player has not seen: the stock and the hidden part of the opponent's hand. */
export function unseenCards(v: PlayerView): Card[] {
  const seen = new Set([...v.hand, ...v.pile, ...v.opponentKnown]);
  return Array.from({ length: 52 }, (_, c) => c).filter((c) => !seen.has(c));
}

const isMelded = (card: Card, hand: Card[]) => bestArrangement(hand).melds.some((m) => m.includes(card));

export function chooseDraw(v: PlayerView, difficulty: Difficulty, rng: Rng): DrawChoice {
  const no: DrawChoice = v.phase === "offer" ? "pass" : "stock";
  const top = topOfPile(v);
  if (top === null || (v.phase === "draw" && v.mustDrawStock)) return no;
  const now = deadwoodPoints(v.hand);
  const withTop = [...v.hand, top];
  const best = discardOptions(withTop, top)[0];
  const makesMeld = isMelded(top, withTop) && best.points < now;
  if (difficulty === "easy") {
    if (makesMeld) return rng() < 0.8 ? "take" : no;
    // A beginner's habit: picking up a low card that meets nothing.
    return best.points < now - 4 && rng() < 0.25 ? "take" : no;
  }
  if (makesMeld) return "take";
  // Worth a pick-up if it lets us knock at once.
  if (best.points <= KNOCK_LIMIT && now > KNOCK_LIMIT && v.discards < 8) return "take";
  return no;
}

/** How much the live cards could still improve a ten-card hand, on average per draw. */
function promise(hand: Card[], live: Set<Card>): number {
  const now = deadwoodPoints(hand);
  let total = 0;
  for (const u of live) total += Math.max(0, now - deadwoodAfterThrow([...hand, u]));
  return total / Math.max(1, live.size);
}

/** How likely a discard is to help the opponent. */
function danger(card: Card, v: PlayerView, live: Set<Card>): number {
  const known = new Set(v.opponentKnown);
  const weight = (c: Card) => (known.has(c) ? 4 : live.has(c) ? 1 : 0);
  const r = rankOf(card);
  const s = suitOf(card);
  const mates = [0, 1, 2, 3].filter((x) => x !== s).map((x) => weight(x * 13 + r));
  let total = mates[0] * mates[1] + mates[0] * mates[2] + mates[1] * mates[2];
  const at = (rank: number) => (rank < 0 || rank > 12 ? 0 : weight(s * 13 + rank));
  total += at(r - 2) * at(r - 1) + at(r - 1) * at(r + 1) + at(r + 1) * at(r + 2);
  return total;
}

/** Guess at opponent hands that fit what has been seen, and average what knocking now would score. */
function knockValue(v: PlayerView, rest: Card[], unseen: Card[], rng: Rng, samples: number): number {
  const extra = Math.min(7, Math.round(v.discards * 0.4));
  let total = 0;
  for (let i = 0; i < samples; i++) {
    const pool = shuffleInPlace([...unseen], rng);
    let hand = [...v.opponentKnown, ...pool].slice(0, 10);
    let next = 10 - v.opponentKnown.length;
    // The opponent has been improving: let the guessed hand draw a few extra cards.
    for (let d = 0; d < extra && next < pool.length; d++) {
      hand.push(pool[next++]);
      const worst = discardOptions(hand, null)[0].card;
      hand = hand.filter((c) => c !== worst);
    }
    const result = resolveShowdown(0, rest, hand);
    total += result.winner === 0 ? result.points : -result.points;
  }
  return total / samples;
}

export function chooseDiscard(v: PlayerView, difficulty: Difficulty, rng: Rng): DiscardChoice {
  const options = discardOptions(v.hand, v.taken);
  const lowest = options[0];
  if (lowest.points === 0) return { card: lowest.card, knock: true };

  if (difficulty === "easy") {
    if (lowest.points <= KNOCK_LIMIT && rng() < 0.6) return { card: lowest.card, knock: true };
    // Throws unmatched cards fairly carelessly, with a habit of dumping the highest.
    const spare = bestArrangement(v.hand).deadwood.filter((c) => c !== v.taken).sort((a, b) => valueOf(b) - valueOf(a));
    if (!spare.length) return { card: lowest.card, knock: false };
    const pick = rng() < 0.55 ? 0 : Math.floor(rng() * spare.length);
    return { card: spare[pick], knock: false };
  }

  const unseen = unseenCards(v);
  const live = new Set(unseen);

  if (lowest.points <= KNOCK_LIMIT) {
    if (difficulty === "normal") return { card: lowest.card, knock: true };
    const rest = v.hand.filter((c) => c !== lowest.card);
    if (knockValue(v, rest, unseen, rng, 24) > HARD.knockAbove) return { card: lowest.card, knock: true };
  }

  let choice = lowest.card;
  let bestScore = Infinity;
  for (const option of options) {
    if (option.points > lowest.points + 10) continue;
    const rest = v.hand.filter((c) => c !== option.card);
    const score =
      difficulty === "hard"
        ? option.points - HARD.promise * promise(rest, live) + HARD.danger * danger(option.card, v, live)
        : option.points + rng() * 4;
    if (score < bestScore) {
      bestScore = score;
      choice = option.card;
    }
  }
  return { card: choice, knock: false };
}

/** Tuned with scripts/sim.ts. */
export const HARD = { knockAbove: 5, promise: 1.2, danger: 0.3 };

/** Make one bot move for whoever's turn it is. */
export function botStep(s: GameState, difficulty: Difficulty, rng: Rng): GameState {
  const v = viewFor(s, s.turn);
  if (s.phase === "offer" || s.phase === "draw") {
    if (chooseDraw(v, difficulty, rng) === "take") return takePile(s);
    return s.phase === "offer" ? passOffer(s) : drawStock(s);
  }
  if (s.phase === "discard") {
    const choice = chooseDiscard(v, difficulty, rng);
    return choice.knock ? knock(s, choice.card) : discard(s, choice.card);
  }
  return s;
}
