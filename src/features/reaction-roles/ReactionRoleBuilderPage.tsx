import { roleStyle } from '@/components/ui/RoleName';
import { Guide, step, toggle, choice, RoleNames } from '@/features/setup/Guide';
import { postingChannel } from '@/features/setup/Guide';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { EmojiPickerField, LoadingSpinner, RoleMultiSelect } from '@/components/ui';
import { EmojiPicker } from '@/features/slots/EmojiPicker';
import {
  reactionRolesApi,
  type RRButtonConfig,
  type RRDropdownOption,
  type RRInteractionType,
  type RRPayload,
} from '@/api/reactionRoles';
import { useGuildChannels } from '@/hooks/useGuildChannels';
import { useGuildEmojis } from '@/hooks/useGuildEmojis';
import { useGuildRoles } from '@/hooks/useGuildRoles';
import { showToast } from '@/utils/toast';
import { useSnapshotDirty } from '@/hooks/useSnapshotDirty';
import { allowNextNavigation } from '@/store/unsavedChanges';
import { RRPreview } from './RRPreview';

const DEFAULT_COLOR = '#5865F2';
const MESSAGE_MAX = 2000;

const BUTTON_STYLES = [
  { value: 1, label: 'Primary (Blue)' },
  { value: 2, label: 'Secondary (Gray)' },
  { value: 3, label: 'Success (Green)' },
  { value: 4, label: 'Danger (Red)' },
];

interface EmojiMappingDraft {
  key: string;
  emoji: string;
  roleIds: string[];
}
interface ButtonDraft extends Omit<RRButtonConfig, 'role_ids'> {
  key: string;
  roleIds: string[];
}
interface DropdownOptionDraft extends Omit<RRDropdownOption, 'role_ids'> {
  key: string;
  roleIds: string[];
}

/** Legacy stores the color as hex without '#'; normalize whatever we get. */
const normalizeColor = (color?: string): string =>
  color ? `#${String(color).replace(/^#+/, '')}` : DEFAULT_COLOR;

