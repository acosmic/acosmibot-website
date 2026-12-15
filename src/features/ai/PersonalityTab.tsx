import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, Plus } from 'lucide-react';
import { AiConfig, AiPersonality, DEFAULT_PROFILE } from './useAiConfig';
import { PERSONALITY_PRESENTATION, personalityExample } from './personalityPresentation';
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
import './personality.css';
import { upgradePath } from '@/lib/plans';

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
/** Acosmibot's own voice has no intensity; its example is shown at one fixed level. */
const DEFAULT_EXAMPLE_INTENSITY: PersonalityIntensity = 3;

const describe = (item: AiPersonality) =>
  (item.built_in && PERSONALITY_PRESENTATION[item.id]?.description) || item.profile.role;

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
  const find = (id: string | null) => (id ? form.personalities.find(item => item.id === id) : undefined);
  const chosen = find(form.active_personality_id) || form.personalities[0];
  const previewed = find(previewId) || chosen;
  if (!chosen || !previewed) return null;

  const liveId = saved.active_personality_id;
  const pendingId = form.active_personality_id !== liveId ? form.active_personality_id : null;
  const builtIns = form.personalities.filter(item => item.built_in);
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

  const card = (item: AiPersonality) => (
    <button
      key={item.id}
      type="button"
      className="personality-choice"
      aria-pressed={previewed.id === item.id}
      onClick={() => setPreviewId(item.id)}
    >
      <strong>{item.name}</strong>
      {item.id === liveId && (
        <span className="personality-badge personality-badge--live">{lease ? 'Saved' : 'Live'}</span>
      )}
      {lease?.personality_id === item.id && <span className="personality-badge personality-badge--takeover">Takeover</span>}
      {!locked && item.id === pendingId && <span className="personality-badge personality-badge--pending">Draft</span>}
    </button>
  );

  const primaryAction = (item: AiPersonality) => {
    if (locked) {
      return <Link to={upgradePath(guildId)+"&task=ai"} className="btn primary">Unlock with Pro</Link>;
    }
    if (item.id === form.active_personality_id) return null;
    return (
      <button type="button" className="btn primary" onClick={() => choose(item.id)}>
        Use {item.name}
      </button>
    );
  };

  const preview = (item: AiPersonality, inEditor: boolean) => {
    const level = exampleIntensity(item);
    return (
      <section className="personality-preview" aria-label="Personality preview">
        <div className="personality-preview-head">
          <h3>{item.name || 'Untitled personality'}</h3>
          <p>{describe(item)}</p>
        </div>
        {item.built_in && (
          <div className="personality-example" aria-live="polite">
            <span className="personality-example-label">Sample reply</span>
            <p><strong>Member</strong>Why did we lose that match?</p>
            <p><strong>{item.name}</strong>{personalityExample(item.id, level)}</p>
          </div>
        )}
        {item.id !== DEFAULT_PERSONALITY_ID && (locked ? item.built_in : item.id === chosen.id) && (
          <div className="personality-intensity">
            <div className="personality-intensity-heading">
              <label htmlFor="personality-intensity">{locked ? 'Preview intensity' : 'Voice intensity'}</label>
              <output htmlFor="personality-intensity">{level}/5 · {INTENSITY_LEVELS[level - 1].label}</output>
            </div>
            <input
              id="personality-intensity"
              type="range" min={1} max={5} step={1} value={level}
              aria-valuetext={`${level} of 5, ${INTENSITY_LEVELS[level - 1].label}`}
              onChange={event => {
                const strength = normalizePersonalityIntensity(event.target.value);
                if (locked) setLocalIntensity(strength);
                else setForm({ personality_intensity: strength });
              }}
            />
          </div>
        )}
        <div className="personality-actions">
          {primaryAction(item)}
          {!locked && !inEditor && (item.built_in
            ? <button type="button" className="btn" disabled={atLimit} onClick={() => customize(item.id)}>Customize</button>
            : <button type="button" className="btn" onClick={() => setEditingId(item.id)}>Edit</button>)}
        </div>
        {!locked && item.id !== DEFAULT_PERSONALITY_ID && (
          <details key={item.id} className="personality-details personality-sample">
            <summary>Try a live reply</summary>
            <PersonalityTryIt guildId={guildId} personality={item} intensity={level} />
          </details>
        )}
        {locked && (
          <p className="personality-note personality-locked-note">
            <Lock size={14} aria-hidden="true" /> Preview only. Pro and Max can change the server voice.
          </p>
        )}
        {!locked && !inEditor && item.built_in && atLimit && (
          <p className="personality-note">You have {MAX_CUSTOM_PERSONALITIES} custom personalities. Remove one to customize another.</p>
        )}
        {!locked && lease && (
          <p className="personality-note" role="note">
            A member’s takeover is running. Your choice goes live when it ends.
          </p>
        )}
        {!locked && !lease && pendingId === item.id && <p className="personality-note" role="status">Selected for this server. Save at review to go live.</p>}
      </section>
    );
  };

  return (
    <>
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
            <div className="personality-choices" role="group" aria-label="Built-in personalities">{builtIns.map(card)}</div>
            {custom.length > 0 && (
              <>
                <h3 className="personality-group-heading">Your voices</h3>
                <div className="personality-choices" role="group" aria-label="Your personalities">{custom.map(card)}</div>
              </>
            )}
            {!locked && (
              <button type="button" className="btn personality-create" disabled={atLimit} onClick={create}>
                <Plus size={16} aria-hidden="true" /> New voice
              </button>
            )}
          </div>
          {preview(previewed, false)}
        </div>
      )}
    </>
  );
};
