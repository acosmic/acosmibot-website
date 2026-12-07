// "Try it": the samples a live preview can restyle and plain messages for its
// failures. Pure (type-only imports) so `node --test` can load it directly.
import type { PersonalityPreviewRequest, PersonalityPreviewSample } from '@/api/config';
import type { AiPersonality } from './useAiConfig';

/** Must mirror PREVIEW_SAMPLES in acosmibot-core ai/personality_preview.py. */
export const PREVIEW_SAMPLES: ReadonlyArray<{ id: PersonalityPreviewSample; label: string; question: string }> = [
  { id: 'match', label: 'After a lost match', question: 'Why did we lose that match?' },
  { id: 'howto', label: 'A how-to question', question: 'How do I check my level?' },
  { id: 'greeting', label: 'A quick hello', question: 'Hey, anyone around?' },
];

export const sampleQuestion = (id: PersonalityPreviewSample) =>
  PREVIEW_SAMPLES.find(sample => sample.id === id)?.question ?? '';

/** The request body for one sample of `personality` (saved or an unsaved draft). */
export function previewRequest(
  personality: Pick<AiPersonality, 'name' | 'profile'>,
  intensity: number,
  sample: PersonalityPreviewSample,
): PersonalityPreviewRequest {
  return {
    personality: { name: personality.name.trim(), profile: personality.profile },
    intensity: Math.min(Math.max(Math.trunc(intensity) || 1, 1), 5),
    sample,
  };
}

const FALLBACK_MESSAGES: Record<number, string> = {
  403: 'Live samples need a Pro or Max plan.',
  429: 'That is a lot of samples for one hour. Wait a little, then try again.',
  503: 'Acosmibot can’t be reached right now. Try again in a minute.',
  504: 'The sample took too long to arrive. Try again.',
};

/**
 * A plain sentence for a failed preview. The API's own `message` wins; the
 * client turns a body without one into "API error <status>", which is replaced
 * with a friendly line for that status.
 */
export function previewErrorMessage(error: unknown): string {
  const status = typeof (error as { status?: unknown })?.status === 'number' ? (error as { status: number }).status : null;
  const message = error instanceof Error ? error.message.trim() : '';
  if (message && !/^API error \d+$/.test(message) && message !== 'Failed to fetch') return message;
  return (status !== null && FALLBACK_MESSAGES[status]) || 'Could not get a sample. Try again.';
}
