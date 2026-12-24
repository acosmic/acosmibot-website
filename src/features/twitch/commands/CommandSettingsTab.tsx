/** Settings tab: the `commands` settings section (§4.2 `CommandsSettings`). */
import React from 'react';
import { LoadFailed, LoadingSpinner } from '@/components/ui';
import type { SectionProps } from '../types';
import { LevelSelect, Panel, PublicLink, ReadOnlyNotice, Rows, SettingsSaveBar, Switch, useLevelLabel, useSectionSettings } from '../shared/ui';
import type { CommandsSettings } from './model';

export const CommandSettingsTab: React.FC<SectionProps> = ({ channelId, channel, role }) => {
  const settings = useSectionSettings<CommandsSettings>(channelId, 'commands');
  const levelLabel = useLevelLabel();
  const form = settings.form;
  const disabled = !settings.canWrite;

  if (settings.query.isLoadingError) {
    return (
      <LoadFailed
        title="Command settings didn't load"
        message={`${settings.query.error instanceof Error ? settings.query.error.message : 'Something went wrong.'} Nothing was changed.`}
        onRetry={() => settings.query.refetch()}
      />
    );
  }
  if (!form) return <LoadingSpinner />;

  return (
    <div className="tw-stack">
      {!settings.canWrite && <ReadOnlyNotice required={settings.writeRole} role={role} />}
      <Panel
        title="Custom commands"
        description="Turning this off keeps your commands saved but stops them answering. Built-in commands keep working."
        toggle={{ checked: form.enabled, disabled, onChange: (enabled) => settings.setForm({ enabled }) }}
      >
        <Rows>
          <Switch checked={form.chat_editing_enabled} disabled={disabled} label="Edit commands from chat"
            description="Lets people who can use !command (moderators by default) add, edit and delete commands in chat."
            onChange={(chat_editing_enabled) => settings.setForm({ chat_editing_enabled })} />
          <LevelSelect value={form.cooldown_bypass_level} disabled={disabled} label="Skip cooldowns from"
            help={`${levelLabel(form.cooldown_bypass_level)} and above never wait for a cooldown.`}
            onChange={(cooldown_bypass_level) => settings.setForm({ cooldown_bypass_level })} />
        </Rows>
      </Panel>
      <Panel title="When a command can't run" description="By default Acosmibot stays quiet. Turn these on to have it say why.">
        <Rows>
          <Switch checked={form.reply_on_cooldown} disabled={disabled} label="The command is on cooldown"
            onChange={(reply_on_cooldown) => settings.setForm({ reply_on_cooldown })} />
          <Switch checked={form.reply_on_level_denied} disabled={disabled} label="The viewer may not use it"
            onChange={(reply_on_level_denied) => settings.setForm({ reply_on_level_denied })} />
          <Switch checked={form.reply_on_insufficient_points} disabled={disabled} label="The viewer cannot afford it"
            onChange={(reply_on_insufficient_points) => settings.setForm({ reply_on_insufficient_points })} />
        </Rows>
      </Panel>
      <Panel
        title="Public command list"
        description="!commands links to a page listing your commands. When off, !commands names up to 15 commands in chat instead. Hidden commands are never listed, and custom API addresses are not shown."
        toggle={{ checked: form.public_list_enabled, disabled, onChange: (public_list_enabled) => settings.setForm({ public_list_enabled }) }}
      >
        {settings.value?.public_list_enabled && settings.value?.enabled && (
          <PublicLink to={`/t/${channel.login}/commands`}>View the public list</PublicLink>
        )}
      </Panel>
      <SettingsSaveBar settings={settings} />
    </div>
  );
};
