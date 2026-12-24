/**
 * Live controls (§12.5.9): start a raffle, trivia question, bingo or contest, and manage what is
 * running. Everything here is an action the bot carries out; the page never moves points itself.
 */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui';
import { showToast } from '@/utils/toast';
import {
  Amount,
  EmptyState,
  Field,
  FormGrid,
  Panel,
  StatusChip,
  formatNumber,
  isTwitchApiError,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useChannelMutation,
} from '../shared/ui';
import { gamesApi } from './api';
import './games.css';
import {
  EMPTY_CONTEST_DRAFT, GAME_LABELS, GAME_LIMITS, STATUS_LABELS, bingoRequest, contestOptions, contestRequest,
  describeActionFailure, describeStakes, isActiveRound, raffleRequest, roundTitle, triviaRequest,
  type ActionRequest, type GameRound, type GamesSettings,
} from './model';

interface Props { channelId: string; settings: GamesSettings; currency: string }

type Pending =
  | { kind: 'cancel'; round: GameRound }
  | { kind: 'refund'; round: GameRound }
  | { kind: 'resolve'; round: GameRound; option: number }
  | null;

export const LiveTab: React.FC<Props> = ({ channelId, settings, currency }) => {
  const [raffle, setRaffle] = useState({ amount: String(settings.raffle.default_amount), seconds: String(settings.raffle.default_duration_s), winners: '1' });
  const [questionId, setQuestionId] = useState('');
  const [reward, setReward] = useState('');
  const [contest, setContest] = useState(EMPTY_CONTEST_DRAFT);
  const [problem, setProblem] = useState<{ game: string; text: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [resolveChoice, setResolveChoice] = useState<Record<number, number>>({});

  const rounds = useQuery({
    queryKey: tk(channelId, 'games', 'active'),
    queryFn: () => gamesApi.rounds(channelId, ''),
    retry: twitchRetry,
    refetchInterval: 5_000,
  });
  const questions = useQuery({
    queryKey: tk(channelId, 'games', 'questions'),
    queryFn: () => gamesApi.questions(channelId),
    retry: twitchRetry,
  });
  const active = (rounds.data?.items ?? []).filter(isActiveRound);

  const act = useChannelMutation({
    mutationFn: (request: ActionRequest) => gamesApi.act(channelId, request),
    invalidate: [tk(channelId, 'games', 'active'), tk(channelId, 'games', 'rounds')],
    errorMessage: false,
    onSuccess: () => { setPending(null); setProblem(null); },
    onError: (error) => {
      setPending(null);
      const code = isTwitchApiError(error) ? error.code : undefined;
      showToast(describeActionFailure(code, twitchErrorMessage(error, 'The bot could not do that.')), 'error');
    },
  });

  const run = (game: string, request: ActionRequest | string, success: string, done?: () => void) => {
    if (typeof request === 'string') { setProblem({ game, text: request }); return; }
    setProblem(null);
    act.mutate(request, { onSuccess: () => { showToast(success, 'success'); done?.(); } });
  };

  const maxOptions = Math.min(settings.contests.max_options, GAME_LIMITS.contestOptionsMax);
  const enabledQuestions = (questions.data?.items ?? []).filter((q) => q.enabled);
  // A question that was deleted or turned off since it was picked falls back to a random one.
  const question = enabledQuestions.some((q) => String(q.id) === questionId) ? questionId : '';
  const issue = (game: string) => (problem?.game === game ? <p className="tw-field__error" role="alert">{problem.text}</p> : null);
  const heading = (title: string, enabled: boolean, text: React.ReactNode) => (
    <>
      <h3 className="tw-subhead tw-games-heading">{title}{!enabled && <StatusChip tone="neutral">Off</StatusChip>}</h3>
      <p className="tw-muted tw-note">{enabled ? text : 'Turn it on in the Settings tab first.'}</p>
    </>
  );

  return (
    <div className="tw-stack">
      <Panel title="Running now" tone={active.length > 0 ? 'live' : 'default'}>
        {rounds.isPending ? <p className="tw-muted">Loading…</p> : rounds.isLoadingError ? (
          <p className="tw-field__error" role="alert">The running rounds did not load. {twitchErrorMessage(rounds.error)}</p>
        ) : active.length === 0 ? (
          <EmptyState title="Nothing is running" description="Start a game below, or viewers can start a duel or a heist from chat." />
        ) : active.map((round) => {
          const options = contestOptions(round);
          const choice = resolveChoice[round.id] ?? 1;
          return (
            <div key={round.id} className="tw-block">
              <h3 className="tw-subhead tw-games-heading">
                {GAME_LABELS[round.game]}: {roundTitle(round)}
                <StatusChip tone="active">{STATUS_LABELS[round.status]}</StatusChip>
              </h3>
              <p className="tw-muted tw-note">{describeStakes(round, currency)}</p>
              <div className="tw-toolbar">
                {round.game === 'contest' && (
                  <>
                    <Field label="Winning option">
                      {(control) => (
                        <select {...control} className="form-select" value={choice}
                          onChange={(event) => setResolveChoice({ ...resolveChoice, [round.id]: Number(event.target.value) })}>
                          {options.map((label, index) => <option key={index} value={index + 1}>{index + 1}. {label}</option>)}
                        </select>
                      )}
                    </Field>
                    <button type="button" className="btn primary" disabled={act.isPending}
                      onClick={() => setPending({ kind: 'resolve', round, option: choice })}>
                      Pay out winners
                    </button>
                    {round.status === 'open' && (
                      <button type="button" className="btn" disabled={act.isPending}
                        onClick={() => run('round', { action: 'contest_close', params: { round_id: round.id } }, 'Betting closed')}>
                        Close betting
                      </button>
                    )}
                    <button type="button" className="btn" disabled={act.isPending} onClick={() => setPending({ kind: 'refund', round })}>
                      Refund all bets
                    </button>
                  </>
                )}
                {round.game !== 'contest' && (
                  <button type="button" className="btn" disabled={act.isPending} onClick={() => setPending({ kind: 'cancel', round })}>
                    Cancel round
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {issue('round')}
      </Panel>

      <Panel title="Start a game">
        <div className="tw-block">
          {heading('Raffle', settings.raffle.enabled, `Viewers type !join to enter. Winners get the prize as new ${currency}.`)}
          <div className="tw-toolbar">
            <Field label="Prize">
              {(control) => (
                <Amount {...control} unit={currency} min={1} max={settings.raffle.max_amount} disabled={!settings.raffle.enabled}
                  value={raffle.amount === '' ? null : Number(raffle.amount)} onEmpty={() => setRaffle({ ...raffle, amount: '' })}
                  onChange={(value) => setRaffle({ ...raffle, amount: String(value) })} />
              )}
            </Field>
            <Field label="Length">
              {(control) => (
                <Amount {...control} unit="seconds" min={10} max={600} disabled={!settings.raffle.enabled}
                  value={raffle.seconds === '' ? null : Number(raffle.seconds)} onEmpty={() => setRaffle({ ...raffle, seconds: '' })}
                  onChange={(value) => setRaffle({ ...raffle, seconds: String(value) })} />
              )}
            </Field>
            <Field label="Winners">
              {(control) => (
                <Amount {...control} min={1} max={settings.raffle.max_winners} disabled={!settings.raffle.enabled}
                  value={raffle.winners === '' ? null : Number(raffle.winners)} onEmpty={() => setRaffle({ ...raffle, winners: '' })}
                  onChange={(value) => setRaffle({ ...raffle, winners: String(value) })} />
              )}
            </Field>
            <button type="button" className="btn tw-push" disabled={act.isPending || !settings.raffle.enabled}
              onClick={() => run('raffle', raffleRequest(raffle, { maxAmount: settings.raffle.max_amount, maxWinners: settings.raffle.max_winners }), 'Raffle started')}>
              Start raffle
            </button>
          </div>
          {issue('raffle')}
        </div>

        <div className="tw-block">
          {heading('Trivia', settings.trivia.enabled, questions.isSuccess && enabledQuestions.length === 0
            ? 'There are no questions to ask yet. Add some in the Trivia questions tab.'
            : `The first correct answer in chat wins ${formatNumber(settings.trivia.reward)} ${currency}.`)}
          <div className="tw-toolbar">
            <Field label="Question" className="tw-games-question">
              {(control) => (
                <select {...control} className="form-select" value={question} disabled={!settings.trivia.enabled}
                  onChange={(event) => setQuestionId(event.target.value)}>
                  <option value="">Random, not asked lately</option>
                  {enabledQuestions.map((q) => <option key={q.id} value={q.id}>{q.question.slice(0, 80)}</option>)}
                </select>
              )}
            </Field>
            <button type="button" className="btn tw-push"
              disabled={act.isPending || !settings.trivia.enabled || (questions.isSuccess && enabledQuestions.length === 0)}
              onClick={() => run('trivia', triviaRequest(question), 'Question asked')}>
              Ask question
            </button>
          </div>
          {issue('trivia')}
        </div>

        <div className="tw-block">
          {heading('Bingo', settings.bingo.enabled, 'Hides one emote. The first message with it wins.')}
          <div className="tw-toolbar">
            <Field label="Reward">
              {(control) => (
                <Amount {...control} unit={currency} min={0} max={1_000_000} placeholder={String(settings.bingo.reward)} disabled={!settings.bingo.enabled}
                  value={reward === '' ? null : Number(reward)} onEmpty={() => setReward('')} onChange={(value) => setReward(String(value))} />
              )}
            </Field>
            <button type="button" className="btn tw-push" disabled={act.isPending || !settings.bingo.enabled}
              onClick={() => run('bingo', bingoRequest(reward), 'Bingo started')}>
              Start bingo
            </button>
          </div>
          {issue('bingo')}
        </div>

        <div className="tw-block">
          {heading('Betting contest', settings.contests.enabled, 'Viewers bet with !bet <number> <amount>. You pick the winning option and the winners share all the bets.')}
          <Field label="What are they betting on?">
            {(control) => (
              <input {...control} className="form-control" maxLength={GAME_LIMITS.contestTitleMax} value={contest.title} disabled={!settings.contests.enabled}
                onChange={(event) => setContest({ ...contest, title: event.target.value })} />
            )}
          </Field>
          <FormGrid>
            {contest.options.map((option, index) => (
              <Field key={index} label={`Option ${index + 1}`}>
                {(control) => (
                  <span className="tw-games-option">
                    <input {...control} className="form-control" maxLength={GAME_LIMITS.contestOptionMax} value={option} disabled={!settings.contests.enabled}
                      onChange={(event) => setContest({ ...contest, options: contest.options.map((o, i) => (i === index ? event.target.value : o)) })} />
                    {contest.options.length > 2 && (
                      <button type="button" className="btn tw-square" aria-label={`Remove option ${index + 1}`}
                        onClick={() => setContest({ ...contest, options: contest.options.filter((_, i) => i !== index) })}>
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                )}
              </Field>
            ))}
          </FormGrid>
          <div className="tw-toolbar">
            <button type="button" className="btn" disabled={!settings.contests.enabled || contest.options.length >= maxOptions}
              onClick={() => setContest({ ...contest, options: [...contest.options, ''] })}>
              <Plus size={16} aria-hidden="true" /> Add option
            </button>
            <button type="button" className="btn tw-push" disabled={act.isPending || !settings.contests.enabled}
              onClick={() => run('contest', contestRequest(contest, settings.contests.max_options), 'Contest opened', () => setContest(EMPTY_CONTEST_DRAFT))}>
              Open contest
            </button>
          </div>
          {issue('contest')}
        </div>
      </Panel>

      {pending && (
        <ConfirmDialog
          kicker={pending.kind === 'resolve' ? 'Pay out' : pending.kind === 'refund' ? 'Refund' : 'Cancel'}
          title={pending.kind === 'resolve' ? `Pay out “${contestOptions(pending.round)[pending.option - 1] ?? pending.option}”?`
            : pending.kind === 'refund' ? 'Refund every bet?' : `Cancel this ${GAME_LABELS[pending.round.game].toLowerCase()}?`}
          confirmLabel={pending.kind === 'resolve' ? 'Pay out' : pending.kind === 'refund' ? 'Refund all' : 'Cancel round'}
          pending={act.isPending}
          onConfirm={() => run('round',
            pending.kind === 'resolve' ? { action: 'contest_resolve', params: { round_id: pending.round.id, option: pending.option } }
              : pending.kind === 'refund' ? { action: 'contest_refund', params: { round_id: pending.round.id } }
                : { action: 'cancel_round', params: { round_id: pending.round.id } },
            pending.kind === 'resolve' ? 'Winners paid' : 'Every stake was returned')}
          onClose={() => setPending(null)}
        >
          {pending.kind === 'resolve'
            ? <p>The winners share every bet. This cannot be undone. If nobody bet on that option, every bet is returned instead.</p>
            : <p>Every stake held by this round goes back to the viewer who placed it, once.</p>}
        </ConfirmDialog>
      )}
    </div>
  );
};
