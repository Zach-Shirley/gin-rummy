import { useEffect, useMemo, useRef, useState } from "react";
import { cardLabel, rankOf, suitOf, type Card } from "../engine/cards";
import { KNOCK_LIMIT, discard, drawStock, knock, nextHand, other, passOffer, takePile, topOfPile, type LastAction, type Seat } from "../engine/game";
import { bestArrangement, discardOptions } from "../engine/melds";
import { PlayingCard } from "./Card";
import { coachLine } from "./coach";
import { Dialog, MuteIcon } from "./Dialog";
import { useFlip } from "./flip";
import { HowTo } from "./HowTo";
import { ShowdownDialog } from "./Showdown";
import { isMuted, setMuted, sfx } from "./sound";
import { load, save } from "./storage";
import { BOT_NAME, BOT_SEAT, loadStats, useGame, type Game } from "./useGame";

type SortMode = "melds" | "suit" | "rank";
const SORT_NAME: Record<SortMode, string> = { melds: "Melds", suit: "Suit", rank: "Rank" };
const NEXT_SORT: Record<SortMode, SortMode> = { melds: "suit", suit: "rank", rank: "melds" };

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const onChange = () => setMatches(m.matches);
    onChange();
    m.addEventListener("change", onChange);
    return () => m.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

interface Shown {
  card: Card;
  /** Which meld it is in, or -1. */
  meld: number;
  gap: boolean;
}

function arrange(hand: Card[], sort: SortMode): Shown[] {
  const a = bestArrangement(hand);
  const byRank = (x: Card, y: Card) => rankOf(x) - rankOf(y) || x - y;
  const meldOf = (c: Card) => a.melds.findIndex((m) => m.includes(c));
  if (sort !== "melds") {
    return [...hand].sort(sort === "suit" ? (x, y) => x - y : byRank).map((card, i, all) => ({ card, meld: meldOf(card), gap: sort === "suit" && i > 0 && suitOf(card) !== suitOf(all[i - 1]) }));
  }
  const groups = [...a.melds.map((m) => [...m].sort(byRank)), [...a.deadwood].sort(byRank)];
  return groups.flatMap((g, gi) => g.map((card, i) => ({ card, meld: gi < a.melds.length ? gi : -1, gap: i === 0 && gi > 0 })));
}

/** "Rowan took 7♣ and threw K♦." from the last few actions. */
function describe(recent: LastAction[], seat: Seat, name: string): string {
  const acts: LastAction[] = [];
  for (let i = recent.length - 1; i >= 0; i--) {
    if (recent[i].type === "deal" || recent[i].seat !== seat) break;
    acts.unshift(recent[i]);
  }
  if (!acts.length) return "";
  const words = acts.slice(-2).map((a) => {
    if (a.type === "pass") return "passed";
    if (a.type === "stock") return "drew";
    if (a.type === "take") return `took ${cardLabel(a.card!)}`;
    if (a.type === "knock") return "knocked";
    return `threw ${cardLabel(a.card!)}`;
  });
  return `${name} ${words.join(" and ")}.`;
}

