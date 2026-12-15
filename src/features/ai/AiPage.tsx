import { SavedSettings } from '@/features/setup/SavedSettings';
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
  const enabledTools = tools.filter((name) => form.tools[name]);
  const channelList = (ids: string[]) =>
    ids.map((id) => '#' + (textChannels.find((c) => c.id === id)?.name ?? 'unavailable')).join(', ') || 'None';
  const scope = (config: AiConfig) =>
    config.channel_mode === 'all'
      ? 'All channels'
      : config.channel_mode === 'exclude'
        ? 'All except ' + channelList(config.excluded_channels)
        : 'Only ' + channelList(config.allowed_channels);

  const summary = scope(form);
  const voice = form.personalities.find((p) => p.id === form.active_personality_id)?.name ?? 'Default';
  const personality = step(
    'Which voice fits your server?',
    'Preview a voice, then choose which one Acosmibot uses.',
    locked ? 'Pro or Max' : voice,
    <PersonalityTab form={form} setForm={setForm} saved={data} locked={locked} guildId={guildId!} />,
  );
  const memory = step(
    'Remember what members share?',
    'Exclude private channels. Memory changes need confirmation.',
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
        state={configured ? data.enabled ? 'On' : 'Off' : 'Needs setup'}
        summary={configured ? scope(data) : 'Confirm where Acosmibot can reply.'}
        overview={configured && <SavedSettings items={[
          ['Tools', tools.filter(name => data.tools[name]).length + ' of ' + tools.length + ' enabled'],
          ['Image filtering', data.image_moderation === 'auto' ? 'Standard' : 'Low'],
          ['Time zone', data.timezone || 'UTC'],
          ['Unprompted replies', locked ? 'Pro or Max' : data.ambient_enabled],
          ['Server voice', locked ? 'Acosmibot' : data.personalities.find(p => p.id === data.active_personality_id)?.name ?? 'Acosmibot'],
          ['Server memory', locked ? 'Pro or Max' : data.memory_enabled],
          ['Member voice changes', !locked && data.personality_takeover_enabled
            ? data.takeover_price_acosmicoins + ' coins · ' + data.takeover_duration_minutes + ' min' : false],
        ]} />}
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
            'Replies to mentions use your server’s AI allowance.',
            form.enabled,
            (enabled) => setForm({ enabled }),
          ),
          step(
            'Where should it reply?',
            'Acosmibot can only reply in channels it can access.',
            summary,
            <>
              <AiChannelScopeSection
                form={form}
                setForm={(updates) => {
                  setScopeChosen(true);
                  setForm(updates);
                }}
                textChannels={textChannels}
              />
              {!configured && !scopeChosen && form.enabled && (
                <button type="button" data-problem onClick={() => setScopeChosen(true)}><span className="required-star">*</span>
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
            'Which tools can AI use?',
            'Choose tools for AI replies. Slash commands keep their own settings.',
            `${enabledTools.length} of ${tools.length} tools enabled`,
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
                  'Allow members to change the bot’s personality?',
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
