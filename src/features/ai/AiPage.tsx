import { Guide, step, toggle, choice } from '@/features/setup/Guide';
import { AiChannelScopeSection, AiToolSwitches } from './BehaviorTab';
import { AI_TOOL_CATALOG, BASIC_AI_TOOLS } from './useAiConfig';
import { AiMemoryChannelsSection } from './AiMemoryChannelsSection';
import { activeTimedPersonality, choosePersonality } from './personalitySelection';
import React, { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useAiConfig, AiConfig, advancedAiPayload, basicAiPayload } from './useAiConfig';
import { AI_TABS, AiTab, DEFAULT_AI_TAB, dirtyAiTabs, resolveAiTab } from './aiTabs';
import { AiStatusStrip } from './AiStatusStrip';
import { PersonalityTab } from './PersonalityTab';
import { takeoverErrors } from './takeover';
import { MemoryTab } from './MemoryTab';
import { BehaviorTab } from './BehaviorTab';
import { SaveBar, LoadingSpinner, Tabs, TabPanel, LoadFailed } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { useGuildChannels } from '@/hooks/useGuildChannels';
import './personality.css';

const TAB_ID_PREFIX = 'ai-settings';

export const AiPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const [params, setParams] = useSearchParams();
  const tab = resolveAiTab(params.get('tab'));
  const { data, hasAccess, tier, isLoading, save, isSaving, saveError, endEffect } = useAiConfig(guildId!);
  // One form for the whole page, so switching tabs never loses edits.
  const { form, setForm, isDirty, resetForm } = useDirtyState<AiConfig>(data);
  const { data: channels } = useGuildChannels(guildId!);

  const textChannels = useMemo(
    () => (channels ?? []).filter(c => c.type === 0 || c.type === 5),
    [channels],
  );
  const dirtyTabs = useMemo(() => dirtyAiTabs(data, form), [data, form]);

  const selectTab = (next: AiTab) =>
    setParams(next === DEFAULT_AI_TAB ? {} : { tab: next }, { replace: true });

  if (isLoading) return <LoadingSpinner />;

  if (!form || !data) return <LoadFailed title="AI settings didn't load" />;

  if (form.personalities.length === 0) return <div>No AI personalities found.</div>;

  const locked = !hasAccess;
  // Free and Plus send only the keys every plan may change; Pro and Max send the whole editable config.
  const saveAiConfig = () => save(locked ? basicAiPayload(form) : advancedAiPayload(form));
  // Free and Plus never send takeover keys, so only Pro and Max validate them.
  const takeoverProblems = locked ? {} : takeoverErrors(form);
  const takeoverInvalid = Object.keys(takeoverProblems).length > 0;

  const tools = locked ? BASIC_AI_TOOLS : AI_TOOL_CATALOG.map(t => t.name);
  const channelList = (ids: string[]) => ids.map(id => '#' + (textChannels.find(c => c.id === id)?.name ?? 'unavailable')).join(', ') || 'None';
  const summary = form.channel_mode === 'all' ? 'All channels' : form.channel_mode === 'exclude'
    ? 'All except ' + channelList(form.excluded_channels) : 'Only ' + channelList(form.allowed_channels);
  const guideProps = { onApply: saveAiConfig, busy: isSaving, unchanged: !isDirty, finish: 'Save AI settings',
    issue: takeoverInvalid ? 'Review the takeover settings under Personality before saving.' : undefined,
    note: 'This saves your pending changes across all AI tabs.' };

  return (
    <div className="feature-page ai-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>AI Customization</h1>
        <p>Choose your server’s AI personality and how it joins the conversation.</p>
      </div>

      {tab === 'behavior' && <Guide {...guideProps} name="AI chat" state={form.enabled ? 'On' : 'Off'} steps={[
        toggle('Should Acosmibot reply?', 'Let members mention Acosmibot to ask a question. Replies use your server’s AI allowance.', form.enabled, enabled => setForm({enabled})),
        step('Where should it reply?', 'Try Include Only to start with one channel. Members can keep other conversations separate.', summary,
          <AiChannelScopeSection expanded form={form} setForm={setForm} textChannels={textChannels}/>,
          form.enabled && form.channel_mode === 'specific' && !form.allowed_channels.length ? 'Pick at least one channel.' : undefined),
        step('What can it do?', 'Choose tools for AI replies. Slash commands keep their own settings.',
          AI_TOOL_CATALOG.filter(t => tools.includes(t.name) && form.tools[t.name]).map(t=>t.label).join(', ') || 'No tools',
          <AiToolSwitches form={form} setForm={setForm} available={tools}/>),
        ...(!locked ? [toggle('Join conversations unprompted?', 'Ambient chat lets the bot occasionally speak without a mention. Adjust frequency in Behavior.', form.ambient_enabled, ambient_enabled => setForm({ambient_enabled}))] : []),
      ]}/>}
      {tab === 'memory' && !locked && <Guide {...guideProps} name="Memory" steps={[
        toggle('Remember what members share?', 'Facts can inform future answers across this server. Members can inspect or clear their memories with /ai memory.', form.memory_enabled, memory_enabled => setForm({memory_enabled})),
        ...(form.memory_enabled ? [step('Where should learning stop?', 'Exclude sensitive channels from new learning. Existing memories stay until cleared.', channelList(form.memory_excluded_channels),
          <AiMemoryChannelsSection channels={textChannels} excluded={form.memory_excluded_channels} onChange={memory_excluded_channels=>setForm({memory_excluded_channels})}/>)] : []),
      ]}/>}
      {tab === 'personality' && !locked && <Guide {...guideProps} name="Personality" steps={[
        step('Which voice fits your server?', activeTimedPersonality(data) ? 'Your choice starts after the current takeover ends.' : 'Choose the default voice. Try sample replies in the editor before saving.',
          form.personalities.find(p=>p.id===form.active_personality_id)?.name,
          choice(form.active_personality_id, id=>setForm(choosePersonality(form,id)), form.personalities.map(p=>[p.id,p.name]))),
        toggle('Allow temporary takeovers?', `Members can spend ${form.takeover_price_acosmicoins} Acosmicoins to change the voice for ${form.takeover_duration_minutes} minutes. Review exclusions in the editor.`,
          form.personality_takeover_enabled, personality_takeover_enabled=>setForm({personality_takeover_enabled})),
      ]}/>}
      <AiStatusStrip
        form={form}
        setForm={setForm}
        saved={data}
        hasAccess={hasAccess}
        guildId={guildId!}
        onEndEffect={endEffect}
      />

      <Tabs
        idPrefix={TAB_ID_PREFIX}
        label="AI settings"
        value={tab}
        onChange={selectTab}
        tabs={AI_TABS.map(item => ({ ...item, dirty: dirtyTabs[item.id] }))}
      />

      <TabPanel idPrefix={TAB_ID_PREFIX} id={tab}>
        {tab === 'personality' && (
          <PersonalityTab form={form} setForm={setForm} saved={data} locked={locked} guildId={guildId!} />
        )}
        {tab === 'memory' && (
          <MemoryTab form={form} setForm={setForm} textChannels={textChannels} locked={locked} guildId={guildId!} />
        )}
        {tab === 'behavior' && (
          <BehaviorTab form={form} setForm={setForm} textChannels={textChannels} locked={locked} tier={tier} guildId={guildId!} />
        )}
      </TabPanel>

      <SaveBar
        isDirty={isDirty}
        onSave={saveAiConfig}
        onDiscard={resetForm}
        isSaving={isSaving}
        saveError={saveError}
        saveDisabled={takeoverInvalid}
        validationMessage="Fix the member takeover price or length on the Personality tab."
      />
    </div>
  );
};
