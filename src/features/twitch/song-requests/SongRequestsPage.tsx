/**
 * Song requests (§11.4, §12.7): the player, the queue, history, the blocklist, the fallback playlist
 * and the settings. The bot owns the queue; this page plays it and reports what the player does.
 * The player sits above the tabs and stays mounted, so opening another tab never stops the music.
 */
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SectionProps } from '../types';
import {
  SectionPage, TabPanel, Tabs, tk, twitchRetry, useFeedEvents, useSectionSettings,
} from '../shared/ui';
import { songsApi } from './api';
import { BlocklistPanel } from './BlocklistPanel';
import { FallbackPanel } from './FallbackPanel';
import { HistoryPanel } from './HistoryPanel';
import type { SongSettings } from './model';
import { PlayerPanel } from './PlayerPanel';
import { QueuePanel } from './QueuePanel';
import { SettingsPanel } from './SettingsPanel';
import './song-requests.css';

type TabId = 'queue' | 'history' | 'blocklist' | 'fallback' | 'settings';
const QUEUE_REFRESH_MS = 10_000;

export const SongRequestsPage: React.FC<SectionProps> = ({ channelId, channel, role }) => {
  const queryClient = useQueryClient();
  const settings = useSectionSettings<SongSettings>(channelId, 'song_requests');
  const [tab, setTab] = useState<TabId>('queue');
  const queueKey = tk(channelId, 'songs', 'queue');
  const queue = useQuery({
    queryKey: queueKey,
    queryFn: () => songsApi.queue(channelId),
    retry: twitchRetry,
    refetchInterval: QUEUE_REFRESH_MS,
    placeholderData: (previous) => previous,
  });
  useFeedEvents(['song.queue', 'song.now_playing'], () => { void queryClient.invalidateQueries({ queryKey: queueKey }); });

  const form = settings.form;
  return (
    <SectionPage
      title="Song requests"
      description="Viewers request YouTube songs with !sr. This page plays the queue, so keep it open (in one tab) while you stream."
      query={queue}
    >
      {queue.data && (
        <PlayerPanel channelId={channelId} queue={queue.data} volume={form?.player_volume ?? 50} fallbackOn={Boolean(form?.fallback_enabled)} />
      )}
      <Tabs
        label="Song request sections" idPrefix="tw-songs"
        tabs={[
          { id: 'queue', label: 'Queue', count: queue.data?.length },
          { id: 'history', label: 'History' },
          { id: 'blocklist', label: 'Blocklist' },
          { id: 'fallback', label: 'Fallback playlist' },
          { id: 'settings', label: 'Settings' },
        ]}
        active={tab} onChange={(id) => setTab(id as TabId)}
      />
      <TabPanel idPrefix="tw-songs" id="queue" active={tab}>
        {queue.data && <QueuePanel channelId={channelId} queue={queue.data} enabled={form?.enabled ?? true} />}
      </TabPanel>
      <TabPanel idPrefix="tw-songs" id="history" active={tab}>
        <HistoryPanel channelId={channelId} />
      </TabPanel>
      <TabPanel idPrefix="tw-songs" id="blocklist" active={tab}>
        <BlocklistPanel channelId={channelId} />
      </TabPanel>
      <TabPanel idPrefix="tw-songs" id="fallback" active={tab}>
        <FallbackPanel channelId={channelId} role={role} fallbackOn={Boolean(form?.fallback_enabled)} />
      </TabPanel>
      <TabPanel idPrefix="tw-songs" id="settings" active={tab}>
        <SettingsPanel settings={settings} role={role} login={channel.login} />
      </TabPanel>
    </SectionPage>
  );
};
