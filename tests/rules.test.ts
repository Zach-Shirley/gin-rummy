import { describe, expect, it } from "vitest";
import { cardLabel, parseCard, parseCards as P, valueOf } from "../src/engine/cards";
import { allMelds, bestArrangement, bestDefence, canLayOff, deadwoodPoints, discardOptions } from "../src/engine/melds";
import { canKnock, createGame, discard, drawStock, finalTally, knock, nextHand, other, passOffer, resolveShowdown, takePile, topOfPile, viewFor, type GameState } from "../src/engine/game";
import { botStep, chooseDiscard, chooseDraw, DIFFICULTIES } from "../src/bots/bots";
import { makeRng } from "../src/engine/rng";

const num = (a: number, b: number) => a - b;

describe("cards", () => {
  it("values aces at 1 and court cards at 10", () => {
    expect(P("AC 2D 9S 10H JC QC KC").map(valueOf)).toEqual([1, 2, 9, 10, 10, 10, 10]);
    expect(cardLabel(parseCard("10H"))).toBe("10♥");
  });
});

describe("melds", () => {
  it("finds sets and runs", () => {
    expect(allMelds(P("7C 7D 7S"))).toHaveLength(1);
    expect(allMelds(P("7C 7D 7S 7H"))).toHaveLength(5);
    expect(allMelds(P("4C 5C 6C 7C"))).toHaveLength(3);
  });
  it("keeps aces low: no Q-K-A run", () => {
    expect(deadwoodPoints(P("AS 2S 3S"))).toBe(0);
    expect(deadwoodPoints(P("QS KS AS"))).toBe(21);
    expect(deadwoodPoints(P("KS AS 2S"))).toBe(13);
  });
  it("does not count one card in two melds", () => {
    // The set of sevens saves 21 and strands 5 + 6; the run would save only 18.
    expect(deadwoodPoints(P("5C 6C 7C 7D 7S"))).toBe(11);
  });
  it("splits a long run so a set can use its end card", () => {
    expect(deadwoodPoints(P("4C 5C 6C 7C 7D 7S"))).toBe(0);
  });
  it("can break a four-card set to keep a run", () => {
    expect(deadwoodPoints(P("7C 7D 7S 7H 8H 9H"))).toBe(0);
  });
  it("handles a full gin hand", () => {
    const a = bestArrangement(P("AC 2C 3C 4C 9D 9S 9H JS QS KS"));
    expect(a.points).toBe(0);
    expect(a.melds.flat()).toHaveLength(10);
  });
  it("agrees with a brute-force search on random hands", () => {
    const brute = (cards: number[]): number => {
      if (!cards.length) return 0;
      const [first, ...rest] = cards;
      let best = valueOf(first) + brute(rest);
      for (const m of allMelds(cards)) if (m.includes(first)) best = Math.min(best, brute(cards.filter((c) => !m.includes(c))));
      return best;
    };
    const rng = makeRng(5);
    for (let t = 0; t < 300; t++) {
      const hand: number[] = [];
      // Draw from a small corner of the deck so melds are common.
      while (hand.length < 10) {
        const c = Math.floor(rng() * 4) * 13 + Math.floor(rng() * 6);
        if (!hand.includes(c)) hand.push(c);
      }
      expect(deadwoodPoints(hand)).toBe(brute(hand));
      expect(bestArrangement(hand).points).toBe(deadwoodPoints(hand));
    }
  });
  it("ranks discards and leaves out the card just taken", () => {
    const opts = discardOptions(P("4C 5C 6C 7D 7S 7H KD QS 2H 3D 9C"), parseCard("KD"));
    expect(opts).toHaveLength(10);
    expect(opts[0].card).toBe(parseCard("QS"));
    expect(opts.some((o) => o.card === parseCard("KD"))).toBe(false);
  });
});

