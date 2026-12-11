// Bot-versus-bot match rates: npm run sim -- hard normal 200
import { HARD, botStep, type Difficulty } from "../src/bots/bots";
import { createGame, nextHand, type GameState } from "../src/engine/game";
import { makeRng } from "../src/engine/rng";

const [a = "hard", b = "normal", n = "100", tune = "{}"] = process.argv.slice(2);
Object.assign(HARD, JSON.parse(tune.replace(/'/g, '"')));
const tally = { games: 0, aWins: 0, hands: 0, dead: 0, gin: 0, undercut: 0, knock: 0 };
const started = Date.now();
for (let i = 0; i < Number(n); i++) {
  const rng = makeRng(1000 + i);
  let s: GameState = createGame(i * 7919 + 13);
  let guard = 0;
  while (s.phase !== "gameOver" && guard++ < 20000) {
    s = s.phase === "handOver" ? nextHand(s) : botStep(s, (s.turn === 0 ? a : b) as Difficulty, rng);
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
