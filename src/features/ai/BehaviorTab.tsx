import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AiConfig, AiToolName, AI_TOOL_CATALOG } from './useAiConfig';
import { FeatureToggle, NumberInput, TimezoneSelect } from '@/components/ui';
import { detectBrowserTimezone } from '@/components/ui/TimezoneSelect';
import { choice } from '@/features/setup/Guide';
import { groupTools } from './toolGroups';
import { upgradePath } from '@/lib/plans';

// Ambient chat bounds — must mirror acosmibot-core ai_personalities.
const AMBIENT_MIN_COOLDOWN_MIN = 2; // 120s
const AMBIENT_MAX_COOLDOWN_MIN = 1440; // 24h
const AMBIENT_CHANCE_MIN_PCT = 1;
const AMBIENT_CHANCE_MAX_PCT = 25;
const AMBIENT_IMAGE_DAILY_MAX = 5;

const clamp = (value: number, min: number, max: number) =>
  Number.isNaN(value) ? min : Math.min(Math.max(value, min), max);

export const AiToolSwitches: React.FC<{
  form: AiConfig;
  setForm: (changes: Partial<AiConfig>) => void;
  available: AiToolName[];
}> = ({ form, setForm, available }) => {
  const id = React.useId();
  const [category, setCategory] = React.useState<string>();
  const groups = groupTools(available);
  const active = groups.find((group) => group.title === category) ?? groups[0];
  if (!active) return null;

  return (
    <div className="ai-tools">
      <div className="ai-tools__categories" role="group" aria-label="Tool categories">
        {groups.map((group) => {
          const enabled = group.tools.filter((name) => form.tools[name]).length;
          return (
            <button
              type="button"
              className="ai-tools__category"
              key={group.title}
              aria-pressed={active === group}
              aria-controls={id}
              aria-label={`${group.title}, ${enabled} of ${group.tools.length} enabled`}
              onClick={() => setCategory(group.title)}
            >
              {group.title}
              <span>{enabled}/{group.tools.length}</span>
            </button>
          );
        })}
      </div>
      <div id={id} className="ai-tools__list" role="group" aria-label={active.title + ' tools'}>
        {active.tools.map((name) => {
          const tool = AI_TOOL_CATALOG.find((item) => item.name === name)!;
          return (
            <label key={name} className="ai-tool-row">
              <span>
                <strong id={id + name}>{tool.label}</strong>
                <small id={id + name + '-hint'}>{tool.description}</small>
              </span>
              <input
                className="form-check-input"
                type="checkbox"
                role="switch"
                aria-labelledby={id + name}
                aria-describedby={id + name + '-hint'}
                checked={form.tools[name]}
                onChange={(event) =>
                  setForm({
                    tools: { ...form.tools, [name]: event.target.checked },
                    ...(name === 'web_search' ? { web_search: event.target.checked } : {}),
                  })
                }
              />
            </label>
          );
        })}
      </div>
    </div>
  );
};

type ChannelScopeForm = Pick<AiConfig, 'enabled' | 'channel_mode' | 'allowed_channels' | 'excluded_channels'>;

export const AiChannelScopeSection: React.FC<{
  form: ChannelScopeForm;
  setForm: (changes: Partial<AiConfig>) => void;
  textChannels: { id: string; name: string }[];
}> = ({ form, setForm, textChannels }) => {
  const include = form.channel_mode === 'specific';
  const key = include ? 'allowed_channels' : 'excluded_channels';
  const selected = form[key] ?? [];
  const required = include && form.enabled;
  return (
    <>
      {choice(form.channel_mode, channel_mode => setForm({ channel_mode }), [
        ['all', 'All channels'], ['exclude', 'Except selected'], ['specific', 'Only selected'],
      ])}
      {form.channel_mode !== 'all' && (
        <fieldset className="guide-options" data-problem={required && !selected.length}>
          <legend className={required ? 'required-label' : undefined}>
            {include ? 'Allowed channels' : 'Excluded channels'}
          </legend>
          <div className="guide-choices channel-choices">
            {textChannels.map(({ id, name }) => {
              const active = selected.includes(id);
              return (
                <button key={id} type="button" aria-pressed={active}
                  onClick={() => setForm({ [key]: active ? selected.filter(v => v !== id) : [...selected, id] })}>
                  #{name}
                </button>
              );
            })}
            {!textChannels.length && <p>No channels available.</p>}
          </div>
        </fieldset>
      )}
    </>
  );
};

interface BehaviorTabProps {
  form: AiConfig;
  setForm: (updates: Partial<AiConfig>) => void;
  locked: boolean;
  tier: string;
  guildId: string;
}

