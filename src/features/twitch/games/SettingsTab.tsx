/** Per-game settings (§12.5 Settings: `games`), one expandable row per game. The page owns saving. */
import React, { useEffect, useState } from 'react';
import { DurationInput, ExpandList, ExpandRow, Field, FormGrid, NumberField, Panel, Rows, Switch } from '../shared/ui';
import {
  EMOTE_RE, GAME_LIMITS, RULES, SLOT_SYMBOLS, linesOf, listText,
  type GameCommon, type GamesSettings,
} from './model';

interface Props {
  form: GamesSettings;
  disabled: boolean;
  currency: string;
  onChange: (patch: Partial<GamesSettings>) => void;
  /** Problems the server reported, by field path (`games.slots.symbols.bell`). */
  issues: Record<string, string[]>;
}

/**
 * A list typed one item per line. The typed text is kept as it is while editing: rebuilding it from the
 * cleaned list on every key would eat the space or the new line that was just typed.
 */
const LinesField: React.FC<{
  label: string; help: string; error?: string; rows: number; items: string[]; disabled: boolean; onItems: (items: string[]) => void;
}> = ({ label, help, error, rows, items, disabled, onItems }) => {
  const saved = listText(items);
  const [text, setText] = useState(saved);
  useEffect(() => { setText((current) => (listText(linesOf(current)) === saved ? current : saved)); }, [saved]);
  return (
    <Field label={label} help={help} error={error} wide>
      {(control) => (
        <textarea {...control} className="form-control" rows={rows} value={text} disabled={disabled} onBlur={() => setText(saved)}
          onChange={(event) => { setText(event.target.value); onItems(linesOf(event.target.value)); }} />
      )}
    </Field>
  );
};

