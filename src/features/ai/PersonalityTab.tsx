import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, MessageCircle } from 'lucide-react';
import { AiConfig, AiPersonality, DEFAULT_PROFILE } from './useAiConfig';
import { FEATURED_PERSONALITY_IDS, PERSONALITY_PRESENTATION, personalityExample } from './personalityPresentation';
import { INTENSITY_LEVELS, PersonalityIntensity, normalizePersonalityIntensity } from './personalityIntensity';
import {
  DEFAULT_PERSONALITY_ID,
  MAX_CUSTOM_PERSONALITIES,
  SWITCH_FROM_DEFAULT_INTENSITY,
  activeTimedPersonality,
  choosePersonality,
  createPersonality,
  customizePersonality,
  removePersonality,
} from './personalitySelection';
import { PersonalityEditor } from './PersonalityEditor';
import { PersonalityTryIt } from './PersonalityTryIt';
import { TakeoverCard } from './TakeoverCard';
import './personality.css';
import { upgradePath } from '@/lib/plans';

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
/** Acosmibot's own voice has no intensity; its example is shown at one fixed level. */
const DEFAULT_EXAMPLE_INTENSITY: PersonalityIntensity = 3;

const describe = (item: AiPersonality) =>
  (item.built_in && PERSONALITY_PRESENTATION[item.id]?.description) || item.profile.role;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface PersonalityTabProps {
  form: AiConfig;
  setForm: (updates: Partial<AiConfig>) => void;
  /** The saved config: decides which personality carries the Live badge. */
  saved: AiConfig;
  /** Free and Plus: browse only. The form is never written. */
  locked: boolean;
  guildId: string;
}

