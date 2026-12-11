import { useState } from "react";
import { DIFFICULTIES, type Difficulty } from "./bots/bots";
import { parseCards } from "./engine/cards";
import { CardDefs, PlayingCard } from "./ui/Card";
import { MuteIcon } from "./ui/Dialog";
import { HowTo } from "./ui/HowTo";
import { Table } from "./ui/Table";
import { isMuted, setMuted } from "./ui/sound";
import { load, save } from "./ui/storage";
import { BOT_NAME, loadStats, newGame, savedGame, type Game } from "./ui/useGame";

const BLURB: Record<Difficulty, string> = {
  easy: "Pip throws carelessly and misses chances.",
  normal: "Rowan plays a tidy hand and knocks early.",
  hard: "Juniper remembers what you pick up and times the knock."
};
const LABEL: Record<Difficulty, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const FAN = parseCards("7C 7D 7S 8S 9S");

function Menu({ onPlay }: { onPlay: (game: Game) => void }) {
  const [difficulty, setDifficulty] = useState<Difficulty>(() => {
    const d = load<Difficulty>("gin-rummy.difficulty", "normal");
    return DIFFICULTIES.includes(d) ? d : "normal";
  });
  const [howTo, setHowTo] = useState(false);
  const [muted, setMutedNow] = useState(isMuted());
  const [replace, setReplace] = useState<"bot" | "pass" | null>(null);
  const saved = savedGame();
  const record = loadStats()[difficulty];
  const pick = (d: Difficulty) => {
    setDifficulty(d);
    save("gin-rummy.difficulty", d);
  };
  const start = (mode: "bot" | "pass") => {
    if (saved && replace !== mode) return setReplace(mode);
    onPlay(newGame(mode, difficulty));
  };

  return (
    <main className="menu">
      <button className="icon-btn menu-mute" onClick={() => { setMuted(!muted); setMutedNow(!muted); }} aria-label={muted ? "Turn sound on" : "Mute"} aria-pressed={muted}><MuteIcon muted={muted} /></button>
      <div className="menu-fan" aria-hidden="true">{FAN.map((c, i) => <div key={c} style={{ "--i": i } as React.CSSProperties}><PlayingCard card={c} /></div>)}</div>
      <h1>Gin Rummy</h1>
      <p className="menu-sub">Match your cards, then knock. First to 100.</p>
      <div className="menu-panel">
        {saved && (
          <button className="primary-btn wide big" onClick={() => onPlay(saved)}>
            Continue
            <small>{saved.mode === "bot" ? `You ${saved.state.scores[0]}, ${BOT_NAME[saved.difficulty]} ${saved.state.scores[1]}` : `Two players, ${saved.state.scores[0]} to ${saved.state.scores[1]}`}</small>
          </button>
        )}
        <button className={`${saved ? "secondary-btn" : "primary-btn"} wide big`} onClick={() => start("bot")}>
          {replace === "bot" ? "Tap again to drop the saved game" : saved ? "New game" : "Play"}
        </button>
        <div className="seg" role="radiogroup" aria-label="Difficulty">
          {DIFFICULTIES.map((d) => <button key={d} role="radio" aria-checked={d === difficulty} className={d === difficulty ? "is-on" : ""} onClick={() => pick(d)}>{LABEL[d]}</button>)}
        </div>
        <p className="menu-blurb">{BLURB[difficulty]}{record.won + record.lost > 0 && <span> Won {record.won}, lost {record.lost}.</span>}</p>
        <button className="secondary-btn wide" onClick={() => start("pass")}>{replace === "pass" ? "Tap again to drop the saved game" : "Two players, one device"}</button>
        <button className="link-btn" onClick={() => setHowTo(true)}>How to play</button>
      </div>
      {howTo && <HowTo onClose={() => setHowTo(false)} />}
    </main>
  );
}

export default function App() {
  const [game, setGame] = useState<Game | null>(null);
  return (
    <>
      <CardDefs />
      {game ? <Table initial={game} onMenu={() => setGame(null)} /> : <Menu onPlay={setGame} />}
    </>
  );
}
