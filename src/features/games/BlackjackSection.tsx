import { Check } from 'lucide-react';
import { FeatureToggle } from '@/components/ui';
import type { BlackjackConfig } from '@/types/features';
import './blackjack.css';

// Local copies of the Discord emoji in Core's blackjack_game.CARD_SETS.
// Ordered back, heart, spade so the overlapping cards leave both ranks visible.
const decks = [
  { id: 'classic', label: 'Classic', cards: ['1522631971275149314', '1522433646609301585', '1522433637054939156'] },
  { id: 'cyan', label: 'Cyan Neon', cards: ['1523826150017601636', '1523826151661895761', '1523826170767081663'] },
];

interface BlackjackSectionProps {
  value: BlackjackConfig;
  onChange: (updates: Partial<BlackjackConfig>) => void;
}

export function BlackjackSection({ value, onChange }: BlackjackSectionProps) {
  return (
    <>
      <FeatureToggle label="Blackjack" enabled={value.enabled} onChange={enabled => onChange({ enabled })} />
      <div className="blackjack-decks" role="group" aria-label="Card design">
        {decks.map(({ id, label, cards }) => {
          const selected = id === (value.card_set || 'classic');
          return (
            <button type="button" key={id} aria-pressed={selected} disabled={!value.enabled}
              onClick={() => onChange({ card_set: id })}>
              <span className="deck-hand" aria-hidden="true">
                {cards.map(card => <img key={card} src={'/images/games/blackjack/' + card + '.png'} alt="" />)}
              </span>
              <span>{label} {selected && <Check size={16} aria-hidden />}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
