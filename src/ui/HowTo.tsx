import { parseCards } from "../engine/cards";
import { PlayingCard } from "./Card";
import { Dialog } from "./Dialog";

const Row = ({ cards, className = "" }: { cards: string; className?: string }) => (
  <div className={`howto-cards ${className}`}>{parseCards(cards).map((c) => <PlayingCard key={c} card={c} />)}</div>
);

export function HowTo({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How to play" onClose={onClose}>
      <div className="howto">
        <p><strong>Be the first to 100 points.</strong> Win points by matching up your ten cards before your opponent does.</p>
        <h3>Make melds</h3>
        <div className="howto-pair">
          <div><Row cards="7C 7D 7S" /><p>A <strong>set</strong>: three or four of a kind.</p></div>
          <div><Row cards="4H 5H 6H" /><p>A <strong>run</strong>: three or more in order, same suit. Aces are low.</p></div>
        </div>
        <p>Cards in no meld are <strong>deadwood</strong>. They cost their number; J, Q and K cost 10 and an ace costs 1. The game finds your melds for you.</p>
        <h3>Your turn</h3>
        <p>Draw one card, from the deck or the face-up pile. Then throw one away. To start a hand, each player may take the face-up card or pass.</p>
        <h3>Ending the hand</h3>
        <ul>
          <li><strong>Knock</strong> when your deadwood is 10 or less. You win the difference between the two deadwood counts.</li>
          <li><strong>Lay-offs:</strong> when you are knocked on, your spare cards that fit the knocker's melds are added there and don't count.</li>
          <li><strong>Gin</strong> is no deadwood at all: 25 points plus all their deadwood, and no lay-offs.</li>
          <li><strong>Undercut:</strong> if the knocker's deadwood isn't the lower one, the other player wins the difference plus 25.</li>
        </ul>
        <p className="muted">If only two cards are left in the deck and nobody has knocked, the hand is a draw. At the end of the game the winner gets 100 extra (200 if the loser won no hands), and both players get 25 for each hand won.</p>
      </div>
    </Dialog>
  );
}
