// Gin Rummy rules. Pure functions: every action takes a state and returns a new one, or throws if it is illegal.
import { fullDeck, type Card } from "./cards";
import { bestArrangement, bestDefence, deadwoodPoints, type Arrangement, type Defence } from "./melds";
import { makeRng, nextRandom, shuffleInPlace } from "./rng";

export type Seat = 0 | 1;
export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

export const TARGET = 100;
export const KNOCK_LIMIT = 10;
export const GIN_BONUS = 25;
export const UNDERCUT_BONUS = 25;
export const GAME_BONUS = 100;
export const BOX_BONUS = 25;

export type Phase = "offer" | "draw" | "discard" | "handOver" | "gameOver";

export interface Showdown {
  knocker: Seat;
  kind: "knock" | "gin" | "undercut";
  attack: Arrangement;
  defence: Defence;
  winner: Seat;
  points: number;
}

export interface HandRecord {
  winner: Seat | null;
  kind: "knock" | "gin" | "undercut" | "dead";
  points: number;
  totals: [number, number];
}

export type ActionType = "deal" | "pass" | "stock" | "take" | "discard" | "knock";
export interface LastAction {
  id: number;
  seat: Seat;
  type: ActionType;
  /** Only ever a card both players saw. */
  card: Card | null;
}

export interface GameState {
  seed: number;
  handNumber: number;
  dealer: Seat;
  turn: Seat;
  phase: Phase;
  hands: [Card[], Card[]];
  stock: Card[];
  /** Face-up pile; the last card is the top. */
  pile: Card[];
  /** The first draw after both players refuse the upcard must come from the stock. */
  mustDrawStock: boolean;
  /** The card just taken from the pile (it cannot be thrown straight back). */
  taken: Card | null;
  /** The card just drawn, from either place. Private to the player whose turn it is. */
  drawn: Card | null;
  /** Cards each player openly took from the pile and still holds. */
  known: [Card[], Card[]];
  /** Discards made so far this hand, by both players. */
  discards: number;
  scores: [number, number];
  handsWon: [number, number];
  history: HandRecord[];
  showdown: Showdown | null;
  last: LastAction;
  /** The last few actions, for the "what just happened" line. */
  recent: LastAction[];
}

type Carried = Pick<GameState, "seed" | "handNumber" | "dealer" | "scores" | "handsWon" | "history">;

function deal(base: Carried, id: number): GameState {
  const deck = shuffleInPlace(fullDeck(), makeRng(base.seed));
  const last: LastAction = { id, seat: base.dealer, type: "deal", card: null };
  return {
    ...base,
    turn: other(base.dealer),
    phase: "offer",
    hands: [deck.slice(0, 10), deck.slice(10, 20)],
    pile: [deck[20]],
    stock: deck.slice(21),
    mustDrawStock: false,
    taken: null,
    drawn: null,
    known: [[], []],
    discards: 0,
    showdown: null,
    last,
    recent: [last]
  };
}

export function createGame(seed: number): GameState {
  const [value, next] = nextRandom(seed);
  return deal({ seed: next, handNumber: 0, dealer: value < 0.5 ? 0 : 1, scores: [0, 0], handsWon: [0, 0], history: [] }, 0);
}

const need = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};

function record(s: GameState, type: ActionType, card: Card | null): Pick<GameState, "last" | "recent"> {
  const last: LastAction = { id: s.last.id + 1, seat: s.turn, type, card };
  return { last, recent: [...s.recent.slice(-5), last] };
}

const setSeat = <T>(pair: [T, T], seat: Seat, value: T): [T, T] => (seat === 0 ? [value, pair[1]] : [pair[0], value]);

export const topOfPile = (s: { pile: Card[] }): Card | null => s.pile[s.pile.length - 1] ?? null;

/** Refuse the opening upcard. */
export function passOffer(s: GameState): GameState {
  need(s.phase === "offer", "Nothing to pass on.");
  const rec = record(s, "pass", null);
  if (s.turn !== s.dealer) return { ...s, ...rec, turn: s.dealer };
  return { ...s, ...rec, turn: other(s.dealer), phase: "draw", mustDrawStock: true };
}

export function takePile(s: GameState): GameState {
  need(s.phase === "offer" || (s.phase === "draw" && !s.mustDrawStock), "You can't take that card now.");
  const card = topOfPile(s)!;
  need(card !== null, "The pile is empty.");
  return {
    ...s,
    ...record(s, "take", card),
    phase: "discard",
    pile: s.pile.slice(0, -1),
    hands: setSeat(s.hands, s.turn, [...s.hands[s.turn], card]),
    known: setSeat(s.known, s.turn, [...s.known[s.turn], card]),
    taken: card,
    drawn: card
  };
}

export function drawStock(s: GameState): GameState {
  need(s.phase === "draw", "You can't draw now.");
  const card = s.stock[s.stock.length - 1];
  return {
    ...s,
    ...record(s, "stock", null),
    phase: "discard",
    stock: s.stock.slice(0, -1),
    hands: setSeat(s.hands, s.turn, [...s.hands[s.turn], card]),
    mustDrawStock: false,
    taken: null,
    drawn: card
  };
}

