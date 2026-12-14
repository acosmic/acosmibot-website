import React, { useId } from 'react';
import { useGuildChannels } from '@/hooks/useGuildChannels';

interface ChannelSelectProps {
  guildId: string;
  value: string | null;
  onChange: (value: string | null) => void;
  label?: string;
  placeholder?: string;
  channelTypes?: number[];
  required?: boolean;
  invalid?: boolean;
}

export const ChannelSelect: React.FC<ChannelSelectProps> = ({
  guildId,
  value,
  onChange,
  label,
  placeholder = 'Select a channel...',
  required,
  invalid,
  channelTypes = [0, 5],
}) => {
  const selectId = useId();
  const { data: channels, isLoading } = useGuildChannels(guildId);
  const visibleChannels = channels?.filter((channel) => channelTypes.includes(channel.type));

  return (
    <div className="form-group mb-3">
      {label && <label className="form-label mb-2 d-block" htmlFor={selectId}>{label}</label>}
      <select
        id={selectId}
        required={required}
        data-problem={invalid}
        className="form-control"
        aria-label={label ? undefined : placeholder}
        value={value || ''}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={isLoading}
      >
        <option value="">{isLoading ? 'Loading channels...' : placeholder}</option>
        {visibleChannels?.map((channel) => (
          <option key={channel.id} value={channel.id}>
            #{channel.name}
          </option>
        ))}
      </select>
    </div>
  );
};
