import React, { useId } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { NumberInput } from '@/components/ui';
import type { AiConfig } from './useAiConfig';
import {
  TAKEOVER_DURATION_MAX,
  TAKEOVER_DURATION_MIN,
  TAKEOVER_PRICE_MAX,
  TAKEOVER_PRICE_MIN,
  setTakeoverPickable,
  takeoverChoices,
  takeoverErrors,
} from './takeover';

interface TakeoverCardProps {
  form: AiConfig;
  setForm: (updates: Partial<AiConfig>) => void;
  /** The admin's chosen personality, which comes back after a takeover. */
  chosenName: string;
  /** Free and Plus: a preview that never writes to the form. */
  locked: boolean;
  guildId: string;
}

const coins = (value: number) => (Number.isFinite(value) ? value.toLocaleString('en-US') : '–');

/** One server-wide member takeover: a switch, one price, one length, and which personalities members may pick. */
export const TakeoverCard: React.FC<TakeoverCardProps> = ({ form, setForm, chosenName, locked, guildId }) => {
  const id = useId();
  const enabled = !locked && form.personality_marketplace_enabled;
  const errors = takeoverErrors(form);
  const choices = takeoverChoices(form.personalities);
  const excluded = form.takeover_excluded_personality_ids;
  const pickable = choices.filter(item => !excluded.includes(item.id)).length;

  return (
    <section className={`takeover-card${enabled ? ' is-enabled' : ''}`} aria-labelledby={`${id}-heading`}>
      <div className="takeover-card__head">
        <div>
          <h3 id={`${id}-heading`}>Member takeover</h3>
          <p className="takeover-card__lead">Members can pay Acosmicoins to change the personality for a while.</p>
        </div>
        {locked ? (
          <Link to={`/pricing?guild=${guildId}`} className="btn primary">Unlock with Pro</Link>
        ) : (
          <label className="takeover-card__switch">
            <span className="form-check form-switch mb-0">
              <input
                className="form-check-input"
                type="checkbox"
                role="switch"
                aria-label="Let members take over the personality"
                checked={form.personality_marketplace_enabled}
                onChange={event => setForm({ personality_marketplace_enabled: event.target.checked })}
              />
            </span>
            <span aria-hidden="true">{form.personality_marketplace_enabled ? 'On' : 'Off'}</span>
          </label>
        )}
      </div>

      {locked && (
        <p className="personality-note personality-locked-note">
          <Lock size={14} aria-hidden="true" />
          <span>
            With Pro or Max, a member runs <code>/ai personality</code> in Discord, picks a personality and pays the
            price you set. The whole server hears it for as long as you set, then your chosen personality comes back.
          </span>
        </p>
      )}

      {enabled && (
        <>
          <div className="takeover-card__fields">
            <label>
              <span>Price · Acosmicoins</span>
              <NumberInput
                className="form-control"
                min={TAKEOVER_PRICE_MIN}
                max={TAKEOVER_PRICE_MAX}
                step={1}
                value={form.takeover_price_acosmicoins}
                onValueChange={value => setForm({ takeover_price_acosmicoins: value })}
                aria-invalid={Boolean(errors.price)}
                aria-describedby={errors.price ? `${id}-price-error` : undefined}
              />
              {errors.price && <small id={`${id}-price-error`} className="takeover-card__error" role="alert">{errors.price}</small>}
            </label>
            <label>
              <span>Length · minutes</span>
              <NumberInput
                className="form-control"
                min={TAKEOVER_DURATION_MIN}
                max={TAKEOVER_DURATION_MAX}
                step={1}
                value={form.takeover_duration_minutes}
                onValueChange={value => setForm({ takeover_duration_minutes: value })}
                aria-invalid={Boolean(errors.duration)}
                aria-describedby={`${id}-duration-help${errors.duration ? ` ${id}-duration-error` : ''}`}
              />
              <small id={`${id}-duration-help`}>{TAKEOVER_DURATION_MIN} to {TAKEOVER_DURATION_MAX.toLocaleString('en-US')} minutes (one week).</small>
              {errors.duration && <small id={`${id}-duration-error`} className="takeover-card__error" role="alert">{errors.duration}</small>}
            </label>
          </div>

          <p className="takeover-card__explain">
            A member runs <code>/ai personality</code> in Discord, picks one and pays {coins(form.takeover_price_acosmicoins)} Acosmicoins.
            The whole server hears it for {form.takeover_duration_minutes} minutes, then {chosenName} comes back. One takeover at
            a time; you can end one early from the strip above, without a refund.
          </p>

          <details className="personality-details takeover-card__choices">
            <summary>Choose which personalities members can pick ({pickable} of {choices.length})</summary>
            <p className="personality-note">Acosmibot’s own voice is never offered.</p>
            <div className="takeover-card__grid" role="group" aria-label="Personalities members can pick">
              {choices.map(item => (
                <label key={item.id} className="takeover-card__choice">
                  <input
                    type="checkbox"
                    checked={!excluded.includes(item.id)}
                    onChange={event => setForm({
                      takeover_excluded_personality_ids: setTakeoverPickable(excluded, item.id, event.target.checked),
                    })}
                  />
                  <span>{item.name}</span>
                </label>
              ))}
            </div>
            {pickable === 0 && <p className="personality-note">Tick at least one personality, or members will have nothing to pick.</p>}
          </details>
        </>
      )}
    </section>
  );
};
