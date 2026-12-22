import { TemplateField, TemplateInput, TemplateText } from '@/features/setup/TemplateField';
import { useSnapshotDirty } from '@/hooks/useSnapshotDirty';
import { Guide, step, choice, RoleNames } from '@/features/setup/Guide';
import { SavedFeaturePlan, SavedFeatureToggle } from '@/components/ui/SavedFeaturePlan';
import React, { useState, useRef } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useCommandEmojis, useCustomCommands, CustomCommand, CommandPayload, EmbedConfig } from './useCustomCommands';
import { EmojiPicker } from '@/features/slots/EmojiPicker';
import { EmojiDisplay } from '@/components/ui/EmojiDisplay';
import { useGuildEmojis } from '@/hooks/useGuildEmojis';
import { EmojiPickerField, LoadingSpinner, RoleMultiSelect } from '@/components/ui';
// Keep in sync with YO_EMOTES in the bot's CustomCommands cog.
const yoEmotes = [
  'acowave', 'acohandshake', 'acohappy', 'acoez', 'acohmm',
  'acolove', 'acothumbsup', 'acosalute', 'acolurk',
];

const prefixes = ['!', '.', '&', '$', '?'];

// ── helpers ──────────────────────────────────────────────────────────────────

function intToHex(n: number | null | undefined): string {
  if (n == null) return '#5865F2';
  return '#' + n.toString(16).padStart(6, '0');
}