describe("lay-offs", () => {
  it("extends runs at either end and sets of three", () => {
    expect(canLayOff(parseCard("3C"), P("4C 5C 6C"))).toBe(true);
    expect(canLayOff(parseCard("7C"), P("4C 5C 6C"))).toBe(true);
    expect(canLayOff(parseCard("8C"), P("4C 5C 6C"))).toBe(false);
    expect(canLayOff(parseCard("7D"), P("4C 5C 6C"))).toBe(false);
    expect(canLayOff(parseCard("7H"), P("7C 7D 7S"))).toBe(true);
    expect(canLayOff(parseCard("KS"), P("AS 2S 3S"))).toBe(false);
    expect(canLayOff(parseCard("AS"), P("JS QS KS"))).toBe(false);
  });
  it("chains several cards onto one run", () => {
    expect(bestDefence(P("8C 7C KD"), [P("4C 5C 6C")])).toMatchObject({ points: 10, layOffs: [{ card: parseCard("7C") }, { card: parseCard("8C") }] });
  });
  it("keeps its own meld when that is better", () => {
    expect(bestDefence(P("7C 7D 7S 8C"), [P("4C 5C 6C")]).points).toBe(8);
  });
  it("takes a card out of its own meld when laying it off is better", () => {
    expect(bestDefence(P("7C 7D 7S 7H 8C"), [P("4C 5C 6C")]).points).toBe(0);
  });
});

describe("scoring a hand", () => {
  const nine = "4C 5C 6C 9D 9S 9H JS QS KS"; // nine melded cards
  it("knock: the difference in deadwood", () => {
    const r = resolveShowdown(0, P(`${nine} 4D`), P("AC 2D 3H 5S 6S 8D 10D JD QH KH"));
    expect(r).toMatchObject({ kind: "knock", winner: 0, points: 65 - 4 });
  });
  it("gin: 25 plus deadwood, and no lay-offs", () => {
    const r = resolveShowdown(1, P(`${nine} 7C`), P("3C 8C AD 2D 3D KD KC KH 10S 5H"));
    expect(r).toMatchObject({ kind: "gin", winner: 1, points: 25 + 3 + 8 + 10 + 5 });
    expect(r.defence.layOffs).toEqual([]);
  });
  it("undercut: the defender wins ties and gets 25", () => {
    const r = resolveShowdown(0, P(`${nine} 4D`), P("AC 2C 3C 5D 5S 5H 10D JD QD 4H"));
    expect(r).toMatchObject({ kind: "undercut", winner: 1, points: 25 });
  });
  it("undercut through lay-offs", () => {
    const r = resolveShowdown(0, P(`${nine} 10D`), P("7C 8C 10S 3S 4S 5S KD KC KH 2H"));
    expect(r.defence.layOffs.map((l) => l.card).sort(num)).toEqual(P("7C 8C 10S").sort(num));
    expect(r).toMatchObject({ kind: "undercut", winner: 1, points: 25 + 8 });
  });
  it("refuses a knock above 10", () => {
    expect(() => resolveShowdown(0, P("4C 5C 6C 9D 9S 9H JS QS KD 4D"), P("AC"))).toThrow();
  });
});