export function Table({ initial, onMenu }: { initial: Game; onMenu: () => void }) {
  const [dialog, setDialog] = useState<"pause" | "howto" | "knock" | null>(null);
  const [tip, setTip] = useState(() => initial.mode === "bot" && !load("gin-rummy.tipSeen", false));
  const { game, act, restart, botTurn } = useGame(initial, dialog !== null || tip);
  const { state: s, mode, difficulty } = game;
  const [selected, setSelected] = useState<Card | null>(null);
  const [selectedAt, setSelectedAt] = useState(0);
  const [hint, setHint] = useState("");
  const [sort, setSort] = useState<SortMode>(() => load<SortMode>("gin-rummy.sort", "melds"));
  const [mutedNow, setMutedNow] = useState(isMuted());
  // Advice on every turn until the first hand is finished.
  const [coaching, setCoaching] = useState(() => initial.mode === "bot" && initial.state.handNumber === 0 && !load("gin-rummy.coached", false) && Object.values(loadStats()).every((r) => r.won + r.lost === 0));
  const [confirmRestart, setConfirmRestart] = useState(false);
  const narrow = useMedia("(max-width: 640px)");
  const root = useRef<HTMLDivElement>(null);

  const names: [string, string] = mode === "bot" ? ["You", BOT_NAME[difficulty]] : ["Player 1", "Player 2"];
  const playing = s.phase === "offer" || s.phase === "draw" || s.phase === "discard";

  // Pass and play: whoever is about to play must uncover their own hand.
  const turnKey = `${s.handNumber}-${s.turn}-${s.discards}-${s.phase === "offer" ? "offer" : ""}`;
  const [uncovered, setUncovered] = useState("");
  const stayed = uncovered === turnKey || (uncovered.endsWith("offer") && uncovered === `${turnKey}offer`);
  const covered = mode === "pass" && playing && !stayed;

  const viewer: Seat = mode === "bot" ? 0 : s.turn;
  const rival = other(viewer);
  const myTurn = playing && !botTurn && !covered;
  const hand = s.hands[viewer];
  const top = topOfPile(s);
  const shown = useMemo(() => arrange(hand, sort), [hand, sort]);

  useEffect(() => {
    setSelected(null);
    setHint("");
  }, [s.last.id]);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(""), 2600);
    return () => clearTimeout(t);
  }, [hint]);

  // Let the last card land before showing the result.
  const [showResult, setShowResult] = useState(!playing);
  useEffect(() => {
    if (playing) {
      setShowResult(false);
      return;
    }
    if (mode === "bot") {
      save("gin-rummy.coached", true);
      setCoaching(false);
    }
    const t = setTimeout(() => {
      setShowResult(true);
      if (!s.showdown) return;
      if (mode === "bot" && s.showdown.winner === BOT_SEAT) sfx.lose();
      else if (s.phase === "gameOver" || s.showdown.kind !== "knock") sfx.moon();
      else sfx.win();
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [playing]);

  // Sounds for each action.
  const heard = useRef(s.last.id);
  useEffect(() => {
    if (heard.current === s.last.id) return;
    heard.current = s.last.id;
    if (s.last.type === "deal") sfx.deal(10);
    else if (s.last.type === "pass") sfx.select();
    else sfx.card();
  }, [s.last.id, s.last.type]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || dialog !== null || !playing) return;
      // Or the new dialog's own Escape handler would close it again straight away.
      e.stopImmediatePropagation();
      setDialog("pause");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [dialog, playing]);

  useFlip(root, [s.last.id, sort, covered, narrow], (key) => {
    const { type, seat } = s.last;
    if (key.startsWith("c")) {
      if (type === "stock") return ".stock";
      if (type === "take") return ".discard-pile";
      if ((type === "discard" || type === "knock") && seat !== viewer) return ".opp-hand";
      if (type === "deal") return ".stock";
      return null;
    }
    // A face-down card arriving in the rival's hand.
    return type === "take" ? ".discard-pile" : ".stock";
  });

  const options = useMemo(() => (myTurn && s.phase === "discard" ? discardOptions(hand, s.taken) : []), [myTurn, s.phase, hand, s.taken]);
  const bestKnock = options[0] && options[0].points <= KNOCK_LIMIT ? options[0] : null;
  const chosen = selected !== null ? options.find((o) => o.card === selected) : undefined;
  const knockWith = chosen ? (chosen.points <= KNOCK_LIMIT ? chosen : null) : bestKnock;
  const deadwood = options.length ? (chosen ?? options[0]).points : bestArrangement(hand).points;

  const dismissTip = () => {
    setTip(false);
    save("gin-rummy.tipSeen", true);
  };
  const doKnock = (card: Card) => {
    save("gin-rummy.knockSeen", true);
    setDialog(null);
    act((g) => knock(g, card));
  };
  const onKnock = () => {
    if (!knockWith) return;
    // The first knock is explained before it happens. Gin needs no second thought.
    if (knockWith.points > 0 && !load("gin-rummy.knockSeen", false)) setDialog("knock");
    else doKnock(knockWith.card);
  };
  const throwCard = (card: Card) => act((g) => discard(g, card));
  const onCard = (card: Card) => {
    if (!myTurn) return;
    if (s.phase === "offer") return setHint(top === null ? "" : `Take ${cardLabel(top)}, or pass.`);
    if (s.phase === "draw") return setHint("Draw a card first: tap the deck or the face-up card.");
    if (card === s.taken) return setHint("You just took that one, so you can't throw it back this turn.");
    if (selected === card) {
      // A second tap throws it, but not an accidental double tap.
      if (Date.now() - selectedAt > 350) throwCard(card);
      return;
    }
    sfx.select();
    setSelected(card);
    setSelectedAt(Date.now());
  };
  const onStock = () => {
    if (!myTurn) return;
    if (s.phase === "offer") setHint("First decide on the face-up card: take it or pass.");
    else if (s.phase === "draw") act(drawStock);
    else setHint("You've drawn. Now throw a card away.");
  };
  const onPile = () => {
    if (!myTurn) return;
    if (s.phase === "discard") {
      if (selected !== null) throwCard(selected);
      else setHint("Choose a card to throw away.");
    } else if (s.mustDrawStock) setHint("You both passed on that card, so draw from the deck.");
    else act(takePile);
  };

  const rivalDid = describe(s.recent, rival, names[rival]);
  const knockerName = s.last.seat === 0 && mode === "bot" ? "You knock" : `${names[s.last.seat]} knocks`;
  const prompt = !playing
    ? !s.showdown ? "The deck ran out." : s.showdown.kind === "gin" ? "Gin!" : `${knockerName}!`
    : botTurn
      ? s.last.type === "deal"
        ? `${names[1]} gets first pick of the face-up card.`
        : `${names[1]} is thinking…`
      : s.phase === "offer"
        ? "Take the face-up card or pass?"
        : s.phase === "draw"
          ? s.mustDrawStock ? "Both passed. Draw from the deck." : "Draw from the deck, or take the face-up card."
          : bestKnock
            ? bestKnock.points === 0 ? "You have gin!" : "You can knock, or throw a card and play on."
            : "Throw away one card.";
  const coach = coaching && myTurn ? coachLine(s, viewer) : "";
  const status = hint || coach || prompt;

  const rows = narrow && shown.length > 6 ? [shown.slice(0, Math.ceil(shown.length / 2)), shown.slice(Math.ceil(shown.length / 2))] : [shown];
  const canDraw = myTurn && s.phase === "draw";
  const canTake = myTurn && (s.phase === "offer" || (s.phase === "draw" && !s.mustDrawStock));
  // Keep the old score up until the hands are shown, so it doesn't give the result away.
  const shownScore = (seat: Seat) => s.scores[seat] - (!playing && !showResult && s.showdown?.winner === seat ? s.showdown.points : 0);
  const toggleMute = () => {
    setMuted(!mutedNow);
    setMutedNow(!mutedNow);
  };

  return (
    <div className="table-screen" ref={root}>
      <header className="topbar">
        <button className="icon-btn" onClick={() => setDialog("pause")} aria-label="Pause">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" /></svg>
        </button>
        <div className="score-strip" aria-label="Score, first to 100">
          <span className={playing && s.turn === 0 ? "is-turn" : ""}>{names[0]} <strong>{shownScore(0)}</strong></span>
          <small>to 100</small>
          <span className={playing && s.turn === 1 ? "is-turn" : ""}>{names[1]} <strong>{shownScore(1)}</strong></span>
        </div>
        <button className="icon-btn" onClick={toggleMute} aria-label={mutedNow ? "Turn sound on" : "Mute"} aria-pressed={mutedNow}>
          <MuteIcon muted={mutedNow} />
        </button>
      </header>

      <section className="rival">
        <div className="opp-hand">
          {s.hands[rival].map((_, i) => <div key={i} data-flip={covered ? undefined : `r${i}`} className="opp-slot"><PlayingCard faceDown className="opp-card" /></div>)}
        </div>
        <div className={`plate ${playing && s.turn === rival ? "is-acting" : ""}`}>
          <strong>{names[rival]}</strong>
          <span>{s.dealer === rival ? "dealt this hand" : `${s.hands[rival].length} cards`}</span>
        </div>
      </section>

      <section className="centre">
        {rivalDid && !covered && <p className="rival-did">{rivalDid}</p>}
        <div className="piles">
          <div className="pile-col">
            <button className={`pile stock ${canDraw ? "is-live" : ""}`} onClick={onStock} aria-label={`Draw from the deck, ${s.stock.length} cards left`}>
              <PlayingCard faceDown />
            </button>
            <span className="pile-label">Deck · {s.stock.length}</span>
          </div>
          <div className="pile-col">
            <button className={`pile discard-pile ${canTake || (chosen && myTurn) ? "is-live" : ""}`} onClick={onPile} aria-label={top === null ? "Face-up pile, empty" : `Face-up pile, ${cardLabel(top)} on top`}>
              {s.pile.length > 1 && <PlayingCard card={s.pile[s.pile.length - 2]} className="under" />}
              {top !== null && <div key={top} className="pile-top" data-flip={`c${top}`}><PlayingCard card={top} /></div>}
            </button>
            <span className="pile-label">Face-up</span>
          </div>
        </div>
      </section>

      <section className="mine">
        <p className={`status ${hint ? "is-hint" : ""} ${coaching ? "is-coach" : ""}`} role="status">{covered ? "" : status}</p>
        <div className="hand-tools">
          <span className={`deadwood ${deadwood <= KNOCK_LIMIT ? "is-low" : ""}`}>{covered ? " " : <>Deadwood <strong>{deadwood}</strong>{chosen ? ` without ${cardLabel(chosen.card)}` : options.length ? " after your best throw" : deadwood > KNOCK_LIMIT ? ` · knock at ${KNOCK_LIMIT}` : ""}</>}</span>
          <button className="pill-btn" onClick={() => { const n = NEXT_SORT[sort]; setSort(n); save("gin-rummy.sort", n); }}>Sort: {SORT_NAME[sort]}</button>
        </div>
        <div className="hand">
          {!covered && rows.map((row, ri) => (
            <div className="hand-row" key={ri}>
              {row.map(({ card, meld, gap }, i) => (
                <div
                  key={card}
                  data-flip={`c${card}`}
                  className={`slot ${gap && i > 0 ? "gap" : ""} ${meld >= 0 ? `m${meld}` : ""} ${selected === card ? "is-selected" : ""} ${s.drawn === card && myTurn ? "is-new" : ""} ${card === s.taken && myTurn ? "is-taken" : ""}`}
                >
                  <PlayingCard card={card} selected={selected === card} onClick={() => onCard(card)} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="actions">
          {myTurn && s.phase === "offer" && top !== null && (
            <>
              <button className="secondary-btn" onClick={() => act(passOffer)}>Pass</button>
              <button className="secondary-btn" onClick={() => act(takePile)}>Take {cardLabel(top)}</button>
            </>
          )}
          {canDraw && top !== null && (
            <>
              <button className="primary-btn" onClick={() => act(drawStock)}>Draw from deck</button>
              {!s.mustDrawStock && <button className="secondary-btn" onClick={() => act(takePile)}>Take {cardLabel(top)}</button>}
            </>
          )}
          {myTurn && s.phase === "discard" && (
            <>
              <button className={knockWith ? "secondary-btn" : "primary-btn"} disabled={!chosen} onClick={() => chosen && throwCard(chosen.card)}>
                {chosen ? `Throw ${cardLabel(chosen.card)}` : "Pick a card"}
              </button>
              {knockWith && (
                <button className="knock-btn" onClick={onKnock}>
                  {knockWith.points === 0 ? "Gin!" : `Knock with ${knockWith.points}`}
                  <small>throwing {cardLabel(knockWith.card)}</small>
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {tip && mode === "bot" && s.handNumber === 0 && playing && dialog === null && (
        <div className="tip" role="note">
          <div>
            <p>Collect <strong>sets</strong> (7♣ 7♦ 7♠) and <strong>runs</strong> (4♥ 5♥ 6♥).</p>
            <p>Cards in neither are <strong>deadwood</strong>. Get it down to <strong>10 points or less</strong> and you can end the hand by knocking.</p>
          </div>
          <button className="primary-btn" onClick={dismissTip}>Got it</button>
        </div>
      )}

      {covered && dialog === null && (
        <div className="cover">
          <h2>{names[s.turn]}'s turn</h2>
          {rivalDid ? <p>{rivalDid}</p> : <p>Hand {s.handNumber + 1}. {names[s.turn]} plays first.</p>}
          <p className="muted">Pass the device to {names[s.turn]}. No peeking!</p>
          <button className="primary-btn" onClick={() => setUncovered(turnKey)}>I'm {names[s.turn]}: show my cards</button>
          <button className="link-btn" onClick={() => setDialog("pause")}>Pause</button>
        </div>
      )}

      {!playing && showResult && dialog === null && (
        <ShowdownDialog s={s} names={names} mode={mode} onNext={() => act(nextHand)} onNewGame={restart} onMenu={onMenu} />
      )}

      {dialog === "pause" && (
        <Dialog title="Paused" onClose={() => { setDialog(null); setConfirmRestart(false); }}>
          <div className="menu-list">
            <button className="primary-btn wide" onClick={() => { setDialog(null); setConfirmRestart(false); }}>Resume</button>
            <button className="secondary-btn wide" onClick={() => setDialog("howto")}>How to play</button>
            <button className="secondary-btn wide" onClick={toggleMute}>Sound: {mutedNow ? "off" : "on"}</button>
            <button className="secondary-btn wide" onClick={() => {
              if (!confirmRestart) return setConfirmRestart(true);
              setConfirmRestart(false);
              setUncovered("");
              restart();
              setDialog(null);
            }}>{confirmRestart ? "Tap again to lose this game and restart" : "Restart game"}</button>
            <button className="secondary-btn wide" onClick={onMenu}>Main menu<small>Your game is saved</small></button>
          </div>
        </Dialog>
      )}
      {dialog === "knock" && knockWith && (
        <Dialog className="knock-help" title={`Knock with ${knockWith.points}?`} onClose={() => setDialog(null)}>
          <div className="howto">
            <p>You throw {cardLabel(knockWith.card)} and the hand ends. Both hands are turned over.</p>
            <ul>
              <li>{names[rival]} may add spare cards to your sets and runs. Those are <strong>lay-offs</strong> and stop counting.</li>
              <li>If {names[rival]} still has <strong>more than {knockWith.points}</strong> deadwood, you score the difference.</li>
              <li>If {names[rival]} has <strong>{knockWith.points} or less</strong>, you are <strong>undercut</strong>: {names[rival]} scores the difference plus 25.</li>
            </ul>
            <div className="sd-actions">
              <button className="knock-btn wide" onClick={() => doKnock(knockWith.card)}>Knock</button>
              <button className="secondary-btn wide" onClick={() => setDialog(null)}>Keep playing</button>
            </div>
          </div>
        </Dialog>
      )}
      {dialog === "howto" && <HowTo onClose={() => setDialog("pause")} />}
    </div>
  );
}
