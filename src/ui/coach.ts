// Plain-words advice for a player's very first hand. Uses only cards that player can see.
import { cardLabel, rankOf, valueOf, type Card } from "../engine/cards";
import { KNOCK_LIMIT, topOfPile, type GameState, type Seat } from "../engine/game";
import { bestArrangement, deadwoodPoints, discardOptions } from "../engine/melds";

export function coachLine(s: GameState, seat: Seat): string {
  const hand = s.hands[seat];
  const top = topOfPile(s);
  if (s.phase === "offer" || s.phase === "draw") {
    if (s.mustDrawStock || top === null) return "Nobody wanted that card, so draw from the deck.";
    const all = [...hand, top];
    const meld = bestArrangement(all).melds.find((m) => m.includes(top));
    const helps = meld && discardOptions(all, top)[0].points < deadwoodPoints(hand);
    if (helps) return `${cardLabel(top)} gives you a ${rankOf(meld[0]) === rankOf(meld[1]) ? "set" : "run"}: ${meld.map(cardLabel).join(" ")}. Take it!`;
    return `${cardLabel(top)} doesn't make a set or run for you. ${s.phase === "offer" ? "Pass." : "Draw from the deck."}`;
  }
  if (s.phase !== "discard") return "";
  const best = discardOptions(hand, s.taken)[0];
  if (best.points === 0) return "Every card is matched. That's gin, the best way to win a hand!";
  if (best.points <= KNOCK_LIMIT) return `Only ${best.points} deadwood! Knock to end the hand, or play on and try for 0.`;
  return advise(hand, best.card);
}

function advise(hand: Card[], card: Card): string {
  if (bestArrangement(hand).deadwood.includes(card)) return `Tap a card to throw away. ${cardLabel(card)} is your costliest unmatched card (${valueOf(card)}).`;
  return `Tap a card to throw away. Losing ${cardLabel(card)} leaves you the least deadwood.`;
}