export const PersonalityTab: React.FC<PersonalityTabProps> = ({ form, setForm, saved, locked, guildId }) => {
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localIntensity, setLocalIntensity] = useState<PersonalityIntensity>(SWITCH_FROM_DEFAULT_INTENSITY);
  const previewRef = useRef<HTMLDivElement>(null);

  const find = (id: string | null) => (id ? form.personalities.find(item => item.id === id) : undefined);
  const chosen = find(form.active_personality_id) || form.personalities[0];
  const previewed = find(previewId) || chosen;
  if (!chosen || !previewed) return null;

  const liveId = saved.active_personality_id;
  const pendingId = form.active_personality_id !== liveId ? form.active_personality_id : null;
  const builtIns = [
    ...FEATURED_PERSONALITY_IDS.flatMap(id => form.personalities.filter(item => item.built_in && item.id === id)),
    ...form.personalities.filter(item => item.built_in && !FEATURED_PERSONALITY_IDS.includes(item.id)),
  ];
  const custom = form.personalities.filter(item => !item.built_in);
  const atLimit = custom.length >= MAX_CUSTOM_PERSONALITIES;
  // A member takeover in the saved config. The admin can still choose; the choice goes live when it ends.
  const lease = activeTimedPersonality(saved);
  const editing = !locked ? custom.find(item => item.id === editingId) : undefined;

  const formIntensity = normalizePersonalityIntensity(form.personality_intensity);
  const exampleIntensity = (item: AiPersonality): PersonalityIntensity => {
    if (item.id === DEFAULT_PERSONALITY_ID) return DEFAULT_EXAMPLE_INTENSITY;
    if (locked) return localIntensity;
    // A voice chosen while Acosmibot is the server voice starts at 3 of 5.
    return chosen.id === DEFAULT_PERSONALITY_ID ? SWITCH_FROM_DEFAULT_INTENSITY : formIntensity;
  };

  const showPreview = (id: string) => {
    setPreviewId(id);
    if (window.matchMedia?.('(max-width: 900px)').matches) {
      window.requestAnimationFrame(() =>
        previewRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }));
    }
  };
  const updatePersonality = (id: string, updates: Partial<AiPersonality>) =>
    setForm({ personalities: form.personalities.map(item => item.id === id ? { ...item, ...updates } : item) });
  const choose = (id: string) => { if (!locked) setForm(choosePersonality(form, id)); };
  const customize = (sourceId: string) => {
    if (locked) return;
    const id = newId('custom');
    const updates = customizePersonality(form, sourceId, id);
    if (!updates) return;
    setForm(updates);
    setPreviewId(id);
    setEditingId(id);
  };
  const create = () => {
    if (locked) return;
    const id = newId('custom');
    const updates = createPersonality(form, id, DEFAULT_PROFILE);
    if (!updates) return;
    setForm(updates);
    setPreviewId(id);
    setEditingId(id);
  };
  const remove = (id: string) => {
    const updates = removePersonality(form, id, lease?.personality_id);
    if (!updates) return;
    setForm(updates);
    setEditingId(null);
    setPreviewId(null);
  };

  const badges = (item: AiPersonality) => (
    <>
      {item.id === liveId && (
        <span className="personality-badge personality-badge--live">{lease ? 'Your choice' : 'Live'}</span>
      )}
      {lease?.personality_id === item.id && <span className="personality-badge personality-badge--takeover">Takeover running</span>}
      {!locked && item.id === pendingId && <span className="personality-badge personality-badge--pending">Will go live when you save</span>}
    </>
  );

  const card = (item: AiPersonality) => (
    <button
      key={item.id}
      type="button"
      className="personality-choice"
      aria-pressed={previewed.id === item.id}
      onClick={() => showPreview(item.id)}
    >
      <span><strong>{item.name}</strong><span className="personality-badges">{badges(item)}</span></span>
      <span>{describe(item)}</span>
    </button>
  );

  const primaryAction = (item: AiPersonality) => {
    if (locked) {
      return <Link to={upgradePath(guildId)+"&task=ai"} className="btn primary">Unlock with Pro</Link>;
    }
    if (item.id === form.active_personality_id) {
      return (
        <button type="button" className="btn primary" disabled>
          {item.id === liveId
            ? (lease ? `${item.name} returns when the takeover ends` : `${item.name} is live on this server`)
            : `${item.name} goes live when you save`}
        </button>
      );
    }
    return (
      <button type="button" className="btn primary" onClick={() => choose(item.id)}>
        Use {item.name} for this server
      </button>
    );
  };

  const intensityExample = (item: AiPersonality) => {
    const presentation = item.built_in ? PERSONALITY_PRESENTATION[item.id] : undefined;
    if (!presentation) {
      return (
        <div className="personality-example">
          <span className="personality-example-label">Your character</span>
          <p>{item.profile.role || 'Add a personality description to describe how it sounds.'}</p>
          <small>
            {locked
              ? 'Custom personalities have no written example.'
              : 'Custom personalities have no written example. Use Try it below to hear one, even before you save.'}
          </small>
        </div>
      );
    }
    const level = exampleIntensity(item);
    return (
      <div className="personality-example" aria-live="polite">
        <span className="personality-example-label">
          <MessageCircle size={16} aria-hidden="true" /> Example conversation
          {item.id !== DEFAULT_PERSONALITY_ID && <> · intensity {level}/5</>}
        </span>
        <p><strong>Member</strong>Why did we lose that match?</p>
        <p><strong>Acosmibot{item.id !== DEFAULT_PERSONALITY_ID && ` · ${item.name}`}</strong>{personalityExample(item.id, level)}</p>
        <small>
          Written example. Actual replies vary.
          {!locked && item.id !== DEFAULT_PERSONALITY_ID && chosen.id === DEFAULT_PERSONALITY_ID && ' Shown at 3 of 5, where it starts when you choose it.'}
        </small>
      </div>
    );
  };

  const preview = (item: AiPersonality, inEditor: boolean) => (
    <div className="personality-preview" ref={inEditor ? undefined : previewRef} aria-label="Personality preview">
      <div className="personality-preview-head">
        <h3>{item.name || 'Untitled personality'}</h3>
        <span className="personality-badges">{badges(item)}</span>
      </div>
      <p>{describe(item)}</p>
      {intensityExample(item)}
      {!locked && (item.id === DEFAULT_PERSONALITY_ID ? (
        <p className="personality-note">
          Acosmibot’s own voice is the plain answer, so there is nothing to restyle and no live sample to try. The written example above shows it.
        </p>
      ) : (
        <PersonalityTryIt
          key={item.id}
          guildId={guildId}
          personality={item}
          intensity={exampleIntensity(item)}
        />
      ))}
      {locked && item.id !== DEFAULT_PERSONALITY_ID && item.built_in && (
        <div className="personality-intensity">
          <div className="personality-intensity-heading">
            <label htmlFor="personality-example-intensity">Example strength</label>
            <output htmlFor="personality-example-intensity">{localIntensity}/5 · {INTENSITY_LEVELS[localIntensity - 1].label}</output>
          </div>
          <input
            id="personality-example-intensity"
            type="range" min={1} max={5} step={1} value={localIntensity}
            aria-valuetext={`${localIntensity} of 5: ${INTENSITY_LEVELS[localIntensity - 1].label}`}
            aria-describedby="personality-example-intensity-help"
            onChange={event => setLocalIntensity(normalizePersonalityIntensity(event.target.value))}
          />
          <div className="personality-intensity-ticks" aria-hidden="true">{INTENSITY_LEVELS.map(level => <span key={level.value}>{level.value}</span>)}</div>
          <p id="personality-example-intensity-help" className="personality-note">
            Preview only. Compare the five strengths of this personality; nothing here is saved.
          </p>
        </div>
      )}
      <div className="personality-actions">
        {primaryAction(item)}
        {!locked && !inEditor && (item.built_in
          ? <button type="button" className="btn" disabled={atLimit} onClick={() => customize(item.id)}>Customize</button>
          : <button type="button" className="btn" onClick={() => setEditingId(item.id)}>Edit</button>)}
      </div>
      {locked && (
        <p className="personality-note personality-locked-note">
          <Lock size={14} aria-hidden="true" /> Choosing, customizing and creating personalities need Pro or Max.
        </p>
      )}
      {!locked && !inEditor && item.built_in && atLimit && (
        <p className="personality-note">You have {MAX_CUSTOM_PERSONALITIES} custom personalities. Remove one to customize another.</p>
      )}
      {!locked && lease && (
        <p className="personality-note" role="note">
          A member’s takeover is running. Your choice goes live when it ends, or end it early above.
        </p>
      )}
      {!locked && pendingId === item.id && <p className="personality-note">Press Save Changes to put it live.</p>}
    </div>
  );

  return (
    <>
      <section className="personality-voice-block" aria-labelledby="server-voice-heading">
        <div className="personality-voice-block__head">
          <span className="personality-voice-block__kicker">Server voice</span>
          <h2 id="server-voice-heading">{chosen.name}</h2>
          <p>
            {locked
              ? 'Acosmibot is always your AI Discord bot. Browse every personality and its examples below; using one needs Pro or Max.'
              : pendingId
                ? 'Chosen for this server. It goes live when you save.'
                : lease
                  ? 'Your choice for this server. A member’s takeover is running; this comes back when it ends.'
                  : 'Live on this server. Acosmibot is always your AI Discord bot; the personality is the voice he uses.'}
          </p>
        </div>
        {!locked && (chosen.id === DEFAULT_PERSONALITY_ID ? (
          <p className="personality-note">
            Acosmibot’s own voice has no intensity setting. Choose another personality to set how strongly it comes through.
          </p>
        ) : (
          <div className="personality-intensity">
            <div className="personality-intensity-heading">
              <label htmlFor="personality-intensity">Character intensity</label>
              <output htmlFor="personality-intensity">{formIntensity}/5 · {INTENSITY_LEVELS[formIntensity - 1].label}</output>
            </div>
            <input
              id="personality-intensity"
              type="range" min={1} max={5} step={1} value={formIntensity}
              aria-valuetext={`${formIntensity} of 5: ${INTENSITY_LEVELS[formIntensity - 1].label}`}
              aria-describedby="personality-intensity-help"
              onChange={event => setForm({ personality_intensity: normalizePersonalityIntensity(event.target.value) })}
            />
            <div className="personality-intensity-ticks" aria-hidden="true">{INTENSITY_LEVELS.map(level => <span key={level.value}>{level.value}</span>)}</div>
            <p id="personality-intensity-help" className="personality-note">
              {INTENSITY_LEVELS[formIntensity - 1].description} One setting for the whole server: it applies to whichever personality is live, now {chosen.name}. He stays Acosmibot at every level.
            </p>
          </div>
        ))}
      </section>

      <TakeoverCard form={form} setForm={setForm} chosenName={chosen.name} locked={locked} guildId={guildId} />

      {editing ? (
        <PersonalityEditor
          key={editing.id}
          personality={editing}
          onChange={updates => updatePersonality(editing.id, updates)}
          onBack={() => { setEditingId(null); setPreviewId(editing.id); }}
          onRemove={() => remove(editing.id)}
          removalBlocked={lease?.personality_id === editing.id}
          preview={preview(editing, true)}
        />
      ) : (
        <div className="personality-workspace">
          <div className="personality-library">
            <h3 className="personality-group-heading">Built-in personalities</h3>
            <div className="personality-choices" role="group" aria-label="Built-in personalities">{builtIns.map(card)}</div>

            {custom.length > 0 && (
              <>
                <h3 className="personality-group-heading">Your personalities</h3>
                <div className="personality-choices" role="group" aria-label="Your personalities">{custom.map(card)}</div>
              </>
            )}

            <h3 className="personality-group-heading">Create a personality</h3>
            {locked ? (
              <p className="personality-note personality-locked-note">
                <Lock size={14} aria-hidden="true" /> Pro and Max servers can write their own personality or customize any built-in one.
              </p>
            ) : (
              <>
                <p className="personality-note">Start from a blank character, or pick a built-in personality and press Customize.</p>
                <button type="button" className="btn personality-create" disabled={atLimit} onClick={create}>Create a personality</button>
                {atLimit && <p className="personality-note">You have {MAX_CUSTOM_PERSONALITIES} custom personalities. Edit or remove one to make room.</p>}
              </>
            )}
          </div>
          {preview(previewed, false)}
        </div>
      )}
    </>
  );
};
