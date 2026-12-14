import { Guide, step, toggle } from '@/features/setup/Guide';
import { AiChannelScopeSection, AiToolSwitches } from './BehaviorTab';
import { AI_TOOL_CATALOG, BASIC_AI_TOOLS } from './useAiConfig';
import React, { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useAiConfig, AiConfig, advancedAiPayload, basicAiPayload } from './useAiConfig';
import { resolveAiTab } from './aiTabs';
import { AiStatusStrip } from './AiStatusStrip';
import { PersonalityTab } from './PersonalityTab';
import { takeoverErrors } from './takeover';
import { TakeoverCard } from './TakeoverCard';
import { MemoryTab } from './MemoryTab';
import { BehaviorTab, AiTimezone, ImageSafety } from './BehaviorTab';
import { LoadingSpinner, LoadFailed } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { useGuildChannels } from '@/hooks/useGuildChannels';
import './personality.css';

export const AiPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const [scopeChosen, setScopeChosen] = React.useState(false);
  const [params] = useSearchParams();
  const tab = resolveAiTab(params.get('tab'));
  const { data, hasAccess, configured, tier, isLoading, save, isSaving, endEffect } = useAiConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<AiConfig>(data);
  const { data: channels } = useGuildChannels(guildId!);

  const textChannels = useMemo(() => (channels ?? []).filter((c) => c.type === 0 || c.type === 5), [channels]);
  if (isLoading) return <LoadingSpinner />;

  if (!form || !data) return <LoadFailed title="AI settings didn't load" />;

  if (form.personalities.length === 0) return <div>No AI personalities found.</div>;

  const locked = !hasAccess;
  // Free and Plus send only the keys every plan may change; Pro and Max send the whole editable config.
  const saveAiConfig = () => save(locked ? basicAiPayload(form) : advancedAiPayload(form));
  // Free and Plus never send takeover keys, so only Pro and Max validate them.
  const takeoverProblems = locked ? {} : takeoverErrors(form);
  const takeoverInvalid = Object.keys(takeoverProblems).length > 0;

  const tools = locked ? BASIC_AI_TOOLS : AI_TOOL_CATALOG.map((t) => t.name);
  const channelList = (ids: string[]) =>
    ids.map((id) => '#' + (textChannels.find((c) => c.id === id)?.name ?? 'unavailable')).join(', ') || 'None';
  const summary =
    form.channel_mode === 'all'
      ? 'All channels'
      : form.channel_mode === 'exclude'
        ? 'All except ' + channelList(form.excluded_channels)
        : 'Only ' + channelList(form.allowed_channels);

  const voice = form.personalities.find((p) => p.id === form.active_personality_id)?.name ?? 'Default';
  const personality = step(
    'Which voice fits your server?',
    'Compare sample replies and choose a default personality.',
    locked ? 'Pro or Max' : voice,
    <PersonalityTab form={form} setForm={setForm} saved={data} locked={locked} guildId={guildId!} />,
  );
  const memory = step(
    'Remember what members share?',
    'Exclude private channels from learning. Memory management actions have their own confirmation.',
    locked ? 'Pro or Max' : form.memory_enabled ? 'On' : 'Off',
    <MemoryTab form={form} setForm={setForm} textChannels={textChannels} locked={locked} guildId={guildId!} />,
  );
  return (
    <div className="feature-page ai-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>AI Customization</h1>
        <p>Choose your server’s AI personality and how it joins the conversation.</p>
      </div>

      <AiStatusStrip form={data} saved={data} hasAccess={hasAccess} guildId={guildId!} onEndEffect={endEffect} />

      <Guide
        onDiscard={() => {
          resetForm();
          setScopeChosen(false);
        }}
        wide
        key={tab}
        name="AI chat"
        startOpen={tab !== 'behavior'}
        summary={summary}
        action="Edit AI settings"
        busy={isSaving}
        review={review}
        unchanged={!isDirty && (configured || !scopeChosen)}
        finish="Save AI settings"
        onApply={saveAiConfig}
        steps={[
          ...(tab === 'memory' ? [memory] : tab === 'personality' ? [personality] : []),
          toggle(
            'Should Acosmibot reply?',
            'Let members mention Acosmibot to ask a question. Replies use your server’s AI allowance.',
            form.enabled,
            (enabled) => setForm({ enabled }),
          ),
          step(
            'Where should it reply?',
            'Try Include Only to start with one channel. Members can keep other conversations separate.',
            summary,
            <>
              <AiChannelScopeSection
                expanded
                form={form}
                setForm={(updates) => {
                  setScopeChosen(true);
                  setForm(updates);
                }}
                textChannels={textChannels}
              />
              {!configured && !scopeChosen && form.enabled && (
                <button type="button" onClick={() => setScopeChosen(true)}>
                  Confirm {summary}
                </button>
              )}
            </>,
            !form.enabled
              ? undefined
              : !configured && !scopeChosen
                ? 'Confirm where the bot can reply.'
                : form.channel_mode === 'specific' && !form.allowed_channels.length
                  ? 'Pick at least one channel.'
                  : undefined,
          ),
          step(
            'What can it do?',
            'Choose tools for AI replies. Slash commands keep their own settings.',
            AI_TOOL_CATALOG.filter((t) => tools.includes(t.name) && form.tools[t.name])
              .map((t) => t.label)
              .join(', ') || 'No tools',
            <AiToolSwitches form={form} setForm={setForm} available={tools} />,
          ),

          ...(!locked
            ? [
                step(
                  'How should images be filtered?',
                  'Choose the safety setting for generated images.',
                  form.image_moderation === 'auto' ? 'Standard filtering' : 'Low filtering',
                  <ImageSafety form={form} setForm={setForm} />,
                ),
                step(
                  'Which timezone should AI use?',
                  'Members can override the server timezone in their profiles.',
                  form.timezone || 'UTC',
                  <AiTimezone form={form} setForm={setForm} />,
                ),
              ]
            : []),
          step(
            'Join conversations unprompted?',
            'Ambient chat lets Acosmibot occasionally speak without a mention.',
            locked ? 'Pro or Max' : form.ambient_enabled ? 'On' : 'Off',
            <BehaviorTab form={form} setForm={setForm} locked={locked} tier={tier} guildId={guildId!} />,
          ),
          ...(tab === 'personality' ? [] : [personality]),
          ...(!locked
            ? [
                step(
                  'Allow temporary takeovers?',
                  'Members can spend Acosmicoins to change the voice temporarily.',
                  form.personality_takeover_enabled
                    ? form.takeover_price_acosmicoins + ' coins · ' + form.takeover_duration_minutes + ' minutes'
                    : 'Off',
                  <TakeoverCard
                    form={form}
                    setForm={setForm}
                    chosenName={voice}
                    locked={locked}
                    guildId={guildId!}
                  />,
                  takeoverInvalid ? 'Check the takeover price and duration.' : undefined,
                ),
              ]
            : []),
          ...(tab === 'memory' ? [] : [memory]),
        ]}
      />
    </div>
  );
};
