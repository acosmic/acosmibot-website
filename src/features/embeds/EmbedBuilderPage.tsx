import { Guide, step } from '@/features/setup/Guide';
import { postingChannel } from '@/features/setup/Guide';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Upload, X } from 'lucide-react';
import { EmojiPickerField, LoadingSpinner } from '@/components/ui';
import {
  DiscordEmbedPreview,
  validateEmbed,
  type EmbedButton,
  type EmbedConfig,
  type EmbedField,
} from '@/components/ui/DiscordEmbedPreview';
import { embedsApi, type EmbedPayload, type UploadImageType } from '@/api/embeds';
import { EmojiPicker } from '@/features/slots/EmojiPicker';
import { useGuildChannels } from '@/hooks/useGuildChannels';
import { useGuildEmojis } from '@/hooks/useGuildEmojis';
import { showToast } from '@/utils/toast';
import { useSnapshotDirty } from '@/hooks/useSnapshotDirty';
import { allowNextNavigation } from '@/store/unsavedChanges';

interface FieldDraft extends EmbedField {
  key: string;
}
interface ButtonDraft extends EmbedButton {
  key: string;
}

const DEFAULT_COLOR = '#00D9FF';

const hexToInt = (hex: string): number => parseInt(hex.replace('#', ''), 16);
const intToHex = (color?: number): string =>
  color !== undefined && color !== null ? `#${color.toString(16).padStart(6, '0')}` : DEFAULT_COLOR;

