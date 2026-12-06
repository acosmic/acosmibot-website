import React, { useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { ArrowRight, Bot, WalletCards } from 'lucide-react';
import { useAiConfig, AiConfig, AI_TOOL_CATALOG, BASIC_AI_TOOLS, advancedAiPayload } from './useAiConfig';
import { AI_TABS, AiTab, DEFAULT_AI_TAB, dirtyAiTabs, resolveAiTab } from './aiTabs';
import { AiStatusStrip } from './AiStatusStrip';
import { PersonalityTab } from './PersonalityTab';
import { MemberShopTab } from './MemberShopTab';
import { MemoryTab } from './MemoryTab';
import { AiChannelScopeSection, BehaviorTab } from './BehaviorTab';
import { CollapsibleSection, FeatureToggle, SaveBar, LoadingSpinner, Tabs, TabPanel } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { useGuildChannels } from '@/hooks/useGuildChannels';
import './personality.css';

const TAB_ID_PREFIX = 'ai-settings';

const AIPaidOveragePanel: React.FC<{ guildId: string }> = ({ guildId }) => (
  <section className="ai-paid-overage-panel" aria-labelledby="ai-paid-overage-heading">
    <div className="ai-paid-overage-panel__signal" aria-hidden="true"><WalletCards /></div>
    <div>
      <span className="ai-paid-overage-panel__kicker">Included allowance first</span>
      <h2 id="ai-paid-overage-heading">AI Credits keep AI going.</h2>
      <p>When this server’s included allowance runs out, the server’s credits are used, then a member’s own credits if they switched them on for this server. Nothing is spent until someone buys credits, and credits never unlock Pro/Max configuration or background replies.</p>
      <div className="ai-paid-overage-panel__actions">
        <Link to={`/server/${guildId}/billing`} className="btn primary">Open server credits <ArrowRight aria-hidden="true" /></Link>
        <Link to="/credits" className="ai-paid-overage-panel__link">Personal wallet <ArrowRight aria-hidden="true" /></Link>
      </div>
    </div>
  </section>
);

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

  if (!form || !data) return <div>No data found.</div>;

  if (form.personalities.length === 0) return <div>No AI personalities found.</div>;

  if (!hasAccess) {
    return (
      <div className="feature-page">
        <div className="page-header text-start mt-0 mb-4">
          <h1>AI Customization</h1>
          <p>Control AI chat, where it replies, and the AI tools included with your plan.</p>
        </div>

        <FeatureToggle
          label="AI Chat"
          enabled={form.enabled}
          onChange={(enabled) => setForm({ enabled })}
          description="Allow members to mention Acosmibot for AI chat. This is enabled by default and uses your plan's daily and monthly reply limits."
        />

        <CollapsibleSection title="AI Tools" defaultOpen={true}>
          <p className="text-muted small mt-0 mb-3">
            Your plan includes a monthly allowance for each of these tools. Turn any of them off to keep
            the AI from using it; slash commands are not affected.
          </p>
          <div className="ai-tool-matrix">
            {AI_TOOL_CATALOG.filter(tool => BASIC_AI_TOOLS.includes(tool.name)).map(tool => (
              <label key={tool.name} className="ai-tool-row">
                <span><strong>{tool.label}</strong><small>{tool.description}</small></span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={form.tools[tool.name]}
                  onChange={(event) => setForm({
                    tools: { ...form.tools, [tool.name]: event.target.checked },
                    ...(tool.name === 'web_search' ? { web_search: event.target.checked } : {}),
                  })}
                />
              </label>
            ))}
          </div>
        </CollapsibleSection>

        <AiChannelScopeSection form={form} setForm={setForm} textChannels={textChannels} />

        <AIPaidOveragePanel guildId={guildId!} />

        <section className="ai-upgrade-panel" aria-labelledby="advanced-ai-heading">
          <div className="ai-upgrade-panel__signal" aria-hidden="true">
            <Bot size={30} strokeWidth={1.8} />
          </div>
          <div className="ai-upgrade-panel__content">
            <div className="ai-upgrade-panel__heading">
              <div>
                <span className="ai-upgrade-panel__kicker">Pro / Max controls</span>
                <h2 id="advanced-ai-heading">Unlock advanced AI customization</h2>
              </div>
              <span className="ai-upgrade-panel__tier">
                {tier.replace(/_/g, ' ')} plan
              </span>
            </div>
            <p>
              Upgrade to shape how your server's AI behaves, give it richer
              ways to join the conversation, and raise every AI allowance.
            </p>
            <ul className="ai-upgrade-panel__features" aria-label="Advanced AI features">
              <li>Custom personalities</li>
              <li>Memory</li>
              <li>Ambient chat</li>
              <li>Larger AI allowances</li>
            </ul>
            <Link to={`/pricing?guild=${guildId}`} className="btn primary">
              View Pro and Max plans
            </Link>
          </div>
        </section>

        <SaveBar
          isDirty={isDirty}
          onSave={() => save({
            enabled: form.enabled,
            tools: form.tools,
            web_search: form.tools.web_search,
            channel_mode: form.channel_mode,
            allowed_channels: form.allowed_channels,
            excluded_channels: form.excluded_channels,
          })}
          onDiscard={resetForm}
          isSaving={isSaving}
          saveError={saveError}
        />
      </div>
    );
  }

  const locked = false;
  const saveAiConfig = () => save(advancedAiPayload(form));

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
        {tab === 'shop' && (
          <MemberShopTab form={form} setForm={setForm} saved={data} locked={locked} guildId={guildId!} />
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
      />
    </div>
  );
};