export const ReactionRoleBuilderPage: React.FC = () => {
  const { guildId, rrId } = useParams<{ guildId: string; rrId?: string }>();
  const navigate = useNavigate();
  const isEditing = !!rrId;

  const { data: channels = [] } = useGuildChannels(guildId!);
  const textChannels = channels.filter((c) => Number(c.type) === 0);
  const { data: serverEmojis = [] } = useGuildEmojis(guildId!);
  const { data: guildRoles = [] } = useGuildRoles(guildId!);

  const existingQuery = useQuery({
    queryKey: ['guild', guildId, 'reaction-roles', rrId],
    queryFn: () => reactionRolesApi.get(guildId!, rrId!),
    enabled: isEditing,
    refetchOnMount: 'always',
  });

  // Form state
  const [name, setName] = useState('');
  const [channelId, setChannelId] = useState('');
  const [messageText, setMessageText] = useState('');
  const [allowRemoval, setAllowRemoval] = useState(true);
  const [suppressRolePings, setSuppressRolePings] = useState(true);
  const [embedTitle, setEmbedTitle] = useState('');
  const [embedDescription, setEmbedDescription] = useState('');
  const [embedColor, setEmbedColor] = useState(DEFAULT_COLOR);
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [footerText, setFooterText] = useState('');
  const [interactionType, setInteractionType] = useState<RRInteractionType>('emoji');
  const [emojiMappings, setEmojiMappings] = useState<EmojiMappingDraft[]>([
    { key: crypto.randomUUID(), emoji: '', roleIds: [] },
  ]);
  const [buttons, setButtons] = useState<ButtonDraft[]>([]);
  const [dropdownPlaceholder, setDropdownPlaceholder] = useState('');
  const [dropdownOptions, setDropdownOptions] = useState<DropdownOptionDraft[]>([]);
  const [isSent, setIsSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const client = useQueryClient();
  const [seeded, setSeeded] = useState('');
  const revision = JSON.stringify(existingQuery.data) ?? '';
  const invalidate = () => client.invalidateQueries({ queryKey: ['guild', guildId, 'reaction-roles'] });

  // Emoji picker target: setter to receive the chosen emoji
  const [emojiTarget, setEmojiTarget] = useState<((emoji: string) => void) | null>(null);

  const messageInputRef = useRef<HTMLTextAreaElement>(null);

  /** Insert a real role mention (<@&id>) at the cursor — plain typed @names don't tag. */
  const insertRoleMention = (roleId: string) => {
    if (!roleId) return;
    const mention = `<@&${roleId}>`;
    const el = messageInputRef.current;
    const start = el?.selectionStart ?? messageText.length;
    const end = el?.selectionEnd ?? messageText.length;
    const next = messageText.slice(0, start) + mention + messageText.slice(end);
    if (next.length > MESSAGE_MAX) {
      showToast('Message is too long to fit the mention', 'error');
      return;
    }
    setMessageText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + mention.length, start + mention.length);
    });
  };

  // Unsaved-change tracking: leaving with edits asks for confirmation.
  const stripKey = <T extends { key: string }>({ key: _key, ...rest }: T) => rest;
  const formSnapshot = JSON.stringify({
    name,
    channelId,
    messageText,
    allowRemoval,
    suppressRolePings,
    embedTitle,
    embedDescription,
    embedColor,
    thumbnailUrl,
    imageUrl,
    footerText,
    interactionType,
    dropdownPlaceholder,
    emojiMappings: emojiMappings.map(stripKey),
    buttons: buttons.map(stripKey),
    dropdownOptions: dropdownOptions.map(stripKey),
  });
  const isDirty = useSnapshotDirty(formSnapshot, !isEditing || !!seeded, seeded);
  const conflict = isEditing && isDirty && revision !== seeded;
  useEffect(() => {
    const rr = existingQuery.data;
    if (!rr || isDirty || seeded === revision) return;
    setSeeded(revision);
    setName(rr.name ?? '');
    setChannelId(rr.channel_id ?? '');
    setMessageText(rr.text_content ?? '');
    setAllowRemoval(rr.allow_removal ?? true);
    setIsSent(!!rr.is_sent || !!rr.message_id);
    const cfg = rr.embed_config ?? {};
    setEmbedTitle(cfg.title ?? '');
    setEmbedDescription(cfg.description ?? '');
    setEmbedColor(normalizeColor(cfg.color));
    setThumbnailUrl(cfg.thumbnail ?? '');
    setImageUrl(cfg.image ?? '');
    setFooterText(cfg.footer ?? '');
    setButtons([]);
    setDropdownOptions([]);
    setDropdownPlaceholder('');
    setEmojiMappings([]);
    setInteractionType(rr.interaction_type);
    if (rr.interaction_type === 'emoji' && rr.emoji_role_mappings) {
      const drafts = Object.entries(rr.emoji_role_mappings).map(([emoji, roleIds]) => ({
        key: crypto.randomUUID(),
        emoji,
        roleIds: roleIds.map(String),
      }));
      setEmojiMappings(drafts.length > 0 ? drafts : [{ key: crypto.randomUUID(), emoji: '', roleIds: [] }]);
    } else if (rr.interaction_type === 'button' && rr.button_configs) {
      setButtons(
        rr.button_configs.map((b) => ({
          key: crypto.randomUUID(),
          label: b.label,
          style: b.style,
          emoji: b.emoji,
          roleIds: (b.role_ids ?? []).map(String),
        })),
      );
    } else if (rr.interaction_type === 'dropdown' && rr.dropdown_config) {
      setDropdownPlaceholder(rr.dropdown_config.placeholder ?? '');
      setDropdownOptions(
        (rr.dropdown_config.options ?? []).map((o) => ({
          key: crypto.randomUUID(),
          label: o.label,
          description: o.description,
          emoji: o.emoji,
          roleIds: (o.role_ids ?? []).map(String),
        })),
      );
    }
  }, [existingQuery.data, seeded, revision, isDirty]);

  const verifyCurrent = async () => {
    const latest = await existingQuery.refetch({ throwOnError: true });
    if (JSON.stringify(latest.data) !== seeded) {
      throw new Error('This item changed. Reload the saved version before continuing.');
    }
  };

  if (isEditing && (existingQuery.isLoading || (!seeded && !existingQuery.isError))) return <LoadingSpinner />;
  if (isEditing && existingQuery.isError && !existingQuery.data) {
    return (
      <div className="card p-4">
        Failed to load this reaction role.{' '}
        <button className="btn btn-sm" onClick={() => navigate(`/server/${guildId}/reaction-roles`)}>
          Back to list
        </button>
      </div>
    );
  }

  const validEmojiMappings = (): Record<string, string[]> => {
    const out: Record<string, string[]> = {};
    for (const m of emojiMappings) {
      if (m.emoji && m.roleIds.length > 0) out[m.emoji] = m.roleIds;
    }
    return out;
  };

  const validButtons = (): RRButtonConfig[] =>
    buttons
      .filter((b) => b.label && b.roleIds.length > 0)
      .map(({ key: _key, roleIds, ...b }) => ({ ...b, role_ids: roleIds }));

  const validDropdownOptions = (): RRDropdownOption[] =>
    dropdownOptions
      .filter((o) => o.label && o.roleIds.length > 0)
      .map(({ key: _key, roleIds, ...o }) => ({ ...o, role_ids: roleIds }));

  const hasEmbedContent = [embedTitle, embedDescription, thumbnailUrl, imageUrl, footerText].some(
    (value) => value.trim().length > 0,
  );

  const buildPayload = (): RRPayload => {
    const payload: RRPayload = {
      name,
      channel_id: channelId || null,
      text_content: messageText,
      allow_removal: allowRemoval,
      interaction_type: interactionType,
    };
    payload.embed_config = null;
    if (hasEmbedContent) {
      // Match legacy save format: the color input's '#RRGGBB' string.
      payload.embed_config = {
        title: embedTitle,
        description: embedDescription,
        color: embedColor,
        thumbnail: thumbnailUrl,
        image: imageUrl,
        footer: footerText,
      };
    }
    // A published control's position and role mapping are immutable.
    if (isSent) return payload;
    if (interactionType === 'emoji') payload.emoji_role_mappings = validEmojiMappings();
    if (interactionType === 'button') payload.button_configs = validButtons();
    if (interactionType === 'dropdown') {
      payload.dropdown_config = {
        placeholder: dropdownPlaceholder || 'Select roles...',
        options: validDropdownOptions(),
      };
    }
    return payload;
  };

  const validate = (): boolean => {
    if (!name.trim()) {
      showToast('Name is required', 'error');
      return false;
    }
    if (!channelId) {
      showToast('Please select a channel', 'error');
      return false;
    }
    if (!messageText.trim() && !hasEmbedContent) {
      showToast('Add message text or configure an embed', 'error');
      return false;
    }
    const hasMappings =
      interactionType === 'emoji'
        ? Object.keys(validEmojiMappings()).length > 0
        : interactionType === 'button'
          ? validButtons().length > 0
          : validDropdownOptions().length > 0;
    if (!hasMappings) {
      showToast('Please add at least one role mapping (with a role selected)', 'error');
      return false;
    }
    return true;
  };

  const persist = async (): Promise<number | string | null> => {
    if (isEditing) {
      await verifyCurrent();
      const result = await reactionRolesApi.update(guildId!, rrId!, buildPayload());
      client.setQueryData(['guild', guildId, 'reaction-roles', rrId], result.data);
      return rrId!;
    }
    const created = await reactionRolesApi.create(guildId!, buildPayload());
    return created?.id ?? null;
  };

  const saveDraft = async () => {
    if (!validate()) return false;
    setSaving(true);
    try {
      await persist();
      showToast(isEditing ? 'Draft updated!' : 'Draft saved!', 'success');
      void invalidate();
      allowNextNavigation();
      navigate(`/server/${guildId}/reaction-roles`);
    } finally {
      setSaving(false);
    }
  };

  const sendToDiscord = async () => {
    if (!validate()) return false;
    setSaving(true);
    let createdDraft = false;
    try {
      const id = await persist();
      createdDraft = !isEditing && !!id;
      if (!id) throw new Error('Failed to save reaction role');
      const saved = await reactionRolesApi.get(guildId!, id);
      if (!saved.enabled) {
        showToast(
          'Saved but not sent: this server is at its active reaction role limit, so it was saved paused. Activate it from your saved list, then send it.',
          'info',
        );
        void invalidate();
        allowNextNavigation();
        navigate(`/server/${guildId}/reaction-roles`);
        return;
      }
      const res = await reactionRolesApi.send(guildId!, id, suppressRolePings);
      if (!res.success) throw new Error(res.message || 'Failed to send to Discord');
      showToast('Sent to Discord successfully!', 'success');
      void invalidate();
      allowNextNavigation();
      navigate(`/server/${guildId}/reaction-roles`);
    } catch (e) {
      if (createdDraft) {
        showToast('Draft saved. Check Discord before retrying delivery from your saved list.', 'error');
        void invalidate();
        allowNextNavigation();
        navigate(`/server/${guildId}/reaction-roles`);
        return;
      }
      throw e;
    } finally {
      setSaving(false);
    }
  };

  const updateMessage = async () => {
    if (!validate()) return false;
    setSaving(true);
    try {
      await verifyCurrent();
      const res = await reactionRolesApi.update(guildId!, rrId!, {
        ...buildPayload(),
        suppress_role_pings: suppressRolePings,
      });
      client.setQueryData(['guild', guildId, 'reaction-roles', rrId], res.data);
      if (res.discord_message_updated === false) {
        showToast(res.message || 'Saved, but the Discord message could not be updated', 'error');
      } else {
        showToast('Message updated successfully!', 'success');
      }
      void invalidate();
      allowNextNavigation();
      navigate(`/server/${guildId}/reaction-roles`);
    } finally {
      setSaving(false);
    }
  };

  const preview = (
    <RRPreview
      textContent={messageText}
      roleNames={Object.fromEntries(guildRoles.map((r) => [r.id, r.name]))}
      embedConfig={
        hasEmbedContent
          ? {
              title: embedTitle,
              description: embedDescription,
              color: embedColor,
              thumbnail: thumbnailUrl,
              image: imageUrl,
              footer: footerText,
            }
          : null
      }
      interactionType={interactionType}
      emojiMappings={validEmojiMappings()}
      buttonConfigs={validButtons()}
      dropdownConfig={{ placeholder: dropdownPlaceholder, options: validDropdownOptions() }}
    />
  );

  const paused = isEditing && !existingQuery.data?.enabled;
  const mappings =
    interactionType === 'button' ? buttons : interactionType === 'dropdown' ? dropdownOptions : emojiMappings;
  const addOption = (type: RRInteractionType) => {
    const row = { key: crypto.randomUUID(), roleIds: [] };
    if (type === 'emoji') setEmojiMappings([...emojiMappings, { ...row, emoji: '' }]);
    if (type === 'button') setButtons([...buttons, { ...row, label: '', style: 1 }]);
    if (type === 'dropdown') setDropdownOptions([...dropdownOptions, { ...row, label: '' }]);
  };
  const labels = mappings.map((row) => ('label' in row ? row.label : row.emoji));
  const incomplete = !mappings.length || mappings.some((m, i) => !labels[i].trim() || !m.roleIds.length);
  const invalidRole = mappings.some((m) =>
    m.roleIds.some((id) => id === guildId || !guildRoles.some((r) => r.id === id && !r.managed)),
  );

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>{isEditing ? 'Edit Reaction Role' : 'Create Reaction Role'}</h1>

        <p>Choose how members pick roles and preview their message.</p>
      </div>
      <button
        type="button"
        className="btn mb-3"
        disabled={saving}
        onClick={() => navigate('/server/' + guildId + '/reaction-roles')}
      >
        Back to saved posts
      </button>
      {isSent && (
        <div className="setup-entry">
          <div>
            <strong>
              Published in {textChannels.find((c) => c.id === channelId)?.name ?? 'an unavailable channel'}
            </strong>
            <small>
              To change roles or move the message, copy the saved post first. The original stays in place.
            </small>
          </div>
          <button
            className="btn"
            type="button"
            disabled={saving || isDirty}
            onClick={async () => {
              setSaving(true);
              try {
                const copy = await reactionRolesApi.duplicate(guildId!, Number(rrId));
                void invalidate();
                navigate(`/server/${guildId}/reaction-roles/edit/${copy.data.id}?setup=1`);
              } catch (error) {
                showToast(error instanceof Error ? error.message : 'Could not make a copy.', 'error');
              } finally {
                setSaving(false);
              }
            }}
          >
            Duplicate as draft
          </button>
        </div>
      )}

      <Guide
        key={rrId}
        startOpen
        auto={false}
        dirty={isDirty}
        livePreview
        wide
        onDiscard={() => {
          allowNextNavigation();
          navigate('/server/' + guildId + '/reaction-roles');
        }}
        name={name || 'Let members pick roles'}
        busy={saving}
        preview={preview}
        issue={
          conflict ? (
            <div>
              Someone changed this item while you were editing. Your draft is still here.
              <button type="button" className="btn" onClick={() => setSeeded('')}>
                Discard edits and load saved version
              </button>
            </div>
          ) : undefined
        }
        finish={paused ? 'Save settings' : isSent ? 'Update Discord message' : 'Send to Discord'}
        onApply={paused ? saveDraft : isSent ? updateMessage : sendToDiscord}
        onDraft={paused || isSent ? undefined : saveDraft}
        note={
          paused
            ? 'This item is paused. Saving won’t publish it.'
            : isSent
              ? 'This updates the existing Discord post.'
              : 'Save a draft to keep this private. Sending publishes it if an active slot is available.'
        }
        steps={[
          step(
            'What should members see?',
            'Give this post a private name and explain what the role gives members.',
            name,
            <>
              {' '}
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Name</label>
                <input
                  className="form-control"
                  type="text"
                  aria-label="Name" required data-problem={!name.trim()} value={name}
                  placeholder="Internal name (not shown in Discord)"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">
                  Message Text{' '}
                  <span className="text-muted">
                    (or use an embed) * · {messageText.length}/{MESSAGE_MAX}
                  </span>
                </label>
                <textarea
                  ref={messageInputRef}
                  className="form-control"
                  rows={3}
                  maxLength={MESSAGE_MAX}
                  value={messageText}
                  aria-describedby="reaction-role-message-help"
                  placeholder="Enter message text, or add an embed next"
                  onChange={(e) => setMessageText(e.target.value)}
                />
                <div style={{ marginTop: 8 }}>
                  <select
                    className="form-control"
                    style={{ maxWidth: 280 }}
                    value=""
                    aria-label="Insert role mention"
                    onChange={(e) => insertRoleMention(e.target.value)}
                  >
                    <option value="">Insert @role mention…</option>
                    {guildRoles.map((r) => (
                      <option key={r.id} value={r.id} style={roleStyle(r)}>
                        @{r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div
                  id="reaction-role-message-help"
                  className="form-text"
                  style={{ color: 'var(--text-muted)', fontSize: 13 }}
                >
                  Add message text here or configure an embed in the next step. Typing @RoleName by hand won't tag
                  the role — use "Insert @role mention" above, and choose "Allow role pings" if you want the send
                  to ping.
                </div>
              </div>
            </>,
            !name.trim() ? 'Enter a name.' : undefined,
          ),
          step(
            'Include an embed?',
            messageText.trim() ? 'Add an optional embed below your message.' : 'Add an embed or go back and write a message.',
            embedTitle || embedDescription || (hasEmbedContent ? 'Embed' : 'Text only'),
            <>
              {' '}
              {!messageText.trim() && <span className="required-label">Embed content</span>}
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Title</label>
                <input
                  className="form-control"
                  type="text"
                  aria-label="Title" data-problem={!messageText.trim() && !hasEmbedContent} value={embedTitle}
                  maxLength={256}
                  onChange={(e) => setEmbedTitle(e.target.value)}
                />
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Description</label>
                <textarea
                  className="form-control"
                  rows={3}
                  maxLength={4096}
                  value={embedDescription}
                  onChange={(e) => setEmbedDescription(e.target.value)}
                />
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Color</label>
                <input
                  type="color"
                  className="form-control form-control-color"
                  value={embedColor}
                  onChange={(e) => setEmbedColor(e.target.value)}
                />
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Thumbnail URL</label>
                <input
                  className="form-control"
                  type="url"
                  value={thumbnailUrl}
                  placeholder="https://..."
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                />
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Image URL</label>
                <input
                  className="form-control"
                  type="url"
                  value={imageUrl}
                  placeholder="https://..."
                  onChange={(e) => setImageUrl(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label mb-2 d-block">Footer Text</label>
                <input
                  className="form-control"
                  type="text"
                  value={footerText}
                  maxLength={2048}
                  onChange={(e) => setFooterText(e.target.value)}
                />
              </div>
            </>,
            !messageText.trim() && !hasEmbedContent ? 'Add a message or embed.' : undefined,
          ),
          ...(!isSent
            ? [
                step(
                  'How will they choose?',
                  'Use buttons for a few roles or a dropdown for a longer list.',
                  interactionType,
                  choice<RRInteractionType>(
                    interactionType,
                    (type) => {
                      setInteractionType(type);
                      if (
                        !(type === 'button' ? buttons : type === 'emoji' ? emojiMappings : dropdownOptions).length
                      )
                        addOption(type);
                    },
                    [
                      ['button', 'Button'],
                      ['dropdown', 'Dropdown'],
                      ['emoji', 'Emoji reaction'],
                    ],
                  ),
                ),
              ]
            : []),
          step(
            'Which roles can members get?',
            'Give Acosmibot Manage Roles. Pick non-staff roles below its top role.',
            mappings.map((m, i) => (
              <span className="d-block" key={m.key}>
                {labels[i]} → <RoleNames ids={m.roleIds} />
              </span>
            )),
            <>
              {' '}
              {isSent ? (
                <section className="dashboard-open-section">
                  <h3>Published options</h3>
                  {mappings.map((m, i) => (
                    <p key={m.key}>
                      {labels[i]} → <RoleNames ids={m.roleIds} />
                    </p>
                  ))}
                </section>
              ) : (
                <>
                  {interactionType === 'emoji' && (
                    <section className="dashboard-open-section">
                      <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Emoji → Role Mappings</h3>
                      {emojiMappings.map((m, i) => (
                        <div key={m.key} className="nested-control-group p-3 mb-3">
                          <MappingHeader
                            label={`Emoji ${i + 1}`}
                            onRemove={() => setEmojiMappings(emojiMappings.filter((_, j) => j !== i))}
                          />
                          <div className="mb-2">
                            <label className="required-label">Emoji</label>
                            <div data-problem={!m.emoji.trim()}><EmojiPickerField
                              value={m.emoji}
                              onPick={() =>
                                setEmojiTarget(
                                  () => (emoji: string) =>
                                    setEmojiMappings((prev) =>
                                      prev.map((x, j) => (j === i ? { ...x, emoji } : x)),
                                    ),
                                )
                              }
                              onClear={() =>
                                setEmojiMappings(emojiMappings.map((x, j) => (j === i ? { ...x, emoji: '' } : x)))
                              }
                            /></div>
                          </div>
                          <RoleMultiSelect assignableOnly required
                            guildId={guildId!}
                            label="Roles"
                            value={m.roleIds}
                            onChange={(roleIds) =>
                              setEmojiMappings(emojiMappings.map((x, j) => (j === i ? { ...x, roleIds } : x)))
                            }
                          />
                        </div>
                      ))}
                      <AddButton
                        disabled={mappings.length >= 20}
                        label="Add Emoji Mapping"
                        onClick={() =>
                          setEmojiMappings([
                            ...emojiMappings,
                            { key: crypto.randomUUID(), emoji: '', roleIds: [] },
                          ])
                        }
                      />
                    </section>
                  )}

                  {interactionType === 'button' && (
                    <section className="dashboard-open-section">
                      <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Buttons</h3>
                      {buttons.map((b, i) => (
                        <div key={b.key} className="nested-control-group p-3 mb-3">
                          <MappingHeader
                            label={`Button ${i + 1}`}
                            onRemove={() => setButtons(buttons.filter((_, j) => j !== i))}
                          />
                          <div className="mb-2">
                            <label className="form-label mb-2 d-block">Label</label>
                            <input
                              className="form-control"
                              type="text"
                              placeholder="Click me!"
                              required aria-label="Label" data-problem={!b.label.trim()} value={b.label}
                              onChange={(e) =>
                                setButtons(buttons.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                              }
                            />
                          </div>
                          <div className="mb-2">
                            <label className="form-label mb-2 d-block">Style</label>
                            <select
                              className="form-control"
                              value={b.style}
                              onChange={(e) =>
                                setButtons(
                                  buttons.map((x, j) => (j === i ? { ...x, style: Number(e.target.value) } : x)),
                                )
                              }
                            >
                              {BUTTON_STYLES.map((s) => (
                                <option key={s.value} value={s.value}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="mb-2">
                            <label className="form-label mb-2 d-block">Emoji (optional)</label>
                            <EmojiPickerField
                              value={b.emoji}
                              onPick={() =>
                                setEmojiTarget(
                                  () => (emoji: string) =>
                                    setButtons((prev) => prev.map((x, j) => (j === i ? { ...x, emoji } : x))),
                                )
                              }
                              onClear={() =>
                                setButtons(buttons.map((x, j) => (j === i ? { ...x, emoji: undefined } : x)))
                              }
                            />
                          </div>
                          <RoleMultiSelect assignableOnly required
                            guildId={guildId!}
                            label="Roles"
                            value={b.roleIds}
                            onChange={(roleIds) =>
                              setButtons(buttons.map((x, j) => (j === i ? { ...x, roleIds } : x)))
                            }
                          />
                        </div>
                      ))}
                      <AddButton
                        disabled={mappings.length >= 25}
                        label="Add Button"
                        onClick={() =>
                          setButtons([...buttons, { key: crypto.randomUUID(), label: '', style: 1, roleIds: [] }])
                        }
                      />
                    </section>
                  )}

                  {interactionType === 'dropdown' && (
                    <section className="dashboard-open-section">
                      <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Dropdown</h3>
                      <div className="mb-3">
                        <label className="form-label mb-2 d-block">Placeholder</label>
                        <input
                          className="form-control"
                          type="text"
                          placeholder="Select roles..."
                          value={dropdownPlaceholder}
                          onChange={(e) => setDropdownPlaceholder(e.target.value)}
                        />
                      </div>
                      {dropdownOptions.map((o, i) => (
                        <div key={o.key} className="nested-control-group p-3 mb-3">
                          <MappingHeader
                            label={`Option ${i + 1}`}
                            onRemove={() => setDropdownOptions(dropdownOptions.filter((_, j) => j !== i))}
                          />
                          <div className="mb-2">
                            <label className="form-label mb-2 d-block">Label</label>
                            <input
                              className="form-control"
                              type="text"
                              placeholder="Option Label"
                              required aria-label="Label" data-problem={!o.label.trim()} value={o.label}
                              onChange={(e) =>
                                setDropdownOptions(
                                  dropdownOptions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                                )
                              }
                            />
                          </div>
                          <div className="mb-2">
                            <label className="form-label mb-2 d-block">Description (optional)</label>
                            <input
                              className="form-control"
                              type="text"
                              placeholder="Description..."
                              value={o.description ?? ''}
                              onChange={(e) =>
                                setDropdownOptions(
                                  dropdownOptions.map((x, j) =>
                                    j === i ? { ...x, description: e.target.value } : x,
                                  ),
                                )
                              }
                            />
                          </div>
                          <div className="mb-2">
                            <label className="form-label mb-2 d-block">Emoji (optional)</label>
                            <EmojiPickerField
                              value={o.emoji}
                              onPick={() =>
                                setEmojiTarget(
                                  () => (emoji: string) =>
                                    setDropdownOptions((prev) =>
                                      prev.map((x, j) => (j === i ? { ...x, emoji } : x)),
                                    ),
                                )
                              }
                              onClear={() =>
                                setDropdownOptions(
                                  dropdownOptions.map((x, j) => (j === i ? { ...x, emoji: undefined } : x)),
                                )
                              }
                            />
                          </div>
                          <RoleMultiSelect assignableOnly required
                            guildId={guildId!}
                            label="Roles"
                            value={o.roleIds}
                            onChange={(roleIds) =>
                              setDropdownOptions(dropdownOptions.map((x, j) => (j === i ? { ...x, roleIds } : x)))
                            }
                          />
                        </div>
                      ))}
                      <AddButton
                        disabled={mappings.length >= 25}
                        label="Add Option"
                        onClick={() =>
                          setDropdownOptions([
                            ...dropdownOptions,
                            { key: crypto.randomUUID(), label: '', roleIds: [] },
                          ])
                        }
                      />
                    </section>
                  )}
                </>
              )}
              <EmojiPicker
                open={emojiTarget !== null}
                onClose={() => setEmojiTarget(null)}
                onSelect={(emoji) => {
                  emojiTarget?.(emoji);
                  setEmojiTarget(null);
                }}
                serverEmojis={serverEmojis}
                usedEmojis={[]}
              />
            </>,
            isSent
              ? undefined
              : incomplete
                ? 'Give each option a label or emoji and at least one role.'
                : invalidRole
                  ? 'Choose available roles that Discord does not manage.'
                  : new Set(labels).size !== labels.length
                    ? 'Use a different label or emoji for each option.'
                    : undefined,
          ),
          toggle(
            'Can members change their minds?',
            'Allow members to remove a role they chose.',
            allowRemoval,
            setAllowRemoval,
            'Allow removal',
            'Keep assigned',
          ),
          ...(isSent ? [] : [postingChannel(textChannels, channelId, setChannelId)]),
          toggle(
            'Silence role mentions?',
            'A role mention in the message can notify everyone with that role.',
            suppressRolePings,
            setSuppressRolePings,
            'Keep quiet',
            'Allow role pings',
          ),
        ]}
      />
    </div>
  );
};

const MappingHeader: React.FC<{ label: string; onRemove: () => void }> = ({ label, onRemove }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
    <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</span>
    <button
      onClick={onRemove}
      style={{
        background: 'none',
        border: 'none',
        color: 'var(--text-muted)',
        cursor: 'pointer',
        display: 'flex',
      }}
    >
      <X size={16} />
    </button>
  </div>
);

const AddButton: React.FC<{ disabled: boolean; label: string; onClick: () => void }> = ({
  disabled,
  label,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    className="btn btn-sm"
    onClick={onClick}
    style={{ border: '1px solid var(--border-light)', color: 'var(--text-primary)', background: 'transparent' }}
  >
    <Plus size={14} style={{ verticalAlign: '-0.125em' }} /> {label}
  </button>
);
