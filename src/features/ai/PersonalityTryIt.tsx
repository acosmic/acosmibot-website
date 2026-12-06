import React, { useId, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { PersonalityPreviewSample } from '@/api/config';
import { AiPersonality, usePersonalityPreview } from './useAiConfig';
import { PREVIEW_SAMPLES, previewErrorMessage, previewRequest, sampleQuestion } from './personalityPreview';

interface Sampled {
  /** The request as sent, to tell when later edits are not reflected. */
  key: string;
  sample: PersonalityPreviewSample;
  intensity: number;
  name: string;
  text: string;
}

interface PersonalityTryItProps {
  guildId: string;
  /** A built-in, a saved custom personality or an unsaved draft from the form. */
  personality: AiPersonality;
  intensity: number;
  /** Acosmibot's own voice: intensity does not apply. */
  isDefault: boolean;
}

/** A live sample from the real model, one request per click (Pro and Max). */
export const PersonalityTryIt: React.FC<PersonalityTryItProps> = ({ guildId, personality, intensity, isDefault }) => {
  const id = useId();
  const [sample, setSample] = useState<PersonalityPreviewSample>('match');
  const [result, setResult] = useState<Sampled | null>(null);
  const [error, setError] = useState('');
  const preview = usePersonalityPreview(guildId);

  const request = previewRequest(personality, intensity, sample);
  const requestKey = JSON.stringify(request);
  const nameMissing = request.personality.name.length === 0;

  const run = () => {
    if (preview.isPending || nameMissing) return;
    setError('');
    const sent = { ...request };
    preview.mutate(request, {
      onSuccess: text => setResult({ key: JSON.stringify(sent), sample: sent.sample, intensity: sent.intensity, name: sent.personality.name, text }),
      onError: failure => setError(previewErrorMessage(failure)),
    });
  };

  return (
    <section className="personality-tryit" aria-labelledby={`${id}-heading`}>
      <div className="personality-tryit__head">
        <h4 id={`${id}-heading`}><Sparkles size={16} aria-hidden="true" /> Try it</h4>
        <p className="personality-note">
          Ask the real model for a reply in this personality{isDefault ? '' : `, at intensity ${request.intensity}/5`}. Works before you save.
        </p>
      </div>
      <div className="personality-tryit__controls">
        <label htmlFor={`${id}-sample`}>
          <span>Sample</span>
          <select
            id={`${id}-sample`}
            className="form-control"
            value={sample}
            onChange={event => setSample(event.target.value as PersonalityPreviewSample)}
          >
            {PREVIEW_SAMPLES.map(item => <option key={item.id} value={item.id}>{item.label}: “{item.question}”</option>)}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          onClick={run}
          disabled={preview.isPending || nameMissing}
          aria-busy={preview.isPending}
        >
          {preview.isPending ? 'Writing a sample…' : 'Try it'}
        </button>
      </div>
      {nameMissing && <p className="personality-note">Give the personality a name first.</p>}

      <div aria-live="polite">
        {preview.isPending && <p className="personality-note">Asking Acosmibot. This can take a few seconds.</p>}
        {error && !preview.isPending && <p className="personality-tryit__error" role="alert">{error}</p>}
        {result && !preview.isPending && (
          <div className="personality-example personality-tryit__result">
            <span className="personality-example-label">
              <Sparkles size={16} aria-hidden="true" /> Live sample from the real model
              {!isDefault && <> · intensity {result.intensity}/5</>}
            </span>
            <p><strong>Member</strong>{sampleQuestion(result.sample)}</p>
            <p><strong>Acosmibot{!isDefault && ` · ${result.name}`}</strong>{result.text}</p>
            <small>
              Generated just now. Each try can come out a little differently.
              {result.key !== requestKey && ' Your changes since then are not in this sample; press Try it again.'}
            </small>
          </div>
        )}
      </div>
    </section>
  );
};