describe("turn order", () => {
  it("deals 10 each, one face up, 31 in the stock, all different", () => {
    const s = createGame(42);
    expect(s.hands.map((h) => h.length)).toEqual([10, 10]);
    expect(s.stock).toHaveLength(31);
    expect(new Set([...s.hands[0], ...s.hands[1], ...s.stock, ...s.pile]).size).toBe(52);
    expect(s.turn).toBe(other(s.dealer));
  });
  it("offers the upcard to the non-dealer, then the dealer, then forces a stock draw", () => {
    let s = createGame(42);
    const first = s.turn;
    expect(() => drawStock(s)).toThrow();
    s = passOffer(s);
    expect(s.turn).toBe(s.dealer);
    s = passOffer(s);
    expect(s).toMatchObject({ turn: first, phase: "draw", mustDrawStock: true });
    expect(() => takePile(s)).toThrow();
    s = drawStock(s);
    expect(s.hands[first]).toHaveLength(11);
  });
  it("lets the dealer take a refused upcard, and then play passes across", () => {
    let s = passOffer(createGame(42));
    const dealer = s.dealer;
    s = takePile(s);
    s = discard(s, s.hands[dealer].find((c) => c !== s.taken)!);
    expect(s).toMatchObject({ turn: other(dealer), phase: "draw", mustDrawStock: false });
  });
  it("forbids throwing back the card just taken, but allows one drawn from the stock", () => {
    let s = createGame(42);
    const top = topOfPile(s)!;
    s = takePile(s);
    expect(() => discard(s, top)).toThrow();
    expect(() => knock(s, top)).toThrow();
    let t = drawStock(passOffer(passOffer(createGame(42))));
    t = discard(t, t.drawn!);
    expect(t.phase).toBe("draw");
  });
  it("calls the hand dead with two cards in the stock and keeps the dealer", () => {
    let s = drawStock({ ...createGame(42), phase: "draw", stock: P("AC 2C 3C") });
    expect(s.stock).toHaveLength(2);
    s = discard(s, s.hands[s.turn][0]);
    expect(s).toMatchObject({ phase: "handOver", scores: [0, 0] });
    const n = nextHand(s);
    expect(n).toMatchObject({ dealer: s.dealer, handNumber: 1 });
  });

  const ready: GameState = {
    ...createGame(42),
    turn: 0,
    phase: "discard",
    hands: [P("4C 5C 6C 7C 9D 9S 9H JS QS KS 2H"), P("3C 8C AD 2D 3D KD KC KH 10S 5H")]
  };
  it("still allows a knock on the last draw, and the loser deals next", () => {
    const k = knock({ ...ready, stock: P("AC 2C") }, parseCard("2H"));
    expect(k.showdown?.kind).toBe("gin");
    expect(k.scores).toEqual([51, 0]);
    expect(nextHand(k).dealer).toBe(1);
  });
  it("ends at 100 with bonuses, doubled for a shutout", () => {
    const a = knock({ ...ready, scores: [60, 0], handsWon: [2, 0] }, parseCard("2H"));
    expect(a.phase).toBe("gameOver");
    expect(finalTally(a)).toMatchObject({ winner: 0, shutout: true, totals: [111 + 200 + 75, 0] });
    const b = knock({ ...ready, scores: [60, 40], handsWon: [2, 1] }, parseCard("2H"));
    expect(finalTally(b)).toMatchObject({ winner: 0, shutout: false, totals: [111 + 100 + 75, 65] });
  });
  it("checks whether each discard would allow a knock", () => {
    const hand = P("4C 5C 6C 9D 9S 9H JS QS KS 4D KD");
    expect(canKnock(hand, parseCard("KD"), null)).toBe(true);
    expect(canKnock(hand, parseCard("4D"), null)).toBe(true);
    expect(canKnock(hand, parseCard("KD"), parseCard("KD"))).toBe(false);
    expect(canKnock(hand, parseCard("9D"), null)).toBe(false);
  });
});

describe("bots", () => {
  it("never react to hidden cards", () => {
    const s = drawStock(passOffer(passOffer(createGame(3))));
    const hidden = [...s.stock, ...s.hands[other(s.turn)]].reverse();
    const hands = [...s.hands] as GameState["hands"];
    hands[other(s.turn)] = hidden.slice(0, 10);
    const swapped = { ...s, hands, stock: hidden.slice(10) };
    for (const d of DIFFICULTIES) {
      expect(chooseDiscard(viewFor(swapped, s.turn), d, makeRng(1))).toEqual(chooseDiscard(viewFor(s, s.turn), d, makeRng(1)));
    }
  });
  it("take a card that completes a meld", () => {
    const v = { ...viewFor(createGame(1), 0), phase: "draw" as const, hand: P("4C 5C 9D 9S KH QD 2S 7H JC AS"), pile: P("6C") };
    expect(chooseDraw(v, "normal", makeRng(1))).toBe("take");
    expect(chooseDraw(v, "hard", makeRng(1))).toBe("take");
  });
  for (const d of DIFFICULTIES) {
    it(`${d} plays whole games legally, with all 52 cards accounted for`, () => {
      const rng = makeRng(9);
      for (let g = 0; g < 2; g++) {
        let s = createGame(g + 100);
        let guard = 0;
        while (s.phase !== "gameOver" && guard++ < 5000) {
          s = s.phase === "handOver" ? nextHand(s) : botStep(s, d, rng);
          expect(new Set([...s.hands[0], ...s.hands[1], ...s.stock, ...s.pile]).size).toBe(52);
        }
        expect(s.phase).toBe("gameOver");
      }
    }, 60000);
  }
});
