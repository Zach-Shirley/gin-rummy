import { useCallback, useEffect, useRef, useState } from "react";
import { DIFFICULTIES, botStep, type Difficulty } from "../bots/bots";
import { createGame, type GameState } from "../engine/game";
import { randomSeed } from "../engine/rng";
import { load, save } from "./storage";

export type Mode = "bot" | "pass";
export interface Game {
  version: 1;
  mode: Mode;
  difficulty: Difficulty;
  state: GameState;
}
export type Stats = Record<Difficulty, { won: number; lost: number }>;

export const BOT_NAME: Record<Difficulty, string> = { easy: "Pip", normal: "Rowan", hard: "Juniper" };
export const BOT_SEAT = 1;
const SAVE = "gin-rummy.game";
const STATS = "gin-rummy.stats";

export const noStats = (): Stats => ({ easy: { won: 0, lost: 0 }, normal: { won: 0, lost: 0 }, hard: { won: 0, lost: 0 } });
export const loadStats = (): Stats => ({ ...noStats(), ...load<Partial<Stats>>(STATS, {}) });

export function savedGame(): Game | null {
  const g = load<Game | null>(SAVE, null);
  if (!g || g.version !== 1 || !DIFFICULTIES.includes(g.difficulty) || g.state?.hands?.length !== 2 || !g.state.last || g.state.phase === "gameOver") return null;
  return g;
}

export const newGame = (mode: Mode, difficulty: Difficulty): Game => ({ version: 1, mode, difficulty, state: createGame(randomSeed()) });

export function useGame(initial: Game, paused: boolean) {
  const [game, setGame] = useState(initial);
  const ref = useRef(game);

  useEffect(() => save(SAVE, ref.current.state.phase === "gameOver" ? null : ref.current), [game]);

  const act = useCallback((fn: (s: GameState) => GameState): boolean => {
    const before = ref.current;
    try {
      const state = fn(before.state);
      ref.current = { ...before, state };
      if (state.phase === "gameOver" && before.mode === "bot") {
        const stats = loadStats();
        const row = stats[before.difficulty];
        if (state.scores[BOT_SEAT] >= 100) row.lost++;
        else row.won++;
        save(STATS, stats);
      }
      setGame(ref.current);
      return true;
    } catch {
      // A stale tap; the rules refused it.
      return false;
    }
  }, []);

  const restart = useCallback(() => {
    ref.current = newGame(ref.current.mode, ref.current.difficulty);
    setGame(ref.current);
  }, []);

  const { state, mode, difficulty } = game;
  const botTurn = mode === "bot" && state.turn === BOT_SEAT && (state.phase === "offer" || state.phase === "draw" || state.phase === "discard");
  useEffect(() => {
    if (!botTurn || paused) return;
    const wait = state.last.type === "deal" ? 1500 : state.phase === "discard" ? 950 : 850;
    const timer = setTimeout(() => act((s) => botStep(s, difficulty, Math.random)), wait);
    return () => clearTimeout(timer);
  }, [botTurn, paused, state, difficulty, act]);

  return { game, act, restart, botTurn };
}
