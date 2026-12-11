// Bot-versus-bot match rates: npm run sim -- hard normal 200
import { HARD, botStep, type Difficulty } from "../src/bots/bots";
import { createGame, discard, drawStock, knock, nextHand, passOffer, takePile, topOfPile, type GameState } from "../src/engine/game";
import { bestArrangement, discardOptions } from "../src/engine/melds";
import { valueOf } from "../src/engine/cards";
import { makeRng } from "../src/engine/rng";

const [a = "hard", b = "normal", n = "100", tune = "{}"] = process.argv.slice(2);
Object.assign(HARD, JSON.parse(tune.replace(/'/g, '"')));
/** A new player who knows the rules: takes a card only to finish a meld (and often misses that), throws the dearest spare, knocks at once. */
function novice(s: GameState, rng: () => number): GameState {
  const hand = s.hands[s.turn];
  const top = topOfPile(s);
  if (s.phase !== "discard") {
    const fits = top !== null && !s.mustDrawStock && bestArrangement([...hand, top]).melds.some((m) => m.includes(top));
    if (fits && rng() < 0.7) return takePile(s);
    return s.phase === "offer" ? passOffer(s) : drawStock(s);
  }
  const best = discardOptions(hand, s.taken)[0];
  if (best.points <= 10) return knock(s, best.card);
  const spare = bestArrangement(hand).deadwood.filter((c) => c !== s.taken).sort((x, y) => valueOf(y) - valueOf(x));
  return discard(s, spare[0] ?? best.card);
}
const step = (s: GameState, who: string, rng: () => number) => (who === "novice" ? novice(s, rng) : botStep(s, who as Difficulty, rng));

const tally = { games: 0, aWins: 0, hands: 0, dead: 0, gin: 0, undercut: 0, knock: 0 };
const started = Date.now();
for (let i = 0; i < Number(n); i++) {
  const rng = makeRng(1000 + i);
  let s: GameState = createGame(i * 7919 + 13);
  let guard = 0;
  while (s.phase !== "gameOver" && guard++ < 20000) {
    s = s.phase === "handOver" ? nextHand(s) : step(s, s.turn === 0 ? a : b, rng);
  }
  if (s.phase !== "gameOver") throw new Error(`Game ${i} never finished`);
  tally.games++;
  if (s.scores[0] >= 100) tally.aWins++;
  for (const h of s.history) {
    tally.hands++;
    tally[h.kind]++;
  }
}
console.log(`${a} vs ${b}: ${((tally.aWins / tally.games) * 100).toFixed(1)}%`, JSON.stringify(tally), `${Date.now() - started}ms`);
