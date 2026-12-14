import { Guide, step, toggle, useDestination } from '@/features/setup/Guide';
import React from 'react';
import { Bomb, Coins, Dices, HandCoins, Landmark, Orbit, Scissors, Spade, Ticket, Cherry } from 'lucide-react';
import { SavedChannel, SavedState } from '@/features/setup/SavedSettings';
import './gamesOverview.css';
import { useParams, useSearchParams } from 'react-router-dom';
import { LoadingSpinner } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { GamesConfig } from '@/types/features';
import { useGamesConfig } from './useGamesConfig';
import { SlotsSection } from './SlotsSection';
import { HeistSection } from './HeistSection';
import { SimpleGameSection } from './SimpleGameSection';
import { BlackjackSection } from './BlackjackSection';
import { GoodDeedsSection, validateGoodDeeds } from './GoodDeedsSection';
import { EventHorizonSection, validateEventHorizon } from './EventHorizonSection';
import { validateSlotsConfig } from './slotSets';
import '@/styles/games.css';

const games = [
  ['slots', 'Slots', Cherry],
  ['heist', 'Bank Heist', Landmark],
  ['good_deeds', 'Good Deeds', HandCoins],
  ['blackjack', 'Blackjack', Spade],
  ['coinflip', 'Coin Flip', Coins],
  ['rps', 'Rock Paper Scissors', Scissors],
  ['deathroll', 'Deathroll', Dices],
  ['mines', 'Mines', Bomb],
  ['keno', 'Keno', Ticket],
] as const;

function GamesOverview({ saved }: { saved: GamesConfig }) {
  const { slots, heist, good_deeds, blackjack, event_horizon } = saved;
  const details: Partial<Record<typeof games[number][0], string>> = {
    slots: slots.symbol_sets.find(set => set.id === slots.active_set_id)?.name ?? 'Default symbols',
    heist: heist.max_crew + ' players max · ' + heist.cooldown_hours + 'h cooldown',
    good_deeds: good_deeds.channel_ids.length + ' channels · ' + good_deeds.min_cooldown_hours + '–' + good_deeds.max_cooldown_hours + 'h cooldown',
    blackjack: blackjack.card_set === 'cyan' ? 'Cyan Neon deck' : 'Classic deck',
  };
  return (
    <>
      <ul className="saved-games" aria-label="Saved game settings">
        {games.map(([key, label, Icon]) => (
          <li key={key}>
            <Icon aria-hidden size={19} />
            <div>{label}{details[key] && <small>{details[key]}</small>}</div>
            <SavedState on={saved.enabled && saved[key].enabled}>
              {saved[key].enabled ? saved.enabled ? 'On' : 'Paused' : 'Off'}
            </SavedState>
          </li>
        ))}
      </ul>
      <div className="saved-results">
        <Orbit size={20} aria-hidden />
        <div>Event Horizon <small>Daily prizes stay on even when games are paused.</small></div>
        {event_horizon.daily_results_enabled
          ? <span>Daily results · <SavedChannel id={event_horizon.daily_results_channel_id} empty="Most played channel" /></span>
          : <span>Daily results off</span>}
      </div>
    </>
  );
}

