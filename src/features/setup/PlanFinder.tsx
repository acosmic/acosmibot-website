import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { PremiumTierIcon, PREMIUM_TIER_LABELS } from '@/components/ui/PremiumTierIcon';
import { aiChoice, planFor, planQuestions, type Answers } from './planQuestions';
import type { Task } from './tasks';

function explanation(answers: Answers) {
  switch (planFor(answers)) {
    case 'max': return 'Max includes every AI feature and the highest usage limits.';
    case 'pro': return answers.ai === aiChoice.personality
      ? 'Pro adds AI memory, custom personalities and ambient replies.'
      : 'Pro lets you follow up to three X accounts.';
    case 'plus':
      if (answers.ai === aiChoice.emotes) return 'Plus lets you create custom server emotes using your monthly image allowance.';
      if ((answers.roles ?? 0) > 1) return 'Plus runs up to 10 role messages together. Free lets you switch between them one at a time.';
      if ((answers.embeds ?? 0) > 5) return 'Plus supports 100 active embeds. Free supports five.';
      if ((answers.commands ?? 0) > 1) return 'Plus supports up to 25 active custom commands.';
      if ((answers.creators ?? 0) > 1) return 'Plus tracks up to five creators on each streaming platform.';
      if (answers.accounts) return 'Plus adds post alerts for one X account.';
      return 'Plus includes server analytics, scheduled recaps and server branding.';
    case 'free': return 'Your choices fit within the free limits. You can upgrade later if your server grows.';
  }
}

export function PlanFinder({ task, capacity = 0 }: { task?: Task; capacity?: number }) {
  const { steps, initial } = planQuestions(task, capacity);
  const [answers, setAnswers] = useState(initial);
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = steps[index];
  const tier = planFor(answers);
  const hasRequest = Object.keys(initial).length > 0;
  const name = PREMIUM_TIER_LABELS[tier];
  const current = step && answers[step.field];
  const selected = step?.options.find(option => current !== undefined && option.value >= current);

  useEffect(() => {
    if (dialog.current?.open) {
      dialog.current.scrollTop = 0;
      heading.current?.focus({ preventScroll: true });
    }
  }, [index]);

  function showPlan() {
    dialog.current?.close();
    const card = document.getElementById(`plan-${tier}`);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'start' });
  }

  return (
    <div className="plan-finder" id="plan-finder">
      <button className="plan-finder__launch" type="button" aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          heading.current?.focus();
        }}>
        <Compass size={20} aria-hidden />
        Which plan fits my server?
        <ArrowRight size={18} aria-hidden />
      </button>
      {!step && <p>Your match is {name}. Reopen to review your answers.</p>}
      {step && index > 0 && <p>Resume at question {index + 1} of {steps.length}</p>}
      {index === 0 && hasRequest && <p>{explanation(initial)}</p>}

      <dialog ref={dialog} className="pricing-dialog plan-finder__dialog" aria-labelledby="finder-title"
        aria-describedby="finder-hint">
        <div className="plan-finder__top">
          <span id="finder-step">{step ? `Question ${index + 1} of ${steps.length}` : 'Your plan match'}</span>
          <button className="pricing-dialog__close" type="button" aria-label="Close plan finder"
            onClick={() => dialog.current?.close()}><X aria-hidden /></button>
        </div>
        <progress max={steps.length} value={index} aria-label="Questions completed" />
        {!step && <PremiumTierIcon tier={tier} size={56} />}
        <h2 id="finder-title" ref={heading} aria-describedby="finder-step finder-hint" tabIndex={-1}>{step ? step.title : `${name} fits your server`}</h2>
        <p id="finder-hint">
          {index === 0 && capacity > 0 && `You requested ${capacity}. `}
          {step ? step.hint : explanation(answers)}
        </p>
        {step ? (
          <div key={step.field} className="plan-finder__choices" data-field={step.field} role="group" aria-labelledby="finder-title">
            {step.options.map(option => (
              <button key={option.value} type="button" aria-pressed={option === selected}
                onClick={() => {
                  setAnswers({ ...answers, [step.field]: option.value });
                  setIndex(index + 1);
                }}>
                {option.label}
              </button>
            ))}
          </div>
        ) : (
          <button className="plan-finder__view" type="button" onClick={showPlan}>
            View {name} plan <ArrowRight size={18} aria-hidden />
          </button>
        )}
        {index > 0 && <div className="plan-finder__nav">
          <button type="button" onClick={() => setIndex(index - 1)}><ArrowLeft size={16} aria-hidden /> Back</button>
          {!step && <button type="button" onClick={() => { setAnswers(initial); setIndex(0); }}>Start over</button>}
        </div>}
      </dialog>
    </div>
  );
}