export const EmbedBuilderPage: React.FC = () => {
  const { guildId, embedId } = useParams<{ guildId: string; embedId?: string }>();
  const navigate = useNavigate();
  const isEditing = !!embedId;

  const { data: channels = [] } = useGuildChannels(guildId!);
  const textChannels = channels.filter((c) => c.type === 0);
  const { data: serverEmojis = [] } = useGuildEmojis(guildId!);

  const existingQuery = useQuery({
    queryKey: ['guild', guildId, 'embeds', embedId],
    queryFn: () => embedsApi.get(guildId!, embedId!),
    enabled: isEditing,
    refetchOnMount: 'always',
  });

  // Form state
  const [name, setName] = useState('');
  const [messageText, setMessageText] = useState('');
  const [channelId, setChannelId] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [authorUrl, setAuthorUrl] = useState('');
  const [authorIcon, setAuthorIcon] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [fields, setFields] = useState<FieldDraft[]>([]);
  const [footerText, setFooterText] = useState('');
  const [footerIcon, setFooterIcon] = useState('');
  const [includeTimestamp, setIncludeTimestamp] = useState(false);
  const [buttons, setButtons] = useState<ButtonDraft[]>([]);
  const [emojiTargetKey, setEmojiTargetKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const client = useQueryClient();
  const [seeded, setSeeded] = useState('');
  const revision = JSON.stringify(existingQuery.data) ?? '';
  const invalidate = () => client.invalidateQueries({ queryKey: ['guild', guildId, 'embeds'] });

  // Image upload plumbing
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const uploadTypeRef = useRef<UploadImageType | null>(null);

  // Unsaved-change tracking: leaving with edits asks for confirmation.
  const formSnapshot = JSON.stringify({
    name,
    messageText,
    channelId,
    authorName,
    authorUrl,
    authorIcon,
    title,
    description,
    url,
    color,
    thumbnailUrl,
    imageUrl,
    footerText,
    footerIcon,
    includeTimestamp,
    fields: fields.map(({ key: _key, ...field }) => field),
    buttons: buttons.map(({ key: _key, ...button }) => button),
  });
  const isDirty = useSnapshotDirty(formSnapshot, !isEditing || !!seeded, seeded);
  const conflict = isEditing && isDirty && revision !== seeded;
  useEffect(() => {
    const embed = existingQuery.data;
    if (!embed || isDirty || seeded === revision) return;
    setSeeded(revision);
    setName(embed.name ?? '');
    setMessageText(embed.message_text ?? '');
    setChannelId(embed.channel_id ?? '');
    const cfg = embed.embed_config ?? {};
    setAuthorName(cfg.author?.name ?? '');
    setAuthorUrl(cfg.author?.url ?? '');
    setAuthorIcon(cfg.author?.icon_url ?? '');
    setTitle(cfg.title ?? '');
    setDescription(cfg.description ?? '');
    setUrl(cfg.url ?? '');
    setColor(intToHex(cfg.color));
    setThumbnailUrl(cfg.thumbnail?.url ?? '');
    setImageUrl(cfg.image?.url ?? '');
    setFields((cfg.fields ?? []).map((f) => ({ ...f, key: crypto.randomUUID() })));
    setFooterText(cfg.footer?.text ?? '');
    setFooterIcon(cfg.footer?.icon_url ?? '');
    setIncludeTimestamp(!!cfg.timestamp);
    setButtons((embed.buttons ?? []).map((b) => ({ ...b, key: crypto.randomUUID() })));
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
        Failed to load this embed.{' '}
        <button className="btn btn-sm" onClick={() => navigate(`/server/${guildId}/embeds`)}>
          Back to list
        </button>
      </div>
    );
  }

  const buildConfig = (): EmbedConfig => {
    const cfg: EmbedConfig = {};
    if (authorName) {
      cfg.author = { name: authorName, url: authorUrl || undefined, icon_url: authorIcon || undefined };
    }
    cfg.title = title || undefined;
    cfg.description = description || undefined;
    cfg.url = url || undefined;
    cfg.color = hexToInt(color);
    if (thumbnailUrl) cfg.thumbnail = { url: thumbnailUrl };
    if (imageUrl) cfg.image = { url: imageUrl };
    const validFields = fields.filter((f) => f.name && f.value).map(({ key: _key, ...f }) => f);
    if (validFields.length > 0) cfg.fields = validFields;
    if (footerText) cfg.footer = { text: footerText, icon_url: footerIcon || undefined };
    if (includeTimestamp) cfg.timestamp = true;
    return cfg;
  };

  const buildPayload = (): EmbedPayload => ({
    name,
    message_text: messageText,
    channel_id: channelId || null,
    embed_config: buildConfig(),
    buttons: buttons.filter((b) => b.label && b.url).map(({ key: _key, ...b }) => b),
  });

  const validate = (requireChannel: boolean): boolean => {
    if (!name.trim()) {
      showToast('Please enter an embed name', 'error');
      return false;
    }
    const cfg = buildConfig();
    if (!cfg.title && !cfg.description) {
      showToast('Embed must have at least a title or description', 'error');
      return false;
    }
    if (requireChannel && !channelId) {
      showToast('Please select a target channel', 'error');
      return false;
    }
    const errors = validateEmbed(cfg);
    if (errors.length > 0) {
      showToast(errors[0], 'error');
      return false;
    }
    return true;
  };

  const saveDraft = async () => {
    if (!validate(false)) return false;
    setSaving(true);
    try {
      if (isEditing) {
        await verifyCurrent();
        const saved = await embedsApi.update(guildId!, embedId!, buildPayload());
        client.setQueryData(['guild', guildId, 'embeds', embedId], saved);
        showToast('Embed updated!', 'success');
      } else {
        await embedsApi.create(guildId!, buildPayload());
        showToast('Embed saved!', 'success');
      }
      void invalidate();
      allowNextNavigation();
      navigate(`/server/${guildId}/embeds`);
    } finally {
      setSaving(false);
    }
  };

  const sendEmbed = async () => {
    if (!validate(true)) return false;
    setSaving(true);
    let draftSaved = false;
    try {
      let id: string | number | undefined = embedId;
      if (isEditing) {
        await verifyCurrent();
        const saved = await embedsApi.update(guildId!, embedId!, buildPayload());
        client.setQueryData(['guild', guildId, 'embeds', embedId], saved);
      } else {
        const created = await embedsApi.create(guildId!, buildPayload());
        id = created.id;
        if (!created.is_enabled) {
          showToast(
            'Saved but not sent: this server is at its active embed limit, so the embed was saved paused. Activate it from your saved list, then send it.',
            'info',
          );
          void invalidate();
          allowNextNavigation();
          navigate(`/server/${guildId}/embeds`);
          return;
        }
      }
      draftSaved = true;
      const sent = await embedsApi.send(guildId!, id!);
      if (!sent.success) throw new Error('Failed to send to Discord');
      showToast('Embed sent to Discord!', 'success');
      void invalidate();
      allowNextNavigation();
      navigate(`/server/${guildId}/embeds`);
    } catch (e) {
      if (draftSaved) {
        showToast('Draft saved. Check Discord before retrying delivery from your saved list.', 'error');
        void invalidate();
        allowNextNavigation();
        navigate(`/server/${guildId}/embeds`);
        return;
      }
      throw e;
    } finally {
      setSaving(false);
    }
  };

  const startUpload = (type: UploadImageType) => {
    uploadTypeRef.current = type;
    uploadInputRef.current?.click();
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const type = uploadTypeRef.current;
    e.target.value = '';
    if (!file || !type) return;

    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      showToast('Invalid file type', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast('File too large (max 8MB)', 'error');
      return;
    }

    try {
      setSaving(true);
      showToast('Uploading…', 'info');
      const uploadedUrl = await embedsApi.uploadImage(guildId!, file, type);
      const setterMap: Record<UploadImageType, (v: string) => void> = {
        author_icon: setAuthorIcon,
        footer_icon: setFooterIcon,
        thumbnail: setThumbnailUrl,
        image: setImageUrl,
      };
      setterMap[type](uploadedUrl);
      showToast('Image uploaded!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload image', 'error');
    } finally {
      setSaving(false);
    }
  };

  const preview = <DiscordEmbedPreview config={buildConfig()} buttons={buttons} messageText={messageText} />;
  const draftOnly = !channelId || (isEditing && !existingQuery.data?.is_enabled);

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>{isEditing ? 'Edit Embed' : 'Create Embed'}</h1>

        <p>Preview your message and choose whether to save a draft or publish to Discord.</p>
      </div>
      <button
        type="button"
        className="btn mb-3"
        disabled={saving}
        onClick={() => navigate('/server/' + guildId + '/embeds')}
      >
        Back to saved messages
      </button>
      <Guide
        key={embedId}
        startOpen
        auto={false}
        livePreview
        wide
        dirty={isDirty}
        name={name || 'Build a message'}
        busy={saving}
        preview={preview}
        accessory={
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleUpload}
          />
        }
        onDiscard={() => {
          allowNextNavigation();
          navigate('/server/' + guildId + '/embeds');
        }}
        summary={
          isEditing && !existingQuery.data?.is_enabled
            ? 'Paused. Activate this message from the saved list before sending.'
            : 'Review the message and choose where it goes.'
        }
        finish={draftOnly ? 'Save draft' : 'Send to Discord'}
        onApply={draftOnly ? saveDraft : sendEmbed}
        onDraft={draftOnly ? undefined : saveDraft}
        issue={
          conflict ? (
            <div>
              Someone changed this item while you were editing. Your draft is still here.
              <button type="button" className="btn" onClick={() => setSeeded('')}>
                Discard edits and load saved version
              </button>
            </div>
          ) : (
            validateEmbed(buildConfig())[0]
          )
        }
        note={
          draftOnly
            ? 'This saves your work without posting.'
            : 'Send publishes a new message if an active slot is available. Save draft to keep it private.'
        }
        steps={[
          step(
            'What is this message for?',
            'Pick a private name so you can find and reuse it later.',
            name,
            <label>
              <span className="required-label">Private name</span>
              <input required data-problem={!name.trim()} value={name} placeholder="Weekly welcome" onChange={(e) => setName(e.target.value)} />
            </label>,
            !name.trim() ? 'Enter a name.' : undefined,
          ),

          step(
            'What should members see?',
            'Write a heading or description. Message text appears above the embed.',
            title || description,
            <>
              {' '}
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Message Text</label>
                <textarea
                  className="form-control"
                  rows={2}
                  value={messageText}
                  placeholder="Plain text sent above the embed (optional)"
                  onChange={(e) => setMessageText(e.target.value)}
                />
              </div>
              <span className="required-label">Add a title or description</span>
              <TextRow invalid={!title.trim() && !description.trim()} label="Title" value={title} onChange={setTitle} maxLength={256} />
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Description</label>
                <textarea
                  className="form-control"
                  rows={4}
                  data-problem={!title.trim() && !description.trim()} aria-label="Description" value={description}
                  maxLength={4096}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <TextRow label="Title URL" value={url} onChange={setUrl} placeholder="https://..." />
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Color</label>
                <input
                  type="color"
                  className="form-control form-control-color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                />
              </div>
            </>,
            !title.trim() && !description.trim() ? 'Add a title or description.' : undefined,
          ),
          step(
            'Show an author?',
            'Add an optional name, link and icon.',
            authorName || 'None',
            <>
              {' '}
              <TextRow label="Author Name" value={authorName} onChange={setAuthorName} maxLength={256} />
              <TextRow label="Author URL" value={authorUrl} onChange={setAuthorUrl} placeholder="https://..." />
              <ImageUrlRow
                label="Author Icon"
                value={authorIcon}
                onChange={setAuthorIcon}
                onUpload={() => startUpload('author_icon')}
              />
            </>,
          ),
          step(
            'Add images?',
            'Use a URL or upload an image to your library.',
            [thumbnailUrl, imageUrl].filter(Boolean).length + ' images',
            <>
              {' '}
              <ImageUrlRow
                label="Thumbnail (small, top-right)"
                value={thumbnailUrl}
                onChange={setThumbnailUrl}
                onUpload={() => startUpload('thumbnail')}
              />
              <ImageUrlRow
                label="Image (large, below content)"
                value={imageUrl}
                onChange={setImageUrl}
                onUpload={() => startUpload('image')}
              />
            </>,
          ),
          step(
            'Add fields?',
            'Break extra information into labeled sections.',
            fields.length + ' fields',
            <>
              {' '}
              {fields.map((f, i) => (
                <div key={f.key} className="nested-control-group p-3 mb-3">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                    }}
                  >
                    <span className="small text-muted">Field {i + 1}</span>
                    <label
                      className="d-flex align-items-center gap-2 m-0"
                      style={{ fontSize: 13, cursor: 'pointer' }}
                    >
                      <input
                        type="checkbox"
                        className="form-check-input m-0"
                        checked={!!f.inline}
                        onChange={(e) =>
                          setFields(fields.map((x, j) => (j === i ? { ...x, inline: e.target.checked } : x)))
                        }
                      />
                      Inline
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove field ${i + 1}`}
                      onClick={() => setFields(fields.filter((_, j) => j !== i))}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        display: 'flex',
                      }}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <label className="required-label" htmlFor={"embed-f.name-" + i}>Field name</label>
                  <input
                    className="form-control mb-2"
                    type="text"
                    placeholder="Field name"
                    maxLength={256}
                    id={"embed-f.name-" + i} required data-problem={!f.name.trim()}
                    value={f.name}
                    onChange={(e) =>
                      setFields(fields.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
                    }
                  />
                  <label className="required-label" htmlFor={"embed-f.value-" + i}>Field value</label>
                  <textarea
                    className="form-control"
                    rows={2}
                    placeholder="Field value"
                    maxLength={1024}
                    id={"embed-f.value-" + i} required data-problem={!f.value.trim()}
                    value={f.value}
                    onChange={(e) =>
                      setFields(fields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))
                    }
                  />
                </div>
              ))}
              <button
                className="btn btn-sm"
                style={{
                  border: '1px solid var(--border-light)',
                  color: 'var(--text-primary)',
                  background: 'transparent',
                }}
                onClick={() =>
                  setFields([...fields, { key: crypto.randomUUID(), name: '', value: '', inline: false }])
                }
              >
                <Plus size={14} style={{ verticalAlign: '-0.125em' }} /> Add Field
              </button>
            </>,
            fields.some(f => !f.name.trim() || !f.value.trim()) ? 'Fill in both parts of each field or remove it.' : undefined,
          ),
          step(
            'Include a footer?',
            'Add a note, icon or timestamp.',
            footerText || (includeTimestamp ? 'Timestamp' : 'None'),
            <>
              {' '}
              <TextRow label="Footer Text" value={footerText} onChange={setFooterText} maxLength={2048} />
              <ImageUrlRow
                label="Footer Icon"
                value={footerIcon}
                onChange={setFooterIcon}
                onUpload={() => startUpload('footer_icon')}
              />
              <label className="d-flex align-items-center gap-2 m-0" style={{ fontSize: 14, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  className="form-check-input m-0"
                  checked={includeTimestamp}
                  onChange={(e) => setIncludeTimestamp(e.target.checked)}
                />
                Include timestamp
              </label>
            </>,
          ),
          step(
            'Add link buttons?',
            'Each button needs a name and a URL.',
            buttons.length + ' links',
            <>
              {' '}
              {buttons.map((b, i) => (
                <div key={b.key} className="nested-control-group p-3 mb-3">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Button {i + 1}</span>
                    <button
                      type="button"
                      aria-label={`Remove link button ${i + 1}`}
                      onClick={() => setButtons(buttons.filter((_, j) => j !== i))}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        display: 'flex',
                      }}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <label className="required-label" htmlFor={"embed-b.label-" + i}>Link text</label>
                  <input
                    className="form-control mb-2"
                    type="text"
                    placeholder="Click here!"
                    maxLength={80}
                    id={"embed-b.label-" + i} required data-problem={!b.label.trim()}
                    value={b.label}
                    onChange={(e) =>
                      setButtons(buttons.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                    }
                  />
                  <label className="required-label" htmlFor={"embed-b.url-" + i}>Link URL</label>
                  <input
                    className="form-control mb-2"
                    type="url"
                    placeholder="https://example.com (HTTPS required)"
                    id={"embed-b.url-" + i} required data-problem={!b.url.trim()}
                    value={b.url}
                    onChange={(e) =>
                      setButtons(buttons.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))
                    }
                  />
                  <div className="mb-2">
                    <label className="form-label mb-2 d-block">Emoji (optional)</label>
                    <EmojiPickerField
                      value={b.emoji}
                      onPick={() => setEmojiTargetKey(b.key)}
                      onClear={() =>
                        setButtons((current) =>
                          current.map((button) =>
                            button.key === b.key ? { ...button, emoji: undefined } : button,
                          ),
                        )
                      }
                    />
                  </div>
                </div>
              ))}
              <button
                className="btn btn-sm"
                disabled={buttons.length >= 25}
                style={{
                  border: '1px solid var(--border-light)',
                  color: 'var(--text-primary)',
                  background: 'transparent',
                }}
                onClick={() => setButtons([...buttons, { key: crypto.randomUUID(), label: '', url: '' }])}
              >
                <Plus size={14} style={{ verticalAlign: '-0.125em' }} /> Add Button
              </button>
              <EmojiPicker
                open={emojiTargetKey !== null}
                onClose={() => setEmojiTargetKey(null)}
                onSelect={(emoji) => {
                  setButtons((current) =>
                    current.map((button) => (button.key === emojiTargetKey ? { ...button, emoji } : button)),
                  );
                  setEmojiTargetKey(null);
                }}
                serverEmojis={serverEmojis}
                usedEmojis={[]}
              />
            </>,
            buttons.some((b) => !b.label.trim() || !b.url.trim())
              ? 'Complete or remove each link button.'
              : undefined,
          ),
          postingChannel(textChannels, channelId, setChannelId, false),
        ]}
      />
    </div>
  );
};

const TextRow: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  invalid?: boolean;
  maxLength?: number;
}> = ({ label, value, onChange, placeholder, maxLength, invalid }) => (
  <div className="mb-3">
    <label className="form-label mb-2 d-block">{label}</label>
    <input
      className="form-control"
      type="text"
      aria-label={label}
      data-problem={invalid}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);

const ImageUrlRow: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  onUpload: () => void;
}> = ({ label, value, onChange, onUpload }) => (
  <div className="mb-3">
    <label className="form-label mb-2 d-block">{label}</label>
    <div style={{ display: 'flex', gap: 8 }}>
      <input
        className="form-control"
        type="url"
        value={value}
        placeholder="https://... or upload"
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        className="btn"
        onClick={onUpload}
        title="Upload image"
        style={{
          border: '1px solid var(--border-light)',
          color: 'var(--text-primary)',
          background: 'transparent',
          flexShrink: 0,
        }}
      >
        <Upload size={15} />
      </button>
    </div>
    {value && (
      <img src={value} alt="" style={{ marginTop: 8, maxHeight: 60, borderRadius: 6, display: 'block' }} />
    )}
  </div>
);