function hexToInt(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

function embedPreview(cfg: EmbedConfig | null | undefined): string {
  return cfg?.title || cfg?.description || 'Rich Embed';
}

function CommandSummary({ command }: { command: CustomCommand }) {
  const timers = [
    command.auto_delete_input_seconds && 'command after ' + command.auto_delete_input_seconds + 's',
    command.auto_delete_output_seconds && 'reply after ' + command.auto_delete_output_seconds + 's',
  ].filter(Boolean);
  return (
    <>
      {command.description || 'No description yet'}
      {command.case_sensitive && <small className="d-block text-muted">Case sensitive</small>}
      {!!timers.length && <small className="d-block text-muted">Delete {timers.join(' · ')}</small>}
    </>
  );
}

const VARIABLES = ['{user}', '{server}', '{channel}', '{uses}'];
// Timers run in-memory in the bot and are lost on restart, so the cap is kept short.
const MAX_AUTO_DELETE_SECONDS = 300;

// ── form state ────────────────────────────────────────────────────────────────

interface FormState {
  command: string;
  prefix: string;
  case_sensitive: boolean;
  description: string;
  allowed_role_ids: string[];
  response_type: 'text' | 'embed' | 'reaction';
  reaction: string;
  response_text: string;
  // flattened embed fields for easier binding
  embed_title: string;
  embed_description: string;
  embed_color: string;
  embed_thumbnail: string;
  embed_image: string;
  embed_footer: string;
  auto_delete_input_seconds: string;
  auto_delete_output_seconds: string;
}

function emptyForm(): FormState {
  return {
    command: '',
    prefix: '!',
    case_sensitive: false,
    description: '',
    allowed_role_ids: [],
    response_type: 'text',
    reaction: '',
    response_text: '',
    embed_title: '',
    embed_description: '',
    embed_color: '#5865F2',
    embed_thumbnail: '',
    embed_image: '',
    embed_footer: '',
    auto_delete_input_seconds: '0',
    auto_delete_output_seconds: '0',
  };
}

function formFromCommand(cmd: CustomCommand): FormState {
  return {
    command: cmd.command,
    prefix: cmd.prefix,
    case_sensitive: cmd.case_sensitive ?? true,
    description: cmd.description ?? '',
    allowed_role_ids: cmd.allowed_role_ids ?? [],
    response_type: cmd.response_type,
    reaction: cmd.response_type === 'reaction' ? cmd.response_text ?? '' : '',
    response_text: cmd.response_type === 'text' ? cmd.response_text ?? '' : '',
    embed_title: cmd.embed_config?.title ?? '',
    embed_description: cmd.embed_config?.description ?? '',
    embed_color: intToHex(cmd.embed_config?.color),
    embed_thumbnail: cmd.embed_config?.thumbnail?.url ?? '',
    embed_image: cmd.embed_config?.image?.url ?? '',
    embed_footer: cmd.embed_config?.footer?.text ?? '',
    auto_delete_input_seconds: String(cmd.auto_delete_input_seconds ?? 0),
    auto_delete_output_seconds: String(cmd.auto_delete_output_seconds ?? 0),
  };
}

function buildPayload(form: FormState): CommandPayload {
  const base = {
    command: form.command.trim(),
    prefix: form.prefix,
    case_sensitive: form.case_sensitive,
    description: form.description.trim(),
    allowed_role_ids: form.allowed_role_ids,
    response_type: form.response_type,
    auto_delete_input_seconds: Number(form.auto_delete_input_seconds),
    auto_delete_output_seconds: Number(form.auto_delete_output_seconds),
  };
  if (form.response_type === 'reaction') {
    return { ...base, response_text: form.reaction, auto_delete_output_seconds: 0 };
  }
  if (form.response_type === 'text') {
    return { ...base, response_text: form.response_text };
  }
  const cfg: EmbedConfig = {
    title: form.embed_title.trim() || null,
    description: form.embed_description.trim() || null,
    color: hexToInt(form.embed_color),
  };
  if (form.embed_thumbnail.trim()) cfg.thumbnail = { url: form.embed_thumbnail.trim() };
  if (form.embed_image.trim()) cfg.image = { url: form.embed_image.trim() };
  if (form.embed_footer.trim()) cfg.footer = { text: form.embed_footer.trim() };
  return { ...base, embed_config: cfg };
}

// ── component ─────────────────────────────────────────────────────────────────

export const CustomCommandsPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const {
    yo, setYo, isChangingYo,
    commands,
    maxCommands,
    stats,
    setActive,
    isSelecting,
    isLoading,
    addCommand,
    isAdding,
    updateCommand,
    isUpdating,
    deleteCommand,
  } = useCustomCommands(guildId!);

  const [picking, setPicking] = useState(false);
  const emotes = useCommandEmojis(guildId!, picking);
  const { data: serverEmojis = [] } = useGuildEmojis(guildId!);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null); // null = create mode
  const [params] = useSearchParams();
  const [explicitForm, setShowForm] = useState<boolean>();
  const showForm = explicitForm ?? (params.get('setup') === '1' && !commands.length);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const dirty = useSnapshotDirty(JSON.stringify(form), showForm, showForm ? (editingId ?? 'new') : 'closed');
  if (isLoading) return <LoadingSpinner />;

  const isSaving = isAdding || isUpdating;
  const atLimit = commands.length >= maxCommands;
  const formVisible = showForm && (!!editingId || !atLimit);

  // ── form helpers ────────────────────────────────────────────────────────────

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setShowForm(true);
  };

  const openEdit = (cmd: CustomCommand) => {
    setEditingId(cmd.id);
    setForm(formFromCommand(cmd));
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
  };

  const set = (key: keyof FormState, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const setAllowedRoles = (allowedRoleIds: string[]) => {
    setForm((f) => ({ ...f, allowed_role_ids: allowedRoleIds }));
  };

  const accessLabel = (roleIds: string[] | undefined) => {
    if (!roleIds?.length) return 'Everyone';
    return <RoleNames ids={roleIds} />;
  };

  const insertVariable = (variable: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    const next = ta.value.substring(0, start) + variable + ta.value.substring(end);
    set('response_text', next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.selectionStart = ta.selectionEnd = start + variable.length;
    });
  };

  const validate = (): string | null => {
    if (!form.command.trim()) return 'Command name is required.';
    if (!/^[a-zA-Z0-9_-]+$/.test(form.command.trim()))
      return 'Command name can only contain letters, numbers, hyphens, and underscores.';
    if (!form.description.trim()) return 'Description is required.';
    if (form.description.trim().length > 100) return 'Description must be 100 characters or less.';
    if (form.response_type === 'reaction' && !form.reaction) return 'Choose a reaction emoji.';
    if (form.response_type === 'text' && !form.response_text.trim()) return 'Response text is required.';
    if (form.response_type === 'embed' && !form.embed_title.trim() && !form.embed_description.trim())
      return 'Embed must have at least a title or description.';
    for (const [label, value] of [
      ['Input auto-delete timer', form.auto_delete_input_seconds],
      ['Output auto-delete timer', form.auto_delete_output_seconds],
    ] as const) {
      if (!/^\d+$/.test(value)) return `${label} must be a whole number of seconds.`;
      const seconds = Number(value);
      if (seconds < 0 || seconds > MAX_AUTO_DELETE_SECONDS)
        return `${label} must be between 0 and ${MAX_AUTO_DELETE_SECONDS} seconds (5 minutes).`;
    }
    return null;
  };

  const handleSave = async () => {
    const payload = buildPayload(form);
    if (editingId) await updateCommand({ commandId: editingId, data: payload });
    else await addCommand(payload);
    closeForm();
  };
  // ── render ──────────────────────────────────────────────────────────────────

  return (
    <div className="feature-page">
      {/* Header */}
      <div className="page-header d-flex justify-content-between align-items-center mb-4">
        <div className="text-start">
          <h1>Custom Commands</h1>
          <p>Create server-specific commands and automated responses.</p>
        </div>
        <button className="btn primary py-2 px-4" onClick={openCreate} disabled={atLimit || formVisible}>
          Add Command
        </button>
      </div>

      {stats && (
        <SavedFeaturePlan
          task="custom-commands"
          guildId={guildId!}
          saved={commands.length}
          stats={stats}
          noun="commands"
        />
      )}

      {yo && (
        <section className="card mb-4 p-3" aria-label="Built-in Yo greeting">
          <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
            <h3 className="fs-5 mb-0">Yo <span className="badge bg-secondary">Free · Built in</span></h3>
            <SavedFeatureToggle name="Built-in Yo" active={yo.enabled && !yo.overridden}
              busy={isChangingYo || yo.overridden} full={false} onChange={() => setYo(!yo.enabled)} />
          </div>
          <p className="mb-0">Say <strong>Yo</strong> in any capitalization. Acosmibot picks one of these emotes at random.</p>
          <ul className="list-unstyled my-3" aria-label="Possible Yo reactions"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(9, minmax(0, 1fr))', gap: '2%', width: '100%', maxWidth: 514 }}>
            {yoEmotes.map(name => (
              <li key={name}>
                <img src={`/images/yo/${name}.png`} width={48} height={48} alt={`:${name}:`} title={`:${name}:`}
                  style={{ display: 'block', width: '100%', height: 'auto' }} />
              </li>
            ))}
          </ul>
          <small className="text-muted">Uses no command slots. {yo.overridden
            ? 'Paused while your server has a command named Yo.'
            : 'Saving your own command named Yo pauses this greeting.'}</small>
        </section>
      )}

      {/* Create / Edit form */}
      {formVisible && (
        <Guide
          startOpen
          auto={false}
          wide
          key={editingId ?? 'new'}
          name={editingId ? 'Edit command' : 'New command'}
          onDiscard={closeForm}
          onClose={() => {
            if (!dirty) closeForm();
          }}
          unchanged={!dirty}
          finish={editingId ? 'Update command' : 'Create command'}
          busy={isSaving}
          issue={validate()}
          onApply={handleSave}
          preview={
            <>
              {form.prefix}
              {form.command}
              <br />
              {form.response_type === 'reaction' ? <EmojiDisplay emoji={form.reaction} /> :
              <TemplateText variables={VARIABLES} value={form.response_type === 'text'
                ? form.response_text
                : form.embed_title + ' ' + form.embed_description} />}
            </>
          }
          note="Saving makes an active command available to eligible members. A command over the active limit stays paused."
          steps={[
            step(
              'What will members type?',
              'Use letters, numbers, hyphens or underscores in the command name.',
              form.prefix + form.command,
              <>
                {' '}
                <div className="command-trigger">
                  <label>Prefix
                    <select value={form.prefix} onChange={(e) => set('prefix', e.target.value)}>
                      <option value="">None</option>
                      {form.prefix && !prefixes.includes(form.prefix) && <option disabled value={form.prefix}>{form.prefix} (legacy)</option>}
                      {prefixes.map(prefix => <option key={prefix} value={prefix}>{prefix}</option>)}
                    </select>
                  </label>
                  <label><span className="required-label">Command name</span>
                    <input required type="text" value={form.command}
                      data-problem={!/^[a-zA-Z0-9_-]+$/.test(form.command.trim())}
                      onChange={(e) => set('command', e.target.value)} placeholder="rules" />
                  </label>
                </div>
                <div className="form-check form-switch my-3">
                  <input id="command-case" type="checkbox" role="switch" className="form-check-input"
                    checked={form.case_sensitive} aria-describedby="command-case-help"
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setForm(current => ({ ...current, case_sensitive: checked }));
                    }} />
                  <label className="form-check-label" htmlFor="command-case">Case sensitive</label>
                  <small id="command-case-help" className="d-block text-muted">
                    {form.case_sensitive ? 'Members must match the capitalization shown below.' : 'Any capitalization works.'}
                  </small>
                </div>
                {/* Live preview */}
                <div className="mb-3" style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                  Preview:{' '}
                  <span style={{ color: 'var(--primary-color)', fontWeight: 600 }}>
                    {form.prefix}
                    {form.command || 'command'}
                  </span>
                </div>
                <div className="mb-3">
                  <label className="form-label mb-2 d-block">Description</label>
                  <input
                    type="text"
                    className="form-control"
                    maxLength={100}
                    aria-label="Description" required data-problem={!form.description.trim()}
                    value={form.description}
                    onChange={(e) => set('description', e.target.value)}
                    placeholder="What this command does (shown in /customcommands)"
                  />
                  <div className="mt-1 text-end" style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    {form.description.length} / 100
                  </div>
                </div>
              </>,
              !/^[a-zA-Z0-9_-]+$/.test(form.command.trim()) || !form.description.trim()
                ? 'Enter a valid name and a description.'
                : undefined,
            ),
            step(
              'How should the bot answer?',
              'Send a message or react to the member’s command.',
              form.response_type,
              <>
                {choice(form.response_type, (v) => set('response_type', v), [
                  ['text', 'Text'],
                  ['embed', 'Embed'],
                  ['reaction', 'Reaction'],
                ])}
                {form.response_type === 'reaction' && (
                  <div className="mb-4" data-problem={!form.reaction}>
                    <p>Choose an Acosmibot emote, standard emoji or server emote. The bot needs permission to add reactions.</p>
                    <EmojiPickerField value={form.reaction} onPick={() => setPicking(true)}
                      onClear={() => set('reaction', '')} />
                    <EmojiPicker open={picking} onClose={() => setPicking(false)}
                      onSelect={(emoji) => { set('reaction', emoji); setPicking(false); }}
                      applicationEmojis={emotes.data ?? []}
                      applicationStatus={emotes.isPending ? 'Loading Acosmibot emotes…'
                        : emotes.isError && !emotes.data ? 'Could not load emotes. Reopen the picker to retry.'
                        : !emotes.data?.length ? 'No Acosmibot emotes installed.' : undefined}
                      serverEmojis={serverEmojis} usedEmojis={[]} />
                  </div>
                )}
                {/* ── Text section ─────────────────────────────────── */}
                {form.response_type === 'text' && (
                  <div className="mb-4">
                    <label htmlFor="command-response" className="form-label required-label mb-2 d-block">Response text</label>
                    <div className="d-flex flex-wrap gap-1 mb-2">
                      {VARIABLES.map((v) => (
                        <button
                          key={v}
                          type="button" className="guide-token"
                          onClick={() => insertVariable(v)}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                    <TemplateField variables={VARIABLES}
                      id="command-response" required data-problem={!form.response_text.trim()}
                      ref={textareaRef}
                      className="form-control"
                      rows={4}
                      value={form.response_text}
                      onChange={(e) => set('response_text', e.target.value)}
                      placeholder="Enter what the bot should say..."
                    />
                  </div>
                )}

                {/* ── Embed section ─────────────────────────────────── */}
                {form.response_type === 'embed' && (
                  <div className="mb-4">
                    <div className="nested-control-group p-3">
                      {/* Accent preview bar */}
                      <div
                        style={{
                          height: '4px',
                          borderRadius: '3px',
                          background: form.embed_color,
                          marginBottom: '12px',
                        }}
                      />

                      <div className="mb-3">
                        <span className="required-label">Add a title or description</span>
                        <label className="form-label mb-2 d-block">Title</label>
                        <TemplateInput variables={VARIABLES}
                          className="form-control"
                          aria-label="Embed title" data-problem={!form.embed_title.trim() && !form.embed_description.trim()} value={form.embed_title}
                          onChange={(e) => set('embed_title', e.target.value)}
                          placeholder="Embed title..."
                        />
                      </div>

                      <div className="mb-3">
                        <label className="form-label mb-2 d-block">Description</label>
                        <TemplateField variables={VARIABLES}
                          className="form-control"
                          rows={3}
                          aria-label="Embed description" data-problem={!form.embed_title.trim() && !form.embed_description.trim()} value={form.embed_description}
                          onChange={(e) => set('embed_description', e.target.value)}
                          placeholder="Embed description..."
                        />
                      </div>

                      <div className="d-flex gap-3 mb-3">
                        <div>
                          <label className="form-label mb-2 d-block">Color</label>
                          <div className="d-flex align-items-center gap-2">
                            <input
                              type="color"
                              value={form.embed_color}
                              onChange={(e) => set('embed_color', e.target.value)}
                              style={{
                                width: '40px',
                                height: '36px',
                                padding: '2px',
                                background: 'none',
                                border: '1px solid var(--border-light)',
                                borderRadius: '6px',
                                cursor: 'pointer',
                              }}
                            />
                            <input
                              type="text"
                              className="form-control"
                              value={form.embed_color}
                              onChange={(e) => set('embed_color', e.target.value)}
                              style={{ width: '100px' }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="mb-3">
                        <label className="form-label mb-2 d-block">
                          Thumbnail URL{' '}
                          <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>(optional)</span>
                        </label>
                        <input
                          type="text"
                          className="form-control"
                          value={form.embed_thumbnail}
                          onChange={(e) => set('embed_thumbnail', e.target.value)}
                          placeholder="https://..."
                        />
                      </div>

                      <div className="mb-3">
                        <label className="form-label mb-2 d-block">
                          Image URL{' '}
                          <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>(optional)</span>
                        </label>
                        <input
                          type="text"
                          className="form-control"
                          value={form.embed_image}
                          onChange={(e) => set('embed_image', e.target.value)}
                          placeholder="https://..."
                        />
                      </div>

                      <div className="mb-0">
                        <label className="form-label mb-2 d-block">
                          Footer{' '}
                          <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>(optional)</span>
                        </label>
                        <TemplateInput variables={VARIABLES}
                          className="form-control"
                          aria-label="Embed footer" value={form.embed_footer}
                          onChange={(e) => set('embed_footer', e.target.value)}
                          placeholder="Footer text..."
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>,
              form.response_type === 'reaction' ? (form.reaction ? undefined : 'Choose an emoji.') : (
                form.response_type === 'text'
                  ? !form.response_text.trim()
                  : !form.embed_title.trim() && !form.embed_description.trim()
              )
                ? (form.response_type === 'text' ? 'Write a reply.' : 'Add a title or description.')
                : undefined,
            ),
            step(
              'Who can use it?',
              'An empty list lets everyone use this command.',
              accessLabel(form.allowed_role_ids),
              <>
                {' '}
                <div className="mb-4">
                  <RoleMultiSelect
                    excludeEveryone
                    guildId={guildId!}
                    value={form.allowed_role_ids}
                    onChange={setAllowedRoles}
                    label="Allowed Roles"
                    placeholder="No roles selected — everyone can use this command"
                  />
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    Members need at least one selected role. Server administrators always have access.
                  </div>
                </div>
              </>,
            ),
            step(
              'When should messages disappear?',
              'Set each timer in seconds, up to 300. Use 0 to keep a message.',
              form.response_type === 'reaction' ? form.auto_delete_input_seconds + 's input' :
              form.auto_delete_input_seconds + 's input · ' + form.auto_delete_output_seconds + 's reply',
              <div className="guide-timers">
                {(['input', 'output'] as const).map((kind) => {
                  if (kind === 'output' && form.response_type === 'reaction') return null;
                  const key = `auto_delete_${kind}_seconds` as const;
                  return <label key={kind}>
                    <span className="required-label">{kind === 'input' ? 'Member command' : 'Bot reply'}</span>
                    <input type="number" required min={0} max={MAX_AUTO_DELETE_SECONDS} step={1}
                      value={form[key]} onChange={(e) => set(key, e.target.value)} />
                  </label>;
                })}
              </div>,
              [form.auto_delete_input_seconds, form.auto_delete_output_seconds].some(v =>
                !/^\d+$/.test(v) || Number(v) > MAX_AUTO_DELETE_SECONDS)
                ? 'Enter whole seconds from 0 to 300.' : undefined,
            ),
          ]}
        />
      )}

      {/* Commands table */}
      <div className="card p-0 overflow-hidden">
        <div className="card-header bg-tertiary p-3 border-bottom border-light">
          <div className="d-flex justify-content-between align-items-center">
            <h3 className="mb-0 fs-5">Existing Commands</h3>
            <span className="badge bg-secondary">
              {commands.length} / {maxCommands}
            </span>
          </div>
        </div>
        <div className="card-body p-0">
          {commands.length === 0 ? (
            <div className="text-center p-5 text-muted">
              No custom commands yet. Click "Add Command" to create one.
            </div>
          ) : (
            <>
              <div className="admin-table-desktop">
                <table className="table table-dark table-hover mb-0" style={{ background: 'transparent' }}>
                  <thead>
                    <tr>
                      <th className="p-3 border-light">Trigger</th>
                      <th className="p-3 border-light">Type</th>
                      <th className="p-3 border-light">Description</th>
                      <th className="p-3 border-light">Access</th>
                      <th className="p-3 border-light">Response Preview</th>
                      <th className="p-3 border-light text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commands.map((cmd) => (
                      <tr key={cmd.id} className={editingId === cmd.id ? 'table-active' : ''}>
                        <td className="p-3 align-middle fw-bold text-primary">
                          {cmd.prefix}
                          {cmd.command}
                        </td>
                        <td className="p-3 align-middle">
                          <span className="badge bg-tertiary text-muted">{cmd.response_type}</span>
                        </td>
                        <td className="p-3 align-middle"><CommandSummary command={cmd} /></td>
                        <td className="p-3 align-middle">
                          <div className="text-truncate" style={{ maxWidth: '220px' }}>
                            {accessLabel(cmd.allowed_role_ids)}
                          </div>
                        </td>
                        <td className="p-3 align-middle">
                          <div className="text-truncate" style={{ maxWidth: '300px' }}>
                            {cmd.response_type === 'reaction' ? <EmojiDisplay emoji={cmd.response_text ?? ''} /> : <TemplateText variables={VARIABLES} value={cmd.response_type === 'embed' ? embedPreview(cmd.embed_config) : cmd.response_text ?? ''} />}
                          </div>
                        </td>
                        <td className="p-3 align-middle text-end">
                          <div className="d-flex gap-2 justify-content-end">
                            <SavedFeatureToggle
                              name={`${cmd.prefix}${cmd.command}`}
                              active={cmd.is_enabled}
                              busy={isSelecting || isSaving || formVisible}
                              full={!stats || (stats.active_limit > 1 && stats.active_count >= stats.active_limit)}
                              onChange={() => setActive(cmd)}
                            />
                            <button
                              className="btn btn-sm btn-outline-primary"
                              style={{ minWidth: '50px' }}
                              disabled={formVisible}
                              onClick={() => openEdit(cmd)}
                            >
                              Edit
                            </button>
                            <button
                              className="btn btn-sm btn-outline-danger p-1"
                              style={{ minWidth: '32px' }}
                              disabled={formVisible}
                              onClick={() => {
                                if (confirm('Delete this command?')) deleteCommand(cmd.id);
                              }}
                            >
                              ×
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="admin-card-list p-3">
                {commands.map((cmd) => (
                  <div key={cmd.id} className="admin-mobile-row">
                    <div className="admin-mobile-field primary">
                      <span className="admin-mobile-label">Trigger</span>
                      <span className="admin-mobile-value fw-bold text-primary">
                        {cmd.prefix}
                        {cmd.command}
                      </span>
                    </div>
                    <div className="admin-mobile-field">
                      <span className="admin-mobile-label">Type</span>
                      <span className="admin-mobile-value">{cmd.response_type}</span>
                    </div>
                    <div className="admin-mobile-field">
                      <span className="admin-mobile-label">Description</span>
                      <span className="admin-mobile-value"><CommandSummary command={cmd} /></span>
                    </div>
                    <div className="admin-mobile-field">
                      <span className="admin-mobile-label">Access</span>
                      <span className="admin-mobile-value">{accessLabel(cmd.allowed_role_ids)}</span>
                    </div>
                    <div className="admin-mobile-field">
                      <span className="admin-mobile-label">Response</span>
                      <span className="admin-mobile-value">
                        {cmd.response_type === 'reaction' ? <EmojiDisplay emoji={cmd.response_text ?? ''} /> : <TemplateText variables={VARIABLES} value={cmd.response_type === 'embed' ? embedPreview(cmd.embed_config) : cmd.response_text ?? ''} />}
                      </span>
                    </div>
                    <div className="d-flex gap-2 mt-2">
                      <SavedFeatureToggle
                        name={`${cmd.prefix}${cmd.command}`}
                        active={cmd.is_enabled}
                        busy={isSelecting || isSaving || formVisible}
                        full={!stats || (stats.active_limit > 1 && stats.active_count >= stats.active_limit)}
                        onChange={() => setActive(cmd)}
                      />
                      <button
                        className="btn btn-sm btn-outline-primary"
                        disabled={formVisible}
                        onClick={() => openEdit(cmd)}
                      >
                        Edit
                      </button>
                      <button
                        className="btn btn-sm btn-outline-danger"
                        disabled={formVisible}
                        onClick={() => {
                          if (confirm('Delete this command?')) deleteCommand(cmd.id);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
