import React from 'react';
import { FeatureToggle } from '@/components/ui';
import type { AiConfig } from './useAiConfig';
import type { MemoryChannel } from './memoryChannels';
import { AiMemorySection } from './AiMemorySection';
import { AiServerMemorySection } from './AiServerMemorySection';
import { AiMemoryChannelsSection } from './AiMemoryChannelsSection';
import { LockedFeature } from './LockedFeature';

interface MemoryTabProps {
  form: AiConfig;
  setForm: (updates: Partial<AiConfig>) => void;
  textChannels: MemoryChannel[];
  locked: boolean;
  guildId: string;
}

export const MemoryTab: React.FC<MemoryTabProps> = ({ form, setForm, textChannels, locked, guildId }) => {
  if (locked) {
    return (
      <LockedFeature guildId={guildId} title="Memory">
        <p>
          With memory on, Acosmibot remembers facts members share about themselves, such as a favorite game,
          a timezone or a running joke, and uses them in later replies anywhere in the server. Members can review
          or clear their own memories with <code>/ai memory</code>, and admins can review or clear any of them here.
        </p>
      </LockedFeature>
    );
  }

  return (
    <>
      <FeatureToggle
        label="Memory"
        enabled={form.memory_enabled}
        onChange={(v) => setForm({ memory_enabled: v })}
        description="Let the AI remember facts members share about themselves (favorite game, timezone, running jokes) and use them in future replies anywhere in this server. Members can review or clear their own memory with /ai memory."
      />

      {form.memory_enabled && (
        <AiMemoryChannelsSection
          channels={textChannels}
          excluded={form.memory_excluded_channels}
          onChange={(memory_excluded_channels) => setForm({ memory_excluded_channels })}
        />
      )}

      <AiMemorySection guildId={guildId} enabled={form.memory_enabled} />
      <AiServerMemorySection guildId={guildId} enabled={form.memory_enabled} />
    </>
  );
};
