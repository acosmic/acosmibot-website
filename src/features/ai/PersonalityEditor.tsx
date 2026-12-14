import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { AiPersonality, AiPersonaProfile, TRAIT_CATEGORY_OPTIONS, TraitCategory } from './useAiConfig';
import { CATEGORY_LABELS } from './personalityPresentation';
import './personality.css';

const PROFILE_TEXT_MAX = 180;

const CHARACTER_FIELDS = [
  { key: 'origin', label: 'Backstory', placeholder: 'Where this character comes from, in a sentence or two.' },
  { key: 'motivation', label: 'Motivation', placeholder: 'What it wants from every conversation.' },
  { key: 'flaw', label: 'Comedic quirk', placeholder: 'A habit that makes it funny without getting in the way.' },
] as const;

const SPEECH_FIELDS = [
  { key: 'catchphrases', label: 'Catchphrases' },
  { key: 'motifs', label: 'Recurring themes' },
  { key: 'terms_of_address', label: 'Names for the audience' },
] as const;

interface PersonalityEditorProps {
  personality: AiPersonality;
  onChange: (updates: Partial<AiPersonality>) => void;
  onBack: () => void;
  onRemove: () => void;
  /** A member is using this personality right now, so it cannot be removed yet. */
  removalBlocked: boolean;
  /** The preview column shown beside the fields. */
  preview: React.ReactNode;
}

/** Focused edit mode for one custom personality: fields on the left, preview on the right. */
export const PersonalityEditor: React.FC<PersonalityEditorProps> = ({
  personality,
  onChange,
  onBack,
  onRemove,
  removalBlocked,
  preview,
}) => {
  const { profile } = personality;
  const updateProfile = (updates: Partial<AiPersonaProfile>) =>
    onChange({ profile: { ...profile, ...updates }, legacy_unstructured: false });
  const updateFacet = (category: TraitCategory, value: string) =>
    updateProfile({ facets: { ...profile.facets, [category]: value } });
  const fieldId = (key: string) => `personality-${personality.id}-${key}`;

  return (
    <section className="personality-edit-mode" aria-labelledby="personality-edit-heading">
      <div className="personality-edit-mode__bar">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> Back to library
        </button>
      </div>

      <div className="personality-edit-mode__grid">
        <div className="personality-edit-mode__fields">
          <h3 id="personality-edit-heading">Edit {personality.name || 'personality'}</h3>
          <p className="personality-note">Review and save your AI settings to apply these changes.</p>
          {personality.legacy_unstructured && (
            <p className="ai-boundary-note">This saved personality uses an older format. Describe its voice below to update it.</p>
          )}

          <div className="personality-simple-fields">
            <label>
              <span>Name</span>
              <input
                autoFocus
                className="form-control"
                maxLength={48}
                value={personality.name}
                onChange={event => onChange({ name: event.target.value })}
              />
            </label>
            <label>
              <span>Reply length</span>
              <select className="form-control" value={profile.facets.brevity} onChange={event => updateFacet('brevity', event.target.value)}>
                <option value="balanced">Balanced</option>
                <option value="ultra_terse">Short & direct</option>
              </select>
            </label>
            <label className="personality-description">
              <span>Personality description</span>
              <textarea
                className="form-control"
                rows={3}
                maxLength={PROFILE_TEXT_MAX}
                value={profile.role}
                onChange={event => updateProfile({ role: event.target.value })}
                placeholder="A friendly space mechanic who explains things plainly and occasionally compares problems to broken engines."
                aria-describedby={fieldId('role-count')}
              />
              <small id={fieldId('role-count')}>Describe how it sounds. {profile.role.length}/{PROFILE_TEXT_MAX}</small>
            </label>
          </div>

          <h4 className="personality-group-heading">Character</h4>
          <div className="personality-character-fields">
            {CHARACTER_FIELDS.map(field => (
              <label key={field.key}>
                <span>{field.label}</span>
                <textarea
                  className="form-control"
                  rows={3}
                  maxLength={PROFILE_TEXT_MAX}
                  value={profile[field.key]}
                  placeholder={field.placeholder}
                  onChange={event => updateProfile({ [field.key]: event.target.value })}
                  aria-describedby={fieldId(`${field.key}-count`)}
                />
                <small id={fieldId(`${field.key}-count`)}>{profile[field.key].length}/{PROFILE_TEXT_MAX}</small>
              </label>
            ))}
          </div>

          <h4 className="personality-group-heading">Style</h4>
          <div className="ai-facet-grid personality-facet-grid">
            {(Object.entries(TRAIT_CATEGORY_OPTIONS) as [TraitCategory, typeof TRAIT_CATEGORY_OPTIONS[TraitCategory]][])
              .filter(([category]) => category !== 'brevity')
              .map(([category, definition]) => (
                <label key={category}>
                  <span>{CATEGORY_LABELS[category]}</span>
                  <select className="form-control" value={profile.facets[category]} onChange={event => updateFacet(category, event.target.value)}>
                    {definition.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
              ))}
          </div>

          <h4 className="personality-group-heading">Speech</h4>
          <div className="personality-character-fields">
            {SPEECH_FIELDS.map(field => (
              <label key={field.key}>
                <span>{field.label}</span>
                <input
                  className="form-control"
                  value={profile[field.key].join(', ')}
                  onChange={event => updateProfile({ [field.key]: event.target.value.split(',').map(item => item.trim()) })}
                  placeholder="Separate with commas; used sparingly"
                />
              </label>
            ))}
          </div>

          <button className="btn personality-remove" type="button" onClick={onRemove} disabled={removalBlocked}>
            Remove this personality
          </button>
          {removalBlocked && (
            <p className="personality-note">A member is using this personality right now. You can remove it after their time runs out.</p>
          )}
        </div>

        <div className="personality-edit-mode__preview">{preview}</div>
      </div>
    </section>
  );
};