export const BehaviorTab: React.FC<BehaviorTabProps> = ({ form, setForm, locked, tier, guildId }) => {
  if (locked) {
    return (
      <>
        <section className="ai-locked-note" aria-label="Ambient chat">
          <Lock size={16} aria-hidden="true" />
          <p>
            <strong>Ambient chat needs Pro or Max.</strong> With it, Acosmibot sometimes joins a conversation on
            its own, without being mentioned. <Link to={upgradePath(guildId) + '&task=ai'}>Unlock with Pro</Link>
          </p>
        </section>
      </>
    );
  }

  const ambientDailyMax = tier === 'max' ? 100 : 25;
  const ambientFrequencyPct = clamp(
    Math.round((form.ambient_frequency ?? 0.03) * 100),
    AMBIENT_CHANCE_MIN_PCT,
    AMBIENT_CHANCE_MAX_PCT,
  );
  const ambientFrequencySliderProgress =
    ((ambientFrequencyPct - AMBIENT_CHANCE_MIN_PCT) / (AMBIENT_CHANCE_MAX_PCT - AMBIENT_CHANCE_MIN_PCT)) * 100;
  const ambientImageChancePct = clamp(
    Math.round((form.ambient_image_chance ?? 0.15) * 100),
    AMBIENT_CHANCE_MIN_PCT,
    AMBIENT_CHANCE_MAX_PCT,
  );
  const ambientImageSliderProgress =
    ((ambientImageChancePct - AMBIENT_CHANCE_MIN_PCT) / (AMBIENT_CHANCE_MAX_PCT - AMBIENT_CHANCE_MIN_PCT)) * 100;

  return (
    <>
      <FeatureToggle
        label="Enable ambient chat"
        enabled={form.ambient_enabled}
        onChange={(v) => setForm({ ambient_enabled: v })}
        description="Allow the AI to chime in unprompted on eligible messages."
      />

      {form.ambient_enabled && (
        <div className="ambient-settings-grid mt-4">
          <div className="ambient-chance-control">
            <div className="ambient-control-heading">
              <label className="form-label mb-0" htmlFor="ambient-frequency">
                Chime-in chance
              </label>
              <span className="ambient-chance-value">{ambientFrequencyPct}%</span>
            </div>

            <input
              id="ambient-frequency"
              className="ambient-chance-slider"
              type="range"
              min={AMBIENT_CHANCE_MIN_PCT}
              max={AMBIENT_CHANCE_MAX_PCT}
              step={1}
              value={ambientFrequencyPct}
              style={
                {
                  '--ambient-slider-progress': `${ambientFrequencySliderProgress}%`,
                } as React.CSSProperties
              }
              aria-describedby="ambient-frequency-help"
              aria-valuetext={`${ambientFrequencyPct} percent of eligible messages`}
              onChange={(event) =>
                setForm({
                  ambient_frequency: Number(event.currentTarget.value) / 100,
                })
              }
            />

            <div className="ambient-chance-labels" aria-hidden="true">
              <span>
                <strong>Minimum</strong>
                <small>1%</small>
              </span>
              <span>
                <strong>Midpoint</strong>
                <small>13%</small>
              </span>
              <span>
                <strong>Maximum</strong>
                <small>25%</small>
              </span>
            </div>
            <p id="ambient-frequency-help" className="text-muted small mt-2 mb-0">
              Applies to eligible messages with at least 25 characters.
            </p>
          </div>

          <div className="ambient-number-control">
            <label className="form-label mb-1 d-block">Cooldown</label>
            <div className="d-flex align-items-center gap-2">
              <NumberInput
                className="form-control"
                min={AMBIENT_MIN_COOLDOWN_MIN}
                max={AMBIENT_MAX_COOLDOWN_MIN}
                step={1}
                value={Math.round((form.ambient_cooldown_seconds ?? 600) / 60)}
                onValueChange={(value) =>
                  setForm({
                    ambient_cooldown_seconds:
                      clamp(Math.trunc(value), AMBIENT_MIN_COOLDOWN_MIN, AMBIENT_MAX_COOLDOWN_MIN) * 60,
                  })
                }
                style={{ maxWidth: '110px' }}
              />
              <span className="text-muted">minutes</span>
            </div>
            <p className="text-muted small mt-1 mb-0">
              Quiet period per channel after it speaks. Minimum 2 minutes.
            </p>
          </div>

          <div className="ambient-number-control">
            <label className="form-label mb-1 d-block">Daily limit</label>
            <NumberInput
              className="form-control"
              min={1}
              max={ambientDailyMax}
              step={1}
              value={Math.min(form.ambient_daily_limit ?? 25, ambientDailyMax)}
              onValueChange={(value) =>
                setForm({
                  ambient_daily_limit: clamp(Math.trunc(value), 1, ambientDailyMax),
                })
              }
              style={{ maxWidth: '110px' }}
            />
            <p className="text-muted small mt-1 mb-0">
              Up to {ambientDailyMax} ambient replies per day on {tier === 'max' ? 'Max' : 'Pro'}.
            </p>
          </div>
        </div>
      )}

      {form.ambient_enabled && (
        <div className="mt-4">
          <FeatureToggle
            label="Unprompted images"
            enabled={form.ambient_images_enabled}
            onChange={(v) => setForm({ ambient_images_enabled: v })}
            description="Images may use member avatars and count toward your monthly image limit."
          />

          {form.ambient_images_enabled && (
            <div className="ambient-settings-grid mt-4">
              <div className="ambient-chance-control">
                <div className="ambient-control-heading">
                  <label className="form-label mb-0" htmlFor="ambient-image-chance">
                    Image chance
                  </label>
                  <span className="ambient-chance-value">{ambientImageChancePct}%</span>
                </div>

                <input
                  id="ambient-image-chance"
                  className="ambient-chance-slider"
                  type="range"
                  min={AMBIENT_CHANCE_MIN_PCT}
                  max={AMBIENT_CHANCE_MAX_PCT}
                  step={1}
                  value={ambientImageChancePct}
                  style={
                    {
                      '--ambient-slider-progress': `${ambientImageSliderProgress}%`,
                    } as React.CSSProperties
                  }
                  aria-describedby="ambient-image-chance-help"
                  aria-valuetext={`${ambientImageChancePct} percent of ambient replies`}
                  onChange={(event) =>
                    setForm({
                      ambient_image_chance: Number(event.currentTarget.value) / 100,
                    })
                  }
                />

                <div className="ambient-chance-labels" aria-hidden="true">
                  <span>
                    <strong>Minimum</strong>
                    <small>1%</small>
                  </span>
                  <span>
                    <strong>Midpoint</strong>
                    <small>13%</small>
                  </span>
                  <span>
                    <strong>Maximum</strong>
                    <small>25%</small>
                  </span>
                </div>
                <p id="ambient-image-chance-help" className="text-muted small mt-2 mb-0">
                  Share of ambient replies that may generate an image. The AI may still skip it when the moment
                  doesn't call for one.
                </p>
              </div>

              <div className="ambient-number-control">
                <label className="form-label mb-1 d-block">Image cooldown</label>
                <div className="d-flex align-items-center gap-2">
                  <NumberInput
                    className="form-control"
                    min={AMBIENT_MIN_COOLDOWN_MIN}
                    max={AMBIENT_MAX_COOLDOWN_MIN}
                    step={1}
                    value={Math.round((form.ambient_image_cooldown_seconds ?? 600) / 60)}
                    onValueChange={(value) =>
                      setForm({
                        ambient_image_cooldown_seconds:
                          clamp(Math.trunc(value), AMBIENT_MIN_COOLDOWN_MIN, AMBIENT_MAX_COOLDOWN_MIN) * 60,
                      })
                    }
                    style={{ maxWidth: '110px' }}
                  />
                  <span className="text-muted">minutes</span>
                </div>
                <p className="text-muted small mt-1 mb-0">
                  Wait at least 2 minutes between images in each channel.
                </p>
              </div>

              <div className="ambient-number-control">
                <label className="form-label mb-1 d-block">Image daily limit</label>
                <NumberInput
                  className="form-control"
                  min={1}
                  max={AMBIENT_IMAGE_DAILY_MAX}
                  step={1}
                  value={Math.min(
                    form.ambient_image_daily_limit ?? AMBIENT_IMAGE_DAILY_MAX,
                    AMBIENT_IMAGE_DAILY_MAX,
                  )}
                  onValueChange={(value) =>
                    setForm({
                      ambient_image_daily_limit: clamp(Math.trunc(value), 1, AMBIENT_IMAGE_DAILY_MAX),
                    })
                  }
                  style={{ maxWidth: '110px' }}
                />
                <p className="text-muted small mt-1 mb-0">
                  Up to {AMBIENT_IMAGE_DAILY_MAX} unprompted images per day.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};

export const ImageSafety: React.FC<Pick<BehaviorTabProps, 'form' | 'setForm'>> = ({ form, setForm }) => (
  <fieldset className="ai-tool-matrix ai-safety-options mb-4">
    <legend className="form-label mb-2">Generated-image safety</legend>
    <label className="ai-tool-row">
      <span>
        <strong>Standard filtering</strong>
        <small>OpenAI's default image safety setting. Recommended for most servers.</small>
      </span>
      <input
        type="radio"
        name="image_moderation"
        value="auto"
        checked={form.image_moderation === 'auto'}
        onChange={() => setForm({ image_moderation: 'auto' })}
      />
    </label>
    <label className="ai-tool-row">
      <span>
        <strong>Reduced filtering in age-restricted channels</strong>
        <small>
          Requests use OpenAI's less restrictive mode only in Discord channels marked age-restricted. Standard
          filtering still applies everywhere else and to unprompted images. OpenAI may still reject explicit content.
        </small>
      </span>
      <input
        type="radio"
        name="image_moderation"
        value="low"
        checked={form.image_moderation === 'low'}
        onChange={() => setForm({ image_moderation: 'low' })}
      />
    </label>
  </fieldset>
);
export const AiTimezone: React.FC<Pick<BehaviorTabProps, 'form' | 'setForm'>> = ({ form, setForm }) => (
  <div className="guide-timezone">
    <label className="form-label mb-2 d-block" htmlFor="ai-timezone">Server timezone</label>
    <TimezoneSelect id="ai-timezone" value={form.timezone || 'UTC'} onChange={(tz) => setForm({ timezone: tz })} />
    <div className="mt-2">
      <button type="button" className="btn btn-sm" onClick={() => setForm({ timezone: detectBrowserTimezone() })}>
        Use my current timezone ({detectBrowserTimezone().replace(/_/g, ' ')})
      </button>
    </div>
  </div>
);