export const GamesPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const [params] = useSearchParams();
  const resultsRequested = params.get('section') === 'event-horizon';
  const { channelIssue } = useDestination(guildId!);
  const { data, availableEmojis, isLoading, isError, save, isSaving } = useGamesConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<GamesConfig>(data);

  if (isLoading) return <LoadingSpinner />;
  // config-hybrid is admin-gated; a 403 means the viewer can't manage settings.
  if (isError || !form || !data)
    return (
      <div className="feature-page">
        <p>Unable to load game settings.</p>
      </div>
    );

  const goodDeedsErrors = validateGoodDeeds(form.good_deeds);
  const slotErrors = validateSlotsConfig(form.slots);
  const resultsIssue = form.event_horizon.daily_results_enabled
    ? channelIssue(form.event_horizon.daily_results_channel_id, false)
    : undefined;
  const validationErrors = [
    ...slotErrors,
    ...goodDeedsErrors,
    ...validateEventHorizon(form.event_horizon),
    ...(resultsIssue ? [resultsIssue] : []),
  ];

  const results = step(
    'Post daily Event Horizon results?',
    'The Games switch has no effect on daily prizes or results.',
    form.event_horizon.daily_results_enabled ? 'Post results' : 'Prizes only',
    <EventHorizonSection
      guildId={guildId!}
      value={form.event_horizon}
      onChange={(updates) => setForm({ event_horizon: { ...form.event_horizon, ...updates } })}
    />,
    resultsIssue,
  );
  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Games</h1>
        <p>Choose what members can play and where daily results appear.</p>
      </div>

      <Guide
        onDiscard={resetForm}
        review={review}
        name="Games"
        wide
        summary={games.filter(([key]) => data[key].enabled).length + ' of ' + games.length +
          (data.enabled ? ' games enabled' : ' selected · Resume games to make them available')}
        overview={<GamesOverview saved={data} />}
        action="Choose games"
        finish="Save settings"
        busy={isSaving}
        unchanged={!isDirty}
        onApply={() => save(form)}
        state={data.enabled ? 'On' : 'Off'}
        issue={validationErrors[0]}
        steps={[
          ...(resultsRequested ? [results] : []),
          toggle(
            'Make selected games available?',
            'Pausing keeps your settings. Event Horizon prizes are separate.',
            form.enabled,
            (enabled) => setForm({ enabled }),
          ),
          step(
            'How should Slots work?',
            'Choose symbols, payouts and limits.',
            form.slots.enabled ? 'On' : 'Off',
            <>
              {' '}
              <SlotsSection
                value={form.slots}
                onChange={(updates) => setForm({ slots: { ...form.slots, ...updates } })}
                availableEmojis={availableEmojis}
              />
            </>,
            slotErrors[0],
          ),
          step(
            'Allow Bank Heist?',
            'Choose payouts and limits for the server.',
            form.heist.enabled ? 'On' : 'Off',
            <>
              {' '}
              <HeistSection
                guildId={guildId!}
                value={form.heist}
                onChange={(updates) => setForm({ heist: { ...form.heist, ...updates } })}
              />
            </>,
          ),
          step(
            'Allow Good Deeds?',
            'Set the rewards and risks.',
            form.good_deeds.enabled ? 'On' : 'Off',
            <>
              {' '}
              <GoodDeedsSection
                guildId={guildId!}
                value={form.good_deeds}
                onChange={(updates) =>
                  setForm({
                    good_deeds: { ...form.good_deeds, ...updates },
                  })
                }
              />
            </>,
            goodDeedsErrors[0],
          ),
          step(
            'Allow Blackjack?',
            'Pick the deck members see when they play.',
            form.blackjack.enabled ? 'On' : 'Off',
            <>
              {' '}
              <BlackjackSection
                value={form.blackjack}
                onChange={(updates) => setForm({ blackjack: { ...form.blackjack, ...updates } })}
              />
            </>,
          ),

          step(
            'Which other games can members play?',
            'Choose each game individually.',
            (['coinflip', 'rps', 'deathroll', 'mines', 'keno'] as const).filter((k) => form[k].enabled).length +
              ' of 5',
            <>
              {' '}
              <SimpleGameSection
                label="Coin Flip"
                description="Flip a coin for a chance to win Acosmicoins."
                enabled={form.coinflip.enabled}
                onChange={(v) => setForm({ coinflip: { enabled: v } })}
              />
              <SimpleGameSection
                label="Rock Paper Scissors"
                description="Challenge another member to a best-of-three duel."
                enabled={form.rps.enabled}
                onChange={(v) => setForm({ rps: { enabled: v } })}
              />
              <SimpleGameSection
                label="Deathroll"
                description="Take turns rolling down — first to hit 1 loses the pot."
                enabled={form.deathroll.enabled}
                onChange={(v) => setForm({ deathroll: { enabled: v } })}
              />
              <SimpleGameSection
                label="Mines"
                description="Reveal safe tiles and cash out before hitting a mine."
                enabled={form.mines.enabled}
                onChange={(v) => setForm({ mines: { enabled: v } })}
              />
              <SimpleGameSection
                label="Keno"
                description="Pick your lucky numbers and match the draw to win big."
                enabled={form.keno.enabled}
                onChange={(v) => setForm({ keno: { enabled: v } })}
              />
            </>,
          ),
          ...(!resultsRequested ? [results] : []),
        ]}
      />
    </div>
  );
};
