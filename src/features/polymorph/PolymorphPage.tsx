import { SavedSettings } from '@/features/setup/SavedSettings';
import { Guide, step, toggle } from '@/features/setup/Guide';
import React from 'react';
import { useParams } from 'react-router-dom';
import { LoadingSpinner, NumberInput, LoadFailed } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { PolymorphConfig } from '@/types/features';
import { usePolymorphConfig } from './usePolymorphConfig';

export const PolymorphPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { data, isLoading, save, isSaving } = usePolymorphConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<PolymorphConfig>(data);

  if (isLoading) return <LoadingSpinner />;
  if (!form || !data) return <LoadFailed title="Polymorph settings didn't load" />;

  const updateNumber = (field: 'cost' | 'duration_minutes', value: number) =>
    setForm({ [field]: Math.trunc(value) });

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Polymorph</h1>
        <p>Let members spend Acosmicoins to temporarily rename someone.</p>
      </div>

      <Guide
        onDiscard={resetForm}
        review={review}
        name="Temporary nicknames"
        summary={data.allow_ai_random_names ? 'Typed or AI-generated names' : 'Typed names only'}
        overview={<SavedSettings items={[
          ['Cost per rename', data.cost.toLocaleString() + ' coins'],
          ['Duration', data.duration_minutes + ' min'],
          ['AI-generated names', data.allow_ai_random_names],
        ]} />}
        finish="Save settings"
        busy={isSaving}
        unchanged={!isDirty}
        onApply={() =>
          save({
            ...form,
            cost: Math.max(0, Math.floor(form.cost || 0)),
            duration_minutes: Math.max(1, Math.floor(form.duration_minutes || 1)),
            mode: form.allow_ai_random_names ? 'ai_random' : 'manual',
          })
        }
        state={data.enabled ? 'On' : 'Off'}
        steps={[
          toggle(
            'Allow nickname changes (Polymorph)?',
            'Only successful changes cost coins. Acosmibot needs Manage Nicknames.',
            form.enabled,
            (enabled) => setForm({ enabled }),
          ),
          step(
            'What should a rename cost?',
            'Use the server currency.',
            form.cost + ' coins',
            <NumberInput value={form.cost} min={0} onValueChange={(v) => updateNumber('cost', v)} />,
          ),
          step(
            'When should names be changed back?',
            'Choose the duration in minutes.',
            form.duration_minutes + ' min',
            <NumberInput
              value={form.duration_minutes}
              min={1}
              onValueChange={(v) => updateNumber('duration_minutes', v)}
            />,
          ),
          toggle(
            'Allow AI-generated names?',
            'If the name is blank, AI can suggest one using recent chat.',
            form.allow_ai_random_names,
            (allow_ai_random_names) => setForm({ allow_ai_random_names }),
            'Allow AI',
            'Typed names only',
          ),
        ]}
      />
    </div>
  );
};
