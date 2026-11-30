import React from 'react';
import { Trophy } from 'lucide-react';
import { ChannelSelect, FeatureToggle } from '@/components/ui';
import { EventHorizonSettings } from '@/types/features';

// Mirrors EventHorizonDao.DAILY_PRIZES / DAILY_PRIZE_FULL_PILOTS in acosmibot-core.
const DAILY_PRIZES = [250_000, 150_000, 100_000, 60_000, 40_000];
const FULL_PILOTS = 5;

// Results are on by default. Without a chosen channel they post where most of that
// day's Daily pilots launched the game, so no setting here can be invalid.
export function validateEventHorizon(_value: EventHorizonSettings): string[] {
  return [];
}

interface EventHorizonSectionProps {
  guildId: string;
  value: EventHorizonSettings;
  onChange: (updates: Partial<EventHorizonSettings>) => void;
}

const placeStyle: React.CSSProperties = {
  minWidth: 0,
  padding: '12px 14px',
  borderRadius: 12,
  background: 'var(--bg-tertiary)',
};

export const EventHorizonSection: React.FC<EventHorizonSectionProps> = ({ guildId, value, onChange }) => {
  return (
    <>
      <div className="dashboard-workflow-section">
        <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>Daily Challenge prizes</h3>
        <p className="text-muted small mb-3" style={{ maxWidth: '70ch' }}>
          Every day everyone in this server gets one attempt at the same Daily Challenge course, and each scored flight posts
          a card in the channel it was launched from. At 00:00 UTC the top {DAILY_PRIZES.length} are paid Acosmicoins to their bank. With fewer than {FULL_PILOTS} pilots, every prize is cut in proportion
          (3 pilots get 3/{FULL_PILOTS} of each prize). Prizes are always on; this setting only controls the results post.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
          {DAILY_PRIZES.map((amount, index) => (
            <div key={amount} style={placeStyle}>
              <Trophy size={18} color="var(--primary-color)" aria-hidden="true" />
              <div className="mt-1 text-muted small">#{index + 1}</div>
              <strong style={{ fontSize: 18 }}>{amount.toLocaleString()}</strong>
            </div>
          ))}
        </div>
      </div>

      <FeatureToggle
        label="Post Daily Challenge results"
        enabled={value.daily_results_enabled}
        onChange={(daily_results_enabled) => onChange({ daily_results_enabled })}
        description="When the day's prizes are paid, post a top 10 results card with each pilot's score and the prizes paid. Pilots are named without being pinged."
      />

      <div className="dashboard-workflow-section">
        <ChannelSelect
          guildId={guildId}
          value={value.daily_results_channel_id}
          onChange={(daily_results_channel_id) => onChange({ daily_results_channel_id })}
          label="Results channel"
          placeholder="Where most of the day's pilots launched (default)"
        />
        <p className="text-muted small mt-2 mb-0" style={{ maxWidth: '70ch' }}>
          Leave this empty to post in the channel most of that day&apos;s Daily pilots launched Event Horizon from.
        </p>
      </div>
    </>
  );
};
