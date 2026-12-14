import { Guide, step, toggle, useDestination } from '@/features/setup/Guide';
import React from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { CollapsibleSection, FeatureToggle, LoadingSpinner, SaveBar } from '@/components/ui';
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

export const GamesPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const [params] = useSearchParams();
  const resultsRequested = params.get('section') === 'event-horizon';
  const { destination, channelIssue } = useDestination(guildId!);
  const { data, availableEmojis, isLoading, isError, save, isSaving, saveError } = useGamesConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<GamesConfig>(data);

  if (isLoading) return <LoadingSpinner />;
  // config-hybrid is admin-gated; a 403 means the viewer can't manage settings.
  if (isError || !form) return <div className="feature-page"><p>Unable to load game settings.</p></div>;

  const masterOff = !form.enabled;
  const goodDeedsErrors = validateGoodDeeds(form.good_deeds);
  const slotErrors = validateSlotsConfig(form.slots);
  const resultsIssue = form.event_horizon.daily_results_enabled ? channelIssue(form.event_horizon.daily_results_channel_id, false) : undefined;
  const validationErrors = [...slotErrors, ...goodDeedsErrors, ...validateEventHorizon(form.event_horizon), ...(resultsIssue ? [resultsIssue] : [])];

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Games</h1>
        <p>Enable and configure every game and gambling feature for your server in one place.</p>
      </div>

      <Guide review={review} name="Games" auto={!resultsRequested} action="Choose games" finish="Save settings" busy={isSaving} unchanged={!isDirty}
        onApply={() => save(form)} state={form.enabled ? 'On' : 'Off'} issue={validationErrors[0]}
        steps={[
          step('What can members play?', 'Choose games individually. Review payouts and limits in the full editor. Event Horizon runs separately.', (['slots','heist','good_deeds','blackjack','coinflip','rps','deathroll','mines','keno'] as const).filter(k=>form[k].enabled).join(', ')||'None',
          <div className="guide-choices">{(['slots','heist','good_deeds','blackjack','coinflip','rps','deathroll','mines','keno'] as const).map(k=><button type="button" key={k} aria-pressed={form[k].enabled} onClick={()=>setForm({[k]:{...form[k],enabled:!form[k].enabled}})}>{k==='rps'?'Rock Paper Scissors':k.replace('_',' ')} · {form[k].enabled?'On':'Off'}</button>)}</div>),
          toggle('Make selected games available?', 'Turning this off preserves your choices. Event Horizon results and prizes are independent.',form.enabled, enabled=>setForm({enabled})),
        ]}
      />
      <FeatureToggle
        label="Games Enabled"
        enabled={form.enabled}
        onChange={(v) => setForm({ enabled: v })}
        description="Controls games played with commands. Event Horizon results and prizes run separately."
      />

      {masterOff && (
        <div
          className="dashboard-inline-alert"
          style={{ color: 'var(--error-color)' }}
        >
          <TriangleAlert size={18} />
          <span>Game commands are paused. Event Horizon remains available.</span>
        </div>
      )}

      <div style={{ opacity: masterOff ? 0.5 : 1, pointerEvents: masterOff ? 'none' : 'auto', transition: 'opacity 0.2s' }}>
        <CollapsibleSection title="Slots" defaultOpen>
          <SlotsSection
            value={form.slots}
            onChange={(updates) => setForm({ slots: { ...form.slots, ...updates } })}
            availableEmojis={availableEmojis}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Bank Heist">
          <HeistSection
            guildId={guildId!}
            value={form.heist}
            onChange={(updates) => setForm({ heist: { ...form.heist, ...updates } })}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Good Deeds">
          <GoodDeedsSection
            guildId={guildId!}
            value={form.good_deeds}
            onChange={(updates) => setForm({
              good_deeds: { ...form.good_deeds, ...updates },
            })}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Blackjack">
          <BlackjackSection
            value={form.blackjack}
            onChange={(updates) => setForm({ blackjack: { ...form.blackjack, ...updates } })}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Coinflip">
          <SimpleGameSection
            command="/games coinflip"
            description="Flip a coin for a chance to win Acosmicoins."
            enabled={form.coinflip.enabled}
            onChange={(v) => setForm({ coinflip: { enabled: v } })}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Rock Paper Scissors">
          <SimpleGameSection
            command="/games rockpaperscissors"
            description="Challenge another member to a best-of-three duel."
            enabled={form.rps.enabled}
            onChange={(v) => setForm({ rps: { enabled: v } })}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Deathroll">
          <SimpleGameSection
            command="/games deathroll"
            description="Take turns rolling down — first to hit 1 loses the pot."
            enabled={form.deathroll.enabled}
            onChange={(v) => setForm({ deathroll: { enabled: v } })}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Mines">
          <SimpleGameSection
            command="/games mines"
            description="Reveal safe tiles and cash out before hitting a mine."
            enabled={form.mines.enabled}
            onChange={(v) => setForm({ mines: { enabled: v } })}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Keno">
          <SimpleGameSection
            command="/games keno"
            description="Pick your lucky numbers and match the draw to win big."
            enabled={form.keno.enabled}
            onChange={(v) => setForm({ keno: { enabled: v } })}
          />
        </CollapsibleSection>
      </div>

      {/* Event Horizon is a Discord Activity, not a /games command, so the Games master switch does not gate it. */}
      <Guide review={review} name="Event Horizon results" auto={resultsRequested} action="Set results channel" finish="Save games" busy={isSaving} issue={validationErrors[0]} unchanged={!isDirty} onApply={()=>save(form)}
        steps={[
          toggle('Post daily results?', 'Daily prizes always apply. The Games switch is separate.', form.event_horizon.daily_results_enabled,daily_results_enabled=>setForm({event_horizon:{...form.event_horizon,daily_results_enabled}})),
          ...(form.event_horizon.daily_results_enabled ? [destination(form.event_horizon.daily_results_channel_id,daily_results_channel_id=>setForm({event_horizon:{...form.event_horizon,daily_results_channel_id}}),'Where should results go?','Most used launch channel',false)] : []),
        ]}/>
      <CollapsibleSection title="Event Horizon">
        <EventHorizonSection
          guildId={guildId!}
          value={form.event_horizon}
          onChange={(updates) => setForm({ event_horizon: { ...form.event_horizon, ...updates } })}
        />
      </CollapsibleSection>

      <SaveBar review={review}
        isDirty={isDirty}
        onSave={() => {
          if (validationErrors.length === 0) save(form);
        }}
        onDiscard={resetForm}
        isSaving={isSaving}
        saveError={saveError}
        saveDisabled={validationErrors.length > 0}
        validationMessage={validationErrors[0]}
      />
    </div>
  );
};
