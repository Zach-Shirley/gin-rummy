import { cardLabel, type Card } from "../engine/cards";
import { GIN_BONUS, TARGET, UNDERCUT_BONUS, finalTally, other, type GameState, type Seat } from "../engine/game";
import { PlayingCard } from "./Card";
import { Dialog } from "./Dialog";

type Names = [string, string];

function Group({ cards, label, laid = [], dead }: { cards: Card[]; label?: string; laid?: Card[]; dead?: boolean }) {
  if (!cards.length) return null;
  return (
    <div className={`sd-group ${dead ? "is-dead" : ""}`}>
      <div className="sd-cards">
        {cards.map((c) => <PlayingCard key={c} card={c} className={laid.includes(c) ? "is-laid" : ""} />)}
      </div>
      {label && <span className="sd-label">{label}</span>}
    </div>
  );
}

const byRank = (a: Card, b: Card) => (a % 13) - (b % 13) || a - b;

export function headline(s: GameState, names: Names, mode: "bot" | "pass"): string {
  const sd = s.showdown;
  if (!sd) return "Hand drawn";
  const you = (seat: Seat) => mode === "bot" && seat === 0;
  if (sd.kind === "gin") return you(sd.knocker) ? "Gin! You went gin" : `${names[sd.knocker]} went gin`;
  if (sd.kind === "undercut") return you(sd.winner) ? `You undercut ${names[sd.knocker]}!` : `${names[sd.winner]} undercut ${you(sd.knocker) ? "you" : names[sd.knocker]}`;
  return you(sd.knocker) ? "You knocked and won" : `${names[sd.knocker]} knocked and won`;
}

/** What happened, in plain words: lay-offs first, since they can decide an undercut. */
function explain(s: GameState, names: Names, mode: "bot" | "pass"): string {
  const sd = s.showdown!;
  const k = sd.knocker;
  const d = other(k);
  const you = (seat: Seat) => mode === "bot" && seat === 0;
  const whose = (seat: Seat) => (you(seat) ? "your" : `${names[seat]}'s`);
  const out: string[] = [];
  const cards = sd.defence.layOffs.map((l) => cardLabel(l.card));
  if (cards.length) {
    const list = cards.length > 1 ? `${cards.slice(0, -1).join(", ")} and ${cards[cards.length - 1]}` : cards[0];
    const fit = cards.length > 1 ? "fit" : "fits";
    out.push(`${you(d) ? "Your" : whose(d)} ${list} ${fit} ${whose(k)} melds, so ${cards.length > 1 ? "they don't" : "it doesn't"} count (${cards.length > 1 ? "lay-offs" : "a lay-off"}).`);
  }
  if (sd.kind === "undercut") {
    out.push(`${names[d]} had ${sd.defence.points} deadwood, no more than ${whose(k)} ${sd.attack.points}, so ${you(d) ? "you win" : `${names[d]} wins`} the hand.`);
  }
  return out.join(" ");
}

function ScoreBars({ s, names }: { s: GameState; names: Names }) {
  return (
    <div className="bars">
      {([0, 1] as Seat[]).map((seat) => {
        const h = s.history[s.history.length - 1];
        const gained = h.winner === seat ? h.points : 0;
        return (
          <div className="bar-row" key={seat}>
            <span className="bar-name">{names[seat]}</span>
            <span className="bar"><i style={{ width: `${Math.min(100, (s.scores[seat] / TARGET) * 100)}%` }} /></span>
            <strong>{s.scores[seat]}</strong>
            <span className="bar-gain">{gained ? `+${gained}` : ""}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ShowdownDialog({ s, names, mode, onNext, onNewGame, onMenu }: { s: GameState; names: Names; mode: "bot" | "pass"; onNext: () => void; onNewGame: () => void; onMenu: () => void }) {
  const sd = s.showdown;
  const over = s.phase === "gameOver";
  if (!sd) {
    return (
      <Dialog title="Hand drawn" className="showdown">
        <p>Only two cards were left in the deck and nobody knocked, so nobody scores. The same player deals again.</p>
        <ScoreBars s={s} names={names} />
        <button className="primary-btn wide" onClick={onNext}>Next hand</button>
      </Dialog>
    );
  }
  const k = sd.knocker;
  const d = other(k);
  const laid = sd.defence.layOffs;
  const attackMelds = sd.attack.melds.map((m, i) => [...m, ...laid.filter((l) => l.meld === i).map((l) => l.card)].sort(byRank));
  const pts = `${sd.points} ${sd.points === 1 ? "point" : "points"}`;
  const why = explain(s, names, mode);
  const sum =
    sd.kind === "gin"
      ? `${GIN_BONUS} for gin + ${sd.defence.points} deadwood = ${pts}`
      : sd.kind === "undercut"
        ? `${sd.attack.points} − ${sd.defence.points} deadwood + ${UNDERCUT_BONUS} for the undercut = ${pts}`
        : `${sd.defence.points} − ${sd.attack.points} deadwood = ${pts}`;
  const tally = over ? finalTally(s) : null;
  const title = tally ? (mode === "bot" && tally.winner === 0 ? "You win the game!" : `${names[tally.winner]} wins the game`) : headline(s, names, mode);
  return (
    <Dialog title={title} className={`showdown ${tally ? "is-over" : ""}`}>
      {tally && <p className="sd-sub">{headline(s, names, mode)}</p>}
      <div className="sd-hands">
      <section className="sd-hand">
        <div className="sd-who"><strong>{names[k]}</strong><span>{sd.kind === "gin" ? "gin" : `knocked with ${sd.attack.points}`}</span></div>
        <div className="sd-groups">
          {attackMelds.map((m, i) => <Group key={i} cards={m} laid={laid.map((l) => l.card)} />)}
          <Group cards={[...sd.attack.deadwood].sort(byRank)} dead label="deadwood" />
        </div>
      </section>
      <section className="sd-hand">
        <div className="sd-who">
          <strong>{names[d]}</strong>
          <span>{sd.defence.points} deadwood{laid.length ? `, laid off ${laid.length}` : ""}</span>
        </div>
        <div className="sd-groups">
          {sd.defence.melds.map((m, i) => <Group key={i} cards={[...m].sort(byRank)} />)}
          <Group cards={[...sd.defence.deadwood].sort(byRank)} dead label="deadwood" />
        </div>
      </section>
      </div>
      <p className="sd-sum">{sum}</p>
      {why && <p className="sd-why">{why}</p>}
      {!tally && <ScoreBars s={s} names={names} />}
      {tally && (
        <table className="tally">
          <thead><tr><th>Final tally</th><th>{names[0]}</th><th>{names[1]}</th></tr></thead>
          <tbody>{tally.rows.map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.values[0]}</td><td>{r.values[1]}</td></tr>)}</tbody>
          <tfoot><tr><td>Total</td><td>{tally.totals[0]}</td><td>{tally.totals[1]}</td></tr></tfoot>
        </table>
      )}
      {tally && tally.totals[other(tally.winner)] >= tally.totals[tally.winner] && <p className="sd-why">Bonuses are just for the record: the first to 100 hand points wins.</p>}
      <div className="sd-actions">
        {over ? (
          <>
            <button className="primary-btn wide" onClick={onNewGame}>Play again</button>
            <button className="secondary-btn wide" onClick={onMenu}>Main menu</button>
          </>
        ) : (
          <button className="primary-btn wide" onClick={onNext}>Next hand</button>
        )}
      </div>
    </Dialog>
  );
}
