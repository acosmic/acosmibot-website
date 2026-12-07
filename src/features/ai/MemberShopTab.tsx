import React, { useState } from 'react';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import { FeatureToggle, NumberInput } from '@/components/ui';
import { AiConfig, AiPersonality, AiTrait, TRAIT_CATEGORY_OPTIONS, TraitCategory } from './useAiConfig';
import { CATEGORY_LABELS, EFFECT_DESCRIPTIONS, effectName } from './personalityPresentation';
import { DEFAULT_PERSONALITY_ID, uniqueName } from './personalitySelection';
import { LockedFeature } from './LockedFeature';
import './personality.css';

// Listing bounds: must mirror acosmibot-core ai_personalities.
const PRICE_MAX = 1000000000;
const DURATION_MIN = 5;
const DURATION_MAX = 10080;
const MAX_CUSTOM_TRAITS = 24;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(Math.trunc(value), min), max);
const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
const coins = (value: number) => (value === 0 ? 'Free' : `${value.toLocaleString()} Acosmicoins`);
const durationSummary = (minutes: number) => {
  if (minutes === 0) return 'Permanent';
  if (minutes < 60) return `${minutes} min`;
  if (minutes % 60 === 0) return `${minutes / 60} h`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

const PERMANENT_WARNING =
  'Permanent: any member with enough Acosmicoins can change the server’s personality, and it stays until an admin changes it back.';

type Listing = Pick<AiTrait, 'member_enabled' | 'price_acosmicoins' | 'duration_minutes'>;

const ListingControls: React.FC<{
  item: Listing;
  idBase: string;
  onChange: (updates: Partial<Listing>) => void;
  allowPermanent?: boolean;
}> = ({ item, idBase, onChange, allowPermanent = false }) => (
  <div className="personality-listing">
    <label>
      <span>Price · Acosmicoins</span>
      <NumberInput
        className="form-control"
        min={0}
        max={PRICE_MAX}
        value={item.price_acosmicoins}
        onValueChange={value => onChange({ price_acosmicoins: clamp(value, 0, PRICE_MAX) })}
        aria-describedby={`${idBase}-price-help`}
      />
      <small id={`${idBase}-price-help`}>0 makes it free.</small>
    </label>
    <div>
      {allowPermanent && (
        <label>
          <span>Duration</span>
          <select
            className="form-control"
            value={item.duration_minutes === 0 ? 'permanent' : 'temporary'}
            onChange={event => onChange({ duration_minutes: event.target.value === 'permanent' ? 0 : 10 })}
          >
            <option value="temporary">Timed</option>
            <option value="permanent">Permanent</option>
          </select>
        </label>
      )}
      {item.duration_minutes !== 0 && (
        <label>
          <span>{allowPermanent ? 'Minutes' : 'Duration · minutes'}</span>
          <NumberInput
            className="form-control"
            min={DURATION_MIN}
            max={DURATION_MAX}
            value={item.duration_minutes}
            onValueChange={value => onChange({ duration_minutes: clamp(value, DURATION_MIN, DURATION_MAX) })}
          />
        </label>
      )}
      {allowPermanent && item.duration_minutes !== 0 && <small>Afterwards the server returns to Acosmibot’s own voice.</small>}
      {!allowPermanent && <small>Traits are always timed, {DURATION_MIN} to {DURATION_MAX.toLocaleString()} minutes.</small>}
    </div>
  </div>
);

const PermanentWarning: React.FC = () => (
  <p className="personality-warning"><TriangleAlert size={16} aria-hidden="true" /> {PERMANENT_WARNING}</p>
);

/** One compact row: checkbox, name, price and duration; expands for its own price and duration. */
const ListingRow: React.FC<{
  id: string;
  name: string;
  description?: string;
  item: Listing;
  expanded: boolean;
  onToggleExpanded: () => void;
  onChange: (updates: Partial<Listing>) => void;
  allowPermanent?: boolean;
}> = ({ id, name, description, item, expanded, onToggleExpanded, onChange, allowPermanent = false }) => {
  const idBase = `shop-${id}`;
  return (
    <div className={`shop-row${item.member_enabled ? ' is-listed' : ''}`}>
      <div className="shop-row__main">
        <label className="shop-row__toggle">
          <input
            type="checkbox"
            checked={item.member_enabled}
            onChange={event => onChange({ member_enabled: event.target.checked })}
            aria-describedby={description ? `${idBase}-desc` : undefined}
          />
          <span>
            <strong>{name}</strong>
            {description && <small id={`${idBase}-desc`}>{description}</small>}
          </span>
        </label>
        {item.member_enabled ? (
          <button
            type="button"
            className="shop-row__summary"
            aria-expanded={expanded}
            aria-controls={`${idBase}-listing`}
            aria-label={`${name}: ${coins(item.price_acosmicoins)}, ${durationSummary(item.duration_minutes)}. ${expanded ? 'Hide' : 'Change'} price and duration`}
            onClick={onToggleExpanded}
          >
            <span>{coins(item.price_acosmicoins)}</span>
            <span>{durationSummary(item.duration_minutes)}</span>
            <ChevronDown size={16} aria-hidden="true" className={expanded ? 'is-open' : undefined} />
          </button>
        ) : (
          <span className="shop-row__unlisted">Not listed</span>
        )}
      </div>
      {item.member_enabled && expanded && (
        <div id={`${idBase}-listing`}>
          <ListingControls item={item} idBase={idBase} allowPermanent={allowPermanent} onChange={onChange} />
        </div>
      )}
      {allowPermanent && item.member_enabled && item.duration_minutes === 0 && <PermanentWarning />}
    </div>
  );
};

/** UI-only: writes the same price and duration to every listed personality. */
const BulkListing: React.FC<{ listed: AiPersonality[]; onApply: (listing: Pick<Listing, 'price_acosmicoins' | 'duration_minutes'>) => void }> = ({ listed, onApply }) => {
  const [price, setPrice] = useState(listed[0]?.price_acosmicoins ?? 0);
  const [minutes, setMinutes] = useState(listed[0]?.duration_minutes ?? 10);
  const [applied, setApplied] = useState('');
  return (
    <fieldset className="shop-bulk">
      <legend>Set price and duration for all listed</legend>
      <ListingControls
        idBase="shop-bulk"
        item={{ member_enabled: true, price_acosmicoins: price, duration_minutes: minutes }}
        allowPermanent
        onChange={updates => {
          setApplied('');
          if (updates.price_acosmicoins !== undefined) setPrice(updates.price_acosmicoins);
          if (updates.duration_minutes !== undefined) setMinutes(updates.duration_minutes);
        }}
      />
      {minutes === 0 && <PermanentWarning />}
      <div className="personality-actions">
        <button
          type="button"
          className="btn"
          disabled={listed.length === 0}
          onClick={() => {
            onApply({ price_acosmicoins: price, duration_minutes: minutes });
            setApplied(`Applied to ${listed.length} ${listed.length === 1 ? 'personality' : 'personalities'}. Save Changes to keep it.`);
          }}
        >
          Apply to {listed.length} listed {listed.length === 1 ? 'personality' : 'personalities'}
        </button>
      </div>
      {applied && <p className="personality-note" role="status">{applied}</p>}
      {listed.length === 0 && <p className="personality-note">Tick a personality below to list it first.</p>}
    </fieldset>
  );
};

interface MemberShopTabProps {
  form: AiConfig;
  setForm: (updates: Partial<AiConfig>) => void;
  saved: AiConfig;
  locked: boolean;
  guildId: string;
}

export const MemberShopTab: React.FC<MemberShopTabProps> = ({ form, setForm, saved, locked, guildId }) => {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  if (locked) {
    return (
      <LockedFeature guildId={guildId} title="Let members buy a personality">
        <p>
          Members spend Acosmicoins with <code>/ai style</code> to give Acosmibot a different personality for a while,
          or add a trait such as Ultra Terse or Sports Commentator. You choose what is for sale, the price and how long it lasts.
        </p>
      </LockedFeature>
    );
  }

  const now = Date.now();
  const personaLease = saved.active_personality_effect && Date.parse(saved.active_personality_effect.expires_at) > now
    ? saved.active_personality_effect : null;
  const traitLeases = saved.active_trait_effects.filter(item => Date.parse(item.expires_at) > now);
  const sellable = form.personalities.filter(item => item.id !== DEFAULT_PERSONALITY_ID);
  const listed = sellable.filter(item => item.member_enabled);
  const customTraits = form.traits.filter(trait => !trait.built_in);

  const toggleExpanded = (id: string) => setExpanded(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const updatePersonality = (id: string, updates: Partial<AiPersonality>) =>
    setForm({ personalities: form.personalities.map(item => item.id === id ? { ...item, ...updates } : item) });
  const updateTrait = (id: string, updates: Partial<AiTrait>) =>
    setForm({ traits: form.traits.map(item => item.id === id ? { ...item, ...updates } : item) });
  const applyToListed = (listing: Pick<Listing, 'price_acosmicoins' | 'duration_minutes'>) =>
    setForm({ personalities: form.personalities.map(item => item.member_enabled && item.id !== DEFAULT_PERSONALITY_ID ? { ...item, ...listing } : item) });

  return (
    <>
      <FeatureToggle
        label="Let members buy a personality"
        enabled={form.personality_marketplace_enabled}
        onChange={enabled => setForm({ personality_marketplace_enabled: enabled })}
        description="Members spend Acosmicoins with /ai style to change Acosmibot’s personality or add a trait. A purchase applies to the whole server."
      />
      {!form.personality_marketplace_enabled && (personaLease || traitLeases.length > 0) && (
        <p className="personality-note">New purchases are off. Personalities and traits members already bought keep their remaining time.</p>
      )}

      {form.personality_marketplace_enabled && (
        <>
          <p className="ai-control-intro">
            Tick the personalities members can buy. Timed purchases last for the time you set, then the server goes back to
            Acosmibot’s own voice, even if you had chosen another personality. Acosmibot’s own voice is not for sale.
          </p>

          <BulkListing key={listed.length === 0 ? 'none' : 'some'} listed={listed} onApply={applyToListed} />

          <div className="shop-rows" role="group" aria-label="Personalities members can buy">
            {sellable.map(item => (
              <ListingRow
                key={item.id}
                id={item.id}
                name={item.name}
                item={item}
                allowPermanent
                expanded={expanded.has(item.id)}
                onToggleExpanded={() => toggleExpanded(item.id)}
                onChange={updates => updatePersonality(item.id, updates)}
              />
            ))}
          </div>

          <details className="personality-details">
            <summary>Advanced · traits and stacking</summary>
            <p className="personality-note">
              A trait changes one aspect of the voice, such as mood or delivery. One trait per category can run at a
              time, up to the most traits at once you set below. Traits apply on top of whichever personality is live,
              including a member’s timed one.
            </p>
            <div className="shop-rows" role="group" aria-label="Traits members can buy">
              {form.traits.map(trait => (
                <ListingRow
                  key={trait.id}
                  id={`trait-${trait.id}`}
                  name={effectName(trait.id, trait.name)}
                  description={EFFECT_DESCRIPTIONS[trait.id] || trait.style_note || `${CATEGORY_LABELS[trait.category]}: ${TRAIT_CATEGORY_OPTIONS[trait.category].options.find(option => option.value === trait.value)?.label || trait.value}`}
                  item={trait}
                  expanded={expanded.has(`trait-${trait.id}`)}
                  onToggleExpanded={() => toggleExpanded(`trait-${trait.id}`)}
                  onChange={updates => updateTrait(trait.id, updates)}
                />
              ))}
            </div>
            <div className="ai-effect-rule">
              <div>
                <strong>Traits combine automatically.</strong>
                <span>One trait per style category. Conflicting purchases are blocked.</span>
              </div>
              <label>
                <span>Most traits at once</span>
                <select className="form-control" value={form.max_active_traits} onChange={event => setForm({ max_active_traits: Number(event.target.value) })}>
                  {[1, 2, 3].map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
            </div>
            <h3 className="personality-group-heading">Your traits</h3>
            {customTraits.map(trait => (
              <details className="personality-details" key={trait.id}>
                <summary>Edit {trait.name}</summary>
                <div className="ai-trait-fields">
                  <label><span>Name</span><input className="form-control" maxLength={48} value={trait.name} onChange={event => updateTrait(trait.id, { name: event.target.value })} /></label>
                  <label>
                    <span>Changes</span>
                    <select
                      className="form-control"
                      value={trait.category}
                      onChange={event => {
                        const category = event.target.value as TraitCategory;
                        updateTrait(trait.id, { category, value: TRAIT_CATEGORY_OPTIONS[category].options[0].value });
                      }}
                    >
                      {Object.entries(CATEGORY_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Style</span>
                    <select className="form-control" value={trait.value} onChange={event => updateTrait(trait.id, { value: event.target.value })}>
                      {TRAIT_CATEGORY_OPTIONS[trait.category].options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </label>
                  <label className="ai-trait-fields__note">
                    <span>Extra flavor</span>
                    <textarea className="form-control" rows={2} maxLength={240} value={trait.style_note} onChange={event => updateTrait(trait.id, { style_note: event.target.value })} placeholder="For example: sounds delighted by even the smallest success." />
                  </label>
                </div>
                <button
                  className="btn personality-remove"
                  type="button"
                  disabled={traitLeases.some(lease => lease.trait_id === trait.id)}
                  onClick={() => setForm({ traits: form.traits.filter(item => item.id !== trait.id) })}
                >
                  Remove trait
                </button>
                {traitLeases.some(lease => lease.trait_id === trait.id) && (
                  <p className="personality-note">A member is using this trait right now. You can remove it after their time runs out.</p>
                )}
              </details>
            ))}
            <button
              className="btn personality-create"
              type="button"
              disabled={customTraits.length >= MAX_CUSTOM_TRAITS}
              onClick={() => setForm({
                traits: [...form.traits, {
                  id: newId('trait'), name: uniqueName('My Trait', form.traits), category: 'mood', value: 'overenthusiastic',
                  style_note: '', built_in: false, member_enabled: false, price_acosmicoins: 0, duration_minutes: 10,
                }],
              })}
            >
              Create a trait
            </button>
          </details>
        </>
      )}
    </>
  );
};
