import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { AiConfig } from './useAiConfig';
import { effectName, remainingEffectTime } from './personalityPresentation';
import { normalizePersonalityIntensity } from './personalityIntensity';
import { DEFAULT_PERSONALITY_ID, activeTimedPersonality } from './personalitySelection';
import './personality.css';

export type EndEffect = { kind: 'persona' | 'trait'; id: string; expires_at: string };

interface AiStatusStripProps {
  form: AiConfig;
  /** The saved config: what members hear right now. */
  saved: AiConfig;
  hasAccess: boolean;
  guildId: string;
  onEndEffect?: (effect: EndEffect) => Promise<unknown>;
}

const titleFromId = (id: string) =>
  id
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ') || 'A style';

const voiceLabel = (config: AiConfig) => {
  const active =
    config.personalities.find((item) => item.id === config.active_personality_id) || config.personalities[0];
  const intensity = normalizePersonalityIntensity(config.personality_intensity);
  return {
    name: active?.name ?? 'Acosmibot',
    intensity: active && active.id !== DEFAULT_PERSONALITY_ID ? intensity : null,
  };
};

/** Always-visible summary of AI Chat, the server's personality, a running member takeover and credits. */
export const AiStatusStrip: React.FC<AiStatusStripProps> = ({ form, saved, hasAccess, guildId, onEndEffect }) => {
  const [now, setNow] = useState(Date.now);
  const [pendingEnd, setPendingEnd] = useState<(EndEffect & { name: string }) | null>(null);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState('');
  const [endMessage, setEndMessage] = useState('');

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const live = voiceLabel(saved);
  const next = voiceLabel(form);
  const voiceChanges = form.active_personality_id !== saved.active_personality_id;
  const intensityChanges = next.intensity !== null && next.intensity !== live.intensity;

  const personaLease = activeTimedPersonality(saved, now);
  const traitLeases = saved.active_trait_effects.filter((item) => Date.parse(item.expires_at) > now);
  const leasedName = personaLease
    ? saved.personalities.find((item) => item.id === personaLease.personality_id)?.name || 'A personality'
    : null;
  const canEnd = hasAccess && Boolean(onEndEffect);

  const requestEnd = (effect: EndEffect & { name: string }) => {
    setPendingEnd(effect);
    setEndError('');
    setEndMessage('');
  };

  const confirmEnd = async () => {
    if (!pendingEnd || !onEndEffect) return;
    setEnding(true);
    setEndError('');
    try {
      const { name: _name, ...effect } = pendingEnd;
      await onEndEffect(effect);
      setPendingEnd(null);
      setEndMessage('Ended. Acosmicoins were not refunded.');
    } catch (error) {
      setEndError(error instanceof Error ? error.message : 'Could not end it. Try again.');
    } finally {
      setEnding(false);
    }
  };

  return (
    <section className="ai-status-strip" aria-label="AI status">
      <div className="ai-status-strip__row">
        <div className={`ai-status-strip__switch${form.enabled ? ' is-enabled' : ''}`}>
          <span className="ai-status-strip__switch-copy">
            <strong>
              AI Chat <span className="ai-status-strip__state">{form.enabled ? 'On' : 'Off'}</span>
            </strong>
            <small id="ai-chat-switch-help">
              {hasAccess
                ? 'Members mention Acosmibot to chat.'
                : 'Members mention Acosmibot to chat, within your plan’s daily and monthly limits.'}
            </small>
          </span>
        </div>
        <div className="ai-status-strip__voice">
          <span className="ai-status-strip__kicker">Server personality</span>
          <span>
            <strong>{live.name}</strong>
            {live.intensity !== null && (
              <span className="ai-status-strip__muted"> · intensity {live.intensity}/5</span>
            )}
          </span>
          {personaLease && leasedName && (
            <span className="ai-status-strip__muted">Members hear {leasedName} until the takeover ends</span>
          )}
          <span aria-live="polite">
            {(voiceChanges || intensityChanges) && (
              <span className="ai-status-strip__pending">
                {voiceChanges ? (
                  <>
                    {live.name} → {next.name}
                    {next.intensity !== null && ` at ${next.intensity}/5`} when you save
                  </>
                ) : (
                  <>
                    Intensity {live.intensity ?? '–'}/5 → {next.intensity}/5 when you save
                  </>
                )}
              </span>
            )}
          </span>
        </div>

        <Link to={`/server/${guildId}/billing`} className="ai-status-strip__credits">
          AI allowance and credits <ArrowRight aria-hidden="true" />
        </Link>
      </div>

      {(personaLease || traitLeases.length > 0 || endMessage) && (
        <div className="ai-status-strip__leases">
          {personaLease && leasedName && (
            <div className="ai-status-strip__lease">
              <span>
                A member took over with <strong>{leasedName}</strong>. Members hear it until the time is up, then{' '}
                {live.name} returns · {remainingEffectTime(personaLease.expires_at, now)}
              </span>
              {canEnd && (
                <button
                  className="btn"
                  type="button"
                  disabled={ending}
                  onClick={() =>
                    requestEnd({
                      kind: 'persona',
                      id: personaLease.personality_id,
                      expires_at: personaLease.expires_at,
                      name: leasedName,
                    })
                  }
                >
                  End early
                </button>
              )}
            </div>
          )}
          {traitLeases.map((lease) => {
            const name = effectName(lease.trait_id, titleFromId(lease.trait_id));
            return (
              <div className="ai-status-strip__lease" key={lease.trait_id}>
                <span>
                  A member added <strong>{name}</strong> · {remainingEffectTime(lease.expires_at, now)}
                </span>
                {canEnd && (
                  <button
                    className="btn"
                    type="button"
                    disabled={ending}
                    onClick={() =>
                      requestEnd({ kind: 'trait', id: lease.trait_id, expires_at: lease.expires_at, name })
                    }
                  >
                    End early
                  </button>
                )}
              </div>
            );
          })}
          {endMessage && (
            <p className="ai-status-strip__muted" role="status">
              {endMessage}
            </p>
          )}
        </div>
      )}

      {pendingEnd && (
        <div className="personality-end-confirmation ai-status-strip__confirm">
          <p>End {pendingEnd.name} now? It stops right away for the whole server. Acosmicoins are not refunded.</p>
          <div className="personality-actions">
            <button type="button" className="btn" disabled={ending} onClick={confirmEnd}>
              {ending ? 'Ending…' : 'End now'}
            </button>
            <button type="button" className="btn" disabled={ending} onClick={() => setPendingEnd(null)}>
              Keep it
            </button>
          </div>
          {endError && <p role="alert">{endError}</p>}
        </div>
      )}
    </section>
  );
};
