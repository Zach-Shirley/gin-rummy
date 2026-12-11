// Cards are integers 0..51: suit * 13 + rank, with rank 0 = Ace (aces are low in Gin Rummy) and rank 12 = King.
export type Card = number;
export type Suit = 0 | 1 | 2 | 3;

export const RANK_LABELS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const SUIT_SYMBOLS = ["♣", "♦", "♠", "♥"];
export const SUIT_NAMES = ["clubs", "diamonds", "spades", "hearts"];
const RANK_NAMES = ["ace", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king"];

export const suitOf = (card: Card): Suit => Math.floor(card / 13) as Suit;
export const rankOf = (card: Card): number => card % 13;
/** Deadwood value: ace 1, pip cards face value, court cards 10. */
export const valueOf = (card: Card): number => Math.min(10, (card % 13) + 1);

export const cardLabel = (card: Card) => `${RANK_LABELS[rankOf(card)]}${SUIT_SYMBOLS[suitOf(card)]}`;
export const cardName = (card: Card) => `${RANK_NAMES[rankOf(card)]} of ${SUIT_NAMES[suitOf(card)]}`;
export const fullDeck = (): Card[] => Array.from({ length: 52 }, (_, i) => i);

/** Parse text such as "7C" or "10H". */
export function parseCard(text: string): Card {
  const suit = "CDSH".indexOf(text.slice(-1));
  const rank = RANK_LABELS.indexOf(text.slice(0, -1));
  if (suit < 0 || rank < 0) throw new Error(`Bad card ${text}`);
  return suit * 13 + rank;
}
export const parseCards = (text: string): Card[] => text.split(" ").map(parseCard);
