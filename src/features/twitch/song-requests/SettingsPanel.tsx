/** Song request settings (§4.2 `song_requests`): limits, search, voteskip, fallback, announcement, public page. */
import React from 'react';
import {
  DurationInput, Field, NumberField, Panel, PublicLink, ReadOnlyNotice, Rows, SettingsSaveBar, Switch, TemplateField, type SectionSettings,
} from '../shared/ui';
import type { Role } from '../types';
import { SETTINGS_BOUNDS, type SongSettings } from './model';

interface Props {
  settings: SectionSettings<SongSettings>;
  role: Role;
  login: string;
}

const Limit: React.FC<{
  label: string; help?: string; unit?: string; value: number; min: number; max: number; disabled: boolean;
  onChange: (value: number) => void;
}> = ({ onChange, min, max, ...field }) => (
  <NumberField {...field} min={min} max={max} onChange={(next) => onChange(Math.min(max, Math.max(min, Math.round(next))))} />
);

export const SettingsPanel: React.FC<Props> = ({ settings, role, login }) => {
  const form = settings.form;
  if (!form) return null;
  const disabled = !settings.canWrite;
  const set = (patch: Partial<SongSettings>) => settings.setForm(patch);
  return (
    <div className="tw-stack">
      {disabled && <ReadOnlyNotice required={settings.writeRole} role={role} />}
      <Panel
        title="Song requests" description="Lets viewers request YouTube songs with !sr. The player on this page plays them."
        toggle={{ checked: form.enabled, disabled, onChange: (enabled) => set({ enabled }) }}
      >
        <Rows>
          <Limit label="Songs in the queue" help="At most this many songs wait at once." value={form.max_queue} unit="songs"
            {...SETTINGS_BOUNDS.max_queue} disabled={disabled} onChange={(max_queue) => set({ max_queue })} />
          <Limit label="Songs per viewer" help="Waiting at the same time. Moderators are not limited." value={form.max_per_user} unit="songs"
            {...SETTINGS_BOUNDS.max_per_user} disabled={disabled} onChange={(max_per_user) => set({ max_per_user })} />
          <DurationInput label="Longest song" seconds={form.max_duration_s} {...SETTINGS_BOUNDS.max_duration_s} units={['s', 'm']}
            disabled={disabled} onChange={(max_duration_s) => set({ max_duration_s })} />
          <Limit label="Fewest views" help="Songs with fewer views are refused. 0 allows any." value={form.min_views} unit="views"
            {...SETTINGS_BOUNDS.min_views} disabled={disabled} onChange={(min_views) => set({ min_views })} />
          <Limit label="Cost per request" unit="points" help="What a viewer pays in chat. Needs loyalty points turned on. 0 is free, and channel point rewards never charge."
            value={form.cost} {...SETTINGS_BOUNDS.cost} disabled={disabled} onChange={(cost) => set({ cost })} />
          <Field label="Your country" help="Two letters, such as US. Videos blocked there are refused.">
            {(control) => (
              <input {...control} className="form-control tw-sr-region" type="text" maxLength={2} value={form.region_code} disabled={disabled}
                onChange={(event) => set({ region_code: event.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} />
            )}
          </Field>
          <Switch
            label="Let viewers search by song name" checked={form.allow_search} disabled={disabled}
            description="Instead of only links. Each search uses 100 of the bot's daily YouTube quota units, so it is off by default."
            onChange={(allow_search) => set({ allow_search })}
          />
        </Rows>
      </Panel>
      <Panel title="Playback">
        <Rows>
          <Limit label="Votes to skip" help="Viewers who type !voteskip. A moderator can always use !skip." value={form.voteskip_threshold} unit="votes"
            {...SETTINGS_BOUNDS.voteskip_threshold} disabled={disabled} onChange={(voteskip_threshold) => set({ voteskip_threshold })} />
          <Limit label="Starting volume" unit="%" value={form.player_volume}
            {...SETTINGS_BOUNDS.player_volume} disabled={disabled} onChange={(player_volume) => set({ player_volume })} />
          <Switch label="Play the fallback playlist when the queue is empty" checked={form.fallback_enabled} disabled={disabled}
            onChange={(fallback_enabled) => set({ fallback_enabled })} />
          <Switch label="Shuffle the fallback playlist" checked={form.shuffle_fallback} disabled={disabled}
            description="Picks at random without repeating the last 10 songs. Off plays the playlist in order."
            onChange={(shuffle_fallback) => set({ shuffle_fallback })} />
          <Switch label="Announce each new song in chat" checked={form.announce_now_playing} disabled={disabled}
            onChange={(announce_now_playing) => set({ announce_now_playing })} />
          {form.announce_now_playing && (
            <TemplateField
              label="Now playing message" value={form.now_playing_template} maxLength={SETTINGS_BOUNDS.template} context="other"
              contextVars={['song', 'requester']} field="song_requests.now_playing_template"
              issues={settings.issuesFor('song_requests.now_playing_template')} disabled={disabled} rows={2}
              onChange={(now_playing_template) => set({ now_playing_template })}
            />
          )}
        </Rows>
      </Panel>
      <Panel
        title="Public queue page" description="Anyone can see the song titles and who requested them. Nothing else is shown."
        toggle={{ checked: form.public_queue_page, disabled, onChange: (public_queue_page) => set({ public_queue_page }) }}
      >
        {settings.value?.enabled && settings.value?.public_queue_page && (
          <PublicLink to={`/t/${encodeURIComponent(login)}/songs`}>Open the public page</PublicLink>
        )}
      </Panel>
      <SettingsSaveBar settings={settings} />
    </div>
  );
};
