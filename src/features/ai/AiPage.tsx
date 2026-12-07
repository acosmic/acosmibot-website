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

  return (
    <div className="feature-page ai-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>AI Customization</h1>
        <p>Choose your server’s AI personality and how it joins the conversation.</p>
      </div>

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