export const SettingsTab: React.FC<Props> = ({ form, disabled, currency, onChange, issues }) => {
  const err = (path: string) => issues[`games.${path}`]?.[0];
  const bets = <K extends 'gamble' | 'roulette' | 'slots' | 'duel' | 'heist'>(key: K) => {
    const game = form[key] as GameCommon;
    const patch = (next: Partial<GameCommon>) => onChange({ [key]: { ...form[key], ...next } } as Partial<GamesSettings>);
    return (
      <>
        <NumberField label="Smallest bet" unit={currency} value={game.min_bet} min={1} max={1_000_000_000}
          disabled={disabled} error={err(`${key}.min_bet`)} onChange={(min_bet) => patch({ min_bet })} />
        <NumberField label="Largest bet" unit={currency} value={game.max_bet} min={1} max={1_000_000_000}
          disabled={disabled} error={err(`${key}.max_bet`)} onChange={(max_bet) => patch({ max_bet })} />
        <Switch label="Allow all-in bets" description="Viewers can bet “all” or 100% of their balance." checked={game.allow_all_in}
          disabled={disabled} onChange={(allow_all_in) => patch({ allow_all_in })} />
      </>
    );
  };
  const set = <K extends keyof GamesSettings>(key: K, next: Partial<GamesSettings[K]>) =>
    onChange({ [key]: { ...form[key], ...next } } as Partial<GamesSettings>);

  const seconds = (label: string, value: number, min: number, max: number, onValue: (value: number) => void) => (
    <NumberField label={label} unit="seconds" min={min} max={max} value={value} disabled={disabled}
      onChange={(next) => onValue(Math.min(max, Math.max(min, Math.round(next))))} />
  );
  const row = (key: keyof GamesSettings, title: string, summary: string, body: React.ReactNode, below?: React.ReactNode) => {
    const { enabled } = form[key] as { enabled: boolean };
    return (
      <ExpandRow
        title={title} description={RULES[key]} summary={enabled ? summary : undefined}
        forceOpen={Object.keys(issues).some((path) => path.startsWith(`games.${key}.`))}
        toggle={{ checked: enabled, disabled, onChange: (next) => set(key, { enabled: next } as Partial<GamesSettings[typeof key]>) }}
      >
        <Rows>{body}</Rows>
        {below}
      </ExpandRow>
    );
  };
  const amount = (value: number) => `${value.toLocaleString()} ${currency}`;

  return (
    <Panel flush title="Which games viewers can play" description="Open a game to change its limits. Changes apply to the next round.">
      <ExpandList>
        {row('gamble', 'Gamble', `${form.gamble.win_chance_percent}% to win`, (
          <>
            <NumberField label="Chance to win" unit="%" help="At the default 48%, the house keeps 4% of every bet."
              value={form.gamble.win_chance_percent} min={1} max={95} disabled={disabled}
              error={err('gamble.win_chance_percent')} onChange={(win_chance_percent) => set('gamble', { win_chance_percent })} />
            {bets('gamble')}
          </>
        ))}
        {row('roulette', 'Roulette', `Up to ${amount(form.roulette.max_bet)}`, bets('roulette'))}
        {row('slots', 'Slots', `Up to ${amount(form.slots.max_bet)}`, bets('slots'), (
          <fieldset className="tw-games-symbols">
            <legend className="tw-subhead">Symbols</legend>
            <p className="tw-muted tw-note">An emoji or the name of an emote for each symbol on the reels.</p>
            <FormGrid>
              {SLOT_SYMBOLS.map((name) => (
                <Field key={name} label={name[0].toUpperCase() + name.slice(1)} error={err(`slots.symbols.${name}`)}>
                  {(control) => (
                    <input {...control} className="form-control" maxLength={25} value={form.slots.symbols?.[name] ?? ''}
                      disabled={disabled}
                      onChange={(event) => set('slots', { symbols: { ...form.slots.symbols, [name]: event.target.value } })} />
                  )}
                </Field>
              ))}
            </FormGrid>
          </fieldset>
        ))}
        {row('duel', 'Duel', `Up to ${amount(form.duel.max_bet)}`, (
          <>
            {seconds('Time to accept', form.duel.accept_seconds, 10, 600, (accept_seconds) => set('duel', { accept_seconds }))}
            <NumberField label="Fee" unit="%" help="Taken from the winner's payout. 0 means the winner takes both bets."
              value={form.duel.fee_percent} min={0} max={20} disabled={disabled} error={err('duel.fee_percent')}
              onChange={(fee_percent) => set('duel', { fee_percent })} />
            {bets('duel')}
          </>
        ))}
        {row('heist', 'Heist', form.heist.min_players > 1 ? `From ${form.heist.min_players} players` : 'Anyone can start', (
          <>
            {seconds('Time to join', form.heist.lobby_seconds, 30, 600, (lobby_seconds) => set('heist', { lobby_seconds }))}
            <NumberField label="Fewest players" help="With fewer, everyone gets their bet back."
              value={form.heist.min_players} min={1} max={100} disabled={disabled} error={err('heist.min_players')}
              onChange={(min_players) => set('heist', { min_players })} />
            <DurationInput label="Wait between heists" seconds={form.heist.cooldown_s} min={0} max={7200} units={['s', 'm']}
              disabled={disabled} onChange={(cooldown_s) => set('heist', { cooldown_s })} />
            {bets('heist')}
          </>
        ))}
        {row('raffle', 'Raffle', `${amount(form.raffle.default_amount)} by default`, (
          <>
            <NumberField label="Usual prize" unit={currency} value={form.raffle.default_amount} min={1} max={10_000_000}
              disabled={disabled} error={err('raffle.default_amount')} onChange={(default_amount) => set('raffle', { default_amount })} />
            <NumberField label="Largest prize" unit={currency} value={form.raffle.max_amount} min={1} max={1_000_000_000}
              disabled={disabled} error={err('raffle.max_amount')} onChange={(max_amount) => set('raffle', { max_amount })} />
            {seconds('Usual length', form.raffle.default_duration_s, 10, 600, (default_duration_s) => set('raffle', { default_duration_s }))}
            <NumberField label="Most winners" value={form.raffle.max_winners} min={1} max={100} disabled={disabled}
              error={err('raffle.max_winners')} onChange={(max_winners) => set('raffle', { max_winners })} />
            <NumberField label="Subscriber luck" unit="times" help="1 gives everyone the same chance. 2 makes a subscriber twice as likely to win."
              value={form.raffle.subscriber_luck} min={1} max={10} step={0.5} disabled={disabled} error={err('raffle.subscriber_luck')}
              onChange={(subscriber_luck) => set('raffle', { subscriber_luck })} />
          </>
        ))}
        {row('eightball', '8-ball', `${form.eightball.answers.length} answers`, (
          <LinesField label="Answers" rows={8} items={form.eightball.answers} disabled={disabled} error={err('eightball.answers')}
            help={`One per line, up to ${GAME_LIMITS.eightballAnswersMax} answers of ${GAME_LIMITS.eightballAnswerMax} characters.`}
            onItems={(answers) => set('eightball', { answers })} />
        ))}
        {row('trivia', 'Trivia', `${amount(form.trivia.reward)} to win`, (
          <>
            <NumberField label="Reward" unit={currency} value={form.trivia.reward} min={0} max={1_000_000} disabled={disabled}
              error={err('trivia.reward')} onChange={(reward) => set('trivia', { reward })} />
            {seconds('Time to answer', form.trivia.answer_seconds, 10, 300, (answer_seconds) => set('trivia', { answer_seconds }))}
            <NumberField label="Ask by itself every" unit="minutes" help="Only while live. 0 means only when a moderator starts a question."
              value={form.trivia.auto_interval_minutes} min={0} max={240} disabled={disabled}
              error={err('trivia.auto_interval_minutes')} onChange={(auto_interval_minutes) => set('trivia', { auto_interval_minutes })} />
            <Switch label="Forgive one typo" description="For answers of six or more characters, one wrong, missing or extra letter still counts."
              checked={form.trivia.fuzzy} disabled={disabled} onChange={(fuzzy) => set('trivia', { fuzzy })} />
          </>
        ))}
        {row('bingo', 'Bingo', `${amount(form.bingo.reward)} to win`, (
          <>
            <NumberField label="Reward" unit={currency} value={form.bingo.reward} min={0} max={1_000_000} disabled={disabled}
              error={err('bingo.reward')} onChange={(reward) => set('bingo', { reward })} />
            <DurationInput label="Round length" seconds={form.bingo.duration_s} min={30} max={1800} units={['s', 'm']}
              disabled={disabled} onChange={(duration_s) => set('bingo', { duration_s })} />
            <DurationInput label="Give a hint every" seconds={form.bingo.hint_interval_s} min={0} max={600} units={['s', 'm']}
              disabled={disabled} help="First the first letter, then the length. 0 turns hints off."
              onChange={(hint_interval_s) => set('bingo', { hint_interval_s })} />
            <Switch label="Use channel emotes when the list is empty" checked={form.bingo.use_channel_emotes}
              disabled={disabled} onChange={(use_channel_emotes) => set('bingo', { use_channel_emotes })} />
            <LinesField label="Emotes" rows={4} items={form.bingo.emotes} disabled={disabled}
              error={err('bingo.emotes') ?? (form.bingo.emotes.some((e) => !EMOTE_RE.test(e)) ? 'Each emote is one word.' : undefined)}
              help={`One per line, up to ${GAME_LIMITS.emotesMax}.`} onItems={(emotes) => set('bingo', { emotes })} />
          </>
        ))}
        {row('contests', 'Betting contests', `Up to ${amount(form.contests.max_bet)}`, (
          <>
            <NumberField label="Smallest bet" unit={currency} value={form.contests.min_bet} min={1} max={1_000_000_000}
              disabled={disabled} error={err('contests.min_bet')} onChange={(min_bet) => set('contests', { min_bet })} />
            <NumberField label="Largest bet" unit={currency} value={form.contests.max_bet} min={1} max={1_000_000_000}
              disabled={disabled} error={err('contests.max_bet')} onChange={(max_bet) => set('contests', { max_bet })} />
            <NumberField label="Most options" value={form.contests.max_options} min={2} max={10} disabled={disabled}
              error={err('contests.max_options')} onChange={(max_options) => set('contests', { max_options })} />
          </>
        ))}
      </ExpandList>
    </Panel>
  );
};