function removeCard(s: GameState, card: Card): Card[] {
  need(s.phase === "discard", "Draw a card first.");
  need(s.hands[s.turn].includes(card), "That card isn't in your hand.");
  need(card !== s.taken, "You can't throw back the card you just took.");
  return s.hands[s.turn].filter((c) => c !== card);
}

export function discard(s: GameState, card: Card): GameState {
  const rest = removeCard(s, card);
  const base: GameState = {
    ...s,
    ...record(s, "discard", card),
    hands: setSeat(s.hands, s.turn, rest),
    known: setSeat(s.known, s.turn, s.known[s.turn].filter((c) => c !== card)),
    pile: [...s.pile, card],
    discards: s.discards + 1,
    taken: null,
    drawn: null
  };
  if (s.stock.length > 2) return { ...base, turn: other(s.turn), phase: "draw" };
  // Two cards left and nobody knocked: the hand is dead and the same dealer deals again.
  return {
    ...base,
    phase: "handOver",
    history: [...s.history, { winner: null, kind: "dead", points: 0, totals: [...s.scores] }]
  };
}

/** Could the player knock by throwing this card? */
export function canKnock(hand: readonly Card[], card: Card, taken: Card | null): boolean {
  return card !== taken && deadwoodPoints(hand.filter((c) => c !== card)) <= KNOCK_LIMIT;
}

/** Work out a finished hand. */
export function resolveShowdown(knocker: Seat, knockerHand: readonly Card[], defenderHand: readonly Card[]): Showdown {
  const attack = bestArrangement(knockerHand);
  need(attack.points <= KNOCK_LIMIT, "You need 10 or less deadwood to knock.");
  const gin = attack.points === 0;
  const defence = bestDefence(defenderHand, gin ? [] : attack.melds);
  if (gin) return { knocker, kind: "gin", attack, defence, winner: knocker, points: GIN_BONUS + defence.points };
  const diff = defence.points - attack.points;
  if (diff > 0) return { knocker, kind: "knock", attack, defence, winner: knocker, points: diff };
  return { knocker, kind: "undercut", attack, defence, winner: other(knocker), points: UNDERCUT_BONUS - diff };
}

export function knock(s: GameState, card: Card): GameState {
  const rest = removeCard(s, card);
  const showdown = resolveShowdown(s.turn, rest, s.hands[other(s.turn)]);
  const { winner, points, kind } = showdown;
  const scores = setSeat(s.scores, winner, s.scores[winner] + points);
  return {
    ...s,
    ...record(s, "knock", card),
    hands: setSeat(s.hands, s.turn, rest),
    pile: [...s.pile, card],
    taken: null,
    drawn: null,
    showdown,
    scores,
    handsWon: setSeat(s.handsWon, winner, s.handsWon[winner] + 1),
    history: [...s.history, { winner, kind, points, totals: scores }],
    phase: scores[winner] >= TARGET ? "gameOver" : "handOver"
  };
}

/** The loser of a hand deals the next one; a dead hand keeps its dealer. */
export function nextHand(s: GameState): GameState {
  need(s.phase === "handOver", "The hand isn't over.");
  const dealer = s.showdown ? other(s.showdown.winner) : s.dealer;
  const [, seed] = nextRandom(s.seed);
  return deal({ seed, handNumber: s.handNumber + 1, dealer, scores: s.scores, handsWon: s.handsWon, history: s.history }, s.last.id + 1);
}

export interface FinalTally {
  winner: Seat;
  rows: { label: string; values: [number, number] }[];
  totals: [number, number];
  shutout: boolean;
}

/** End-of-game bonuses: 100 for the game (doubled for a shutout) and 25 for each hand won. */
export function finalTally(s: GameState): FinalTally {
  const winner: Seat = s.scores[0] >= TARGET ? 0 : 1;
  const shutout = s.handsWon[other(winner)] === 0;
  const game = setSeat<number>([0, 0], winner, GAME_BONUS * (shutout ? 2 : 1));
  const boxes: [number, number] = [s.handsWon[0] * BOX_BONUS, s.handsWon[1] * BOX_BONUS];
  return {
    winner,
    shutout,
    rows: [
      { label: "Hand points", values: s.scores },
      { label: shutout ? "Game bonus (shutout: doubled)" : "Game bonus", values: game },
      { label: "Hands won × 25", values: boxes }
    ],
    totals: [s.scores[0] + game[0] + boxes[0], s.scores[1] + game[1] + boxes[1]]
  };
}

/** Everything a player can legitimately know. Bots are given only this. */
export interface PlayerView {
  seat: Seat;
  phase: Phase;
  hand: Card[];
  pile: Card[];
  stockCount: number;
  mustDrawStock: boolean;
  taken: Card | null;
  /** Cards the opponent openly took and still holds. */
  opponentKnown: Card[];
  discards: number;
  scores: [number, number];
}

export function viewFor(s: GameState, seat: Seat): PlayerView {
  return {
    seat,
    phase: s.phase,
    hand: [...s.hands[seat]],
    pile: [...s.pile],
    stockCount: s.stock.length,
    mustDrawStock: s.mustDrawStock,
    taken: s.turn === seat ? s.taken : null,
    opponentKnown: [...s.known[other(seat)]],
    discards: s.discards,
    scores: [...s.scores]
  };
}
