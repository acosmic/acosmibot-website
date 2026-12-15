import { TemplateInput } from '@/features/setup/TemplateField';
import React, { useRef } from 'react';
import type {
  StreamAlertAnimationNames,
  StreamAlertAsset,
  StreamAlertCanvas,
  StreamAlertLayer,
  StreamAlertMediaLayer,
  StreamAlertTextLayer,
  StreamAlertType,
} from '@/api/streamAlerts';
import {
  actualSize,
  centreLayer,
  chipVariables,
  fontCss,
  formatLength,
  formatSize,
  insertAtCursor,
  MAX_TEMPLATE_LENGTH,
  mediaNaturalSize,
  setLayerGeometry,
  templateProblem,
  uploadedFontFamily,
  variableLabel,
} from '@/utils/streamAlertDesigns';
import { nameLabel } from '@/utils/streamAlertBox';
import { QuickUpload } from './assetUpload';
import { layerAsset, layerColour, layerRatio } from './DesignStage';
import { FieldError } from './FieldError';
import { layerTitle } from './LayerList';

const ALIGNS: { value: StreamAlertTextLayer['align']; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Centre' },
  { value: 'right', label: 'Right' },
];

const seconds = (ms: number) => Math.round(ms / 100) / 10;
const toMs = (value: string) => {
  const number = Number(value);
  return value.trim() !== '' && Number.isFinite(number) ? Math.round(number * 1000) : null;
};
const typedNumber = (value: string) => (value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null);

/** A colour picker with its code beside it. */
const ColourField: React.FC<{ label: string; value: string; id: string; problem: string | null; onChange: (value: string) => void }> = ({ label, value, id, problem, onChange }) => (
  <div className="stream-props__field">
    <span id={`${id}-label`}>{label}</span>
    <span className="stream-props__colour">
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'} aria-labelledby={`${id}-label`} onChange={(event) => onChange(event.target.value)} />
      <input
        className="form-control"
        value={value}
        maxLength={7}
        aria-label={`${label} code`}
        aria-invalid={Boolean(problem)}
        aria-describedby={problem ? id : undefined}
        onChange={(event) => onChange(event.target.value.trim())}
      />
    </span>
    <FieldError id={id} text={problem} />
  </div>
);

/** A number input that ignores an empty box instead of saving zero. */
const NumberField: React.FC<{
  label: string; value: number; id: string; problem: string | null; min?: number; max?: number; step?: number;
  onValue: (value: number) => void;
}> = ({ label, value, id, problem, min, max, step = 1, onValue }) => (
  <label className="stream-props__field">
    <span>{label}</span>
    <input
      className="form-control"
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={Number.isFinite(value) ? value : ''}
      aria-invalid={Boolean(problem)}
      aria-describedby={problem ? id : undefined}
      onChange={(event) => { const typed = typedNumber(event.target.value); if (typed !== null) onValue(typed); }}
    />
    <FieldError id={id} text={problem} />
  </label>
);

/**
 * Everything about the selected layer: exact position and size in canvas pixels, when it shows,
 * and for a video or picture its file, volume and animations; for text the text builder.
 */
export const LayerProperties: React.FC<{
  accountId: number;
  index: number;
  layer: StreamAlertLayer;
  kind: StreamAlertType;
  canvas: StreamAlertCanvas;
  assets: StreamAlertAsset[];
  variables: string[];
  fonts: string[];
  names: StreamAlertAnimationNames;
  time: number;
  length: number;
  /** The error for a field of this layer ("template", "outline.width", ...), or null. */
  problem: (name: string) => string | null;
  onChange: (next: StreamAlertLayer) => void;
}> = ({ accountId, index, layer, kind, canvas, assets, variables, fonts, names, time, length, problem, onChange }) => {
  const id = (name: string) => `stream-layer-${layer.id}-${name.replace(/\./g, '-')}`;
  const ratio = layerRatio(layer, assets);
  const asset = layerAsset(layer, assets);
  const geometry = (field: 'x' | 'y' | 'w' | 'h', value: number) => onChange(setLayerGeometry(layer, field, value, ratio));

  return (
    <div className="stream-props" style={{ '--box-colour': layerColour(index) } as React.CSSProperties}>
      <div className="stream-props__head">
        <strong>Layer {index + 1}</strong>
        <span className="stream-props__hint">{layerTitle(layer, assets)}</span>
      </div>
      <FieldError id={id('id')} text={problem('id')} />

      <fieldset className="stream-props__set">
        <legend>Position and size</legend>
        <p className="stream-props__hint">In pixels of the {formatSize(canvas)} canvas, from the top left corner.</p>
        <div className="stream-props__grid is-four">
          <NumberField label="X" value={layer.x} id={id('x')} problem={problem('x')} onValue={(value) => geometry('x', value)} />
          <NumberField label="Y" value={layer.y} id={id('y')} problem={problem('y')} onValue={(value) => geometry('y', value)} />
          <NumberField label="Width" value={layer.w} id={id('w')} problem={problem('w')} min={1} onValue={(value) => geometry('w', value)} />
          <NumberField label="Height" value={layer.h} id={id('h')} problem={problem('h')} min={1} onValue={(value) => geometry('h', value)} />
        </div>
        {layer.type === 'media' && (
          <label className="stream-props__check">
            <input type="checkbox" checked={layer.keep_ratio} onChange={(event) => onChange({ ...layer, keep_ratio: event.target.checked })} />
            <span>Lock ratio (keep the file&apos;s shape)</span>
          </label>
        )}
        <div className="stream-props__toggles">
          {layer.type === 'media' && (
            <button type="button" onClick={() => onChange(actualSize(layer, asset))}>Actual size</button>
          )}
          <button type="button" onClick={() => onChange(centreLayer(layer, canvas))}>Centre</button>
        </div>
        {layer.type === 'media' && asset && (
          <p className="stream-props__hint">The file is {formatSize(mediaNaturalSize(asset))} pixels. Actual size shows it at exactly that size.</p>
        )}
      </fieldset>

      {layer.type === 'media'
        ? <MediaFields accountId={accountId} layer={layer} assets={assets} names={names} problem={problem} id={id} onChange={onChange} />
        : <TextFields accountId={accountId} layer={layer} kind={kind} assets={assets} variables={variables} fonts={fonts} names={names} problem={problem} id={id} onChange={onChange} />}

      <fieldset className="stream-props__set">
        <legend>When it shows</legend>
        <div className="stream-props__times">
          <div className="stream-props__time">
            <NumberField
              label="Appears at (seconds)"
              value={seconds(layer.appear_ms)}
              id={id('appear_ms')}
              problem={problem('appear_ms')}
              min={0}
              max={30}
              step={0.1}
              onValue={(value) => onChange({ ...layer, appear_ms: Math.round(value * 1000) })}
            />
            <button type="button" onClick={() => onChange({ ...layer, appear_ms: Math.round(time) })}>Appear at {formatLength(time)}</button>
          </div>
          <div className="stream-props__time">
            <label className="stream-props__field">
              <span>Disappears at (seconds)</span>
              <input
                className="form-control"
                type="number"
                min={0}
                max={30}
                step={0.1}
                disabled={layer.disappear_ms === null}
                value={layer.disappear_ms === null ? '' : seconds(layer.disappear_ms)}
                placeholder="At the end"
                aria-invalid={Boolean(problem('disappear_ms'))}
                aria-describedby={problem('disappear_ms') ? id('disappear_ms') : undefined}
                onChange={(event) => { const ms = toMs(event.target.value); if (ms !== null) onChange({ ...layer, disappear_ms: ms }); }}
              />
            </label>
            <button type="button" onClick={() => onChange({ ...layer, disappear_ms: Math.round(time) })}>Disappear at {formatLength(time)}</button>
            <label className="stream-props__check">
              <input
                type="checkbox"
                checked={layer.disappear_ms === null}
                onChange={(event) => onChange({ ...layer, disappear_ms: event.target.checked ? null : Math.max(layer.appear_ms + 500, Math.min(length, 30000)) })}
              />
              <span>Stays until the alert ends</span>
            </label>
            <FieldError id={id('disappear_ms')} text={problem('disappear_ms')} />
          </div>
        </div>
      </fieldset>
    </div>
  );
};

/** One of the animation name lists as a select, with a saved name the list lacks kept visible. */
const NameSelect: React.FC<{ label: string; value: string; options: readonly string[]; id: string; problem: string | null; onChange: (value: string) => void }> = ({
  label, value, options, id, problem, onChange,
}) => (
  <label className="stream-props__field">
    <span>{label}</span>
    <select className="form-control" value={value} aria-invalid={Boolean(problem)} aria-describedby={problem ? id : undefined} onChange={(event) => onChange(event.target.value)}>
      {!options.includes(value) && <option value={value}>{nameLabel(value)} (not available)</option>}
      {options.map((name) => <option key={name} value={name}>{nameLabel(name)}</option>)}
    </select>
    <FieldError id={id} text={problem} />
  </label>
);

const MediaFields: React.FC<{
  accountId: number;
  layer: StreamAlertMediaLayer;
  assets: StreamAlertAsset[];
  names: StreamAlertAnimationNames;
  problem: (name: string) => string | null;
  id: (name: string) => string;
  onChange: (next: StreamAlertLayer) => void;
}> = ({ accountId, layer, assets, names, problem, id, onChange }) => {
  const ready = assets.filter((asset) => asset.status === 'ready' && asset.url && (asset.kind === 'video' || asset.kind === 'image'));
  const fileId = layer.video ?? layer.image;
  const current = layerAsset(layer, assets);
  const pick = (value: string) => {
    const asset = ready.find((item) => String(item.id) === value);
    if (!asset) return;
    // A new file keeps the layer's place, at the new file's shape when the ratio is locked.
    const { width, height } = mediaNaturalSize(asset);
    const h = layer.keep_ratio ? Math.round((layer.w * height) / width * 10) / 10 : layer.h;
    onChange({ ...layer, video: asset.kind === 'video' ? asset.id : null, image: asset.kind === 'video' ? null : asset.id, h });
  };
  return (
    <fieldset className="stream-props__set">
      <legend>{layer.video !== null ? 'Video' : 'Picture'}</legend>
      <label className="stream-props__field">
        <span>File</span>
        <select
          className="form-control"
          value={fileId === null ? '' : String(fileId)}
          aria-invalid={Boolean(problem('video') || problem('image'))}
          aria-describedby={problem('video') || problem('image') ? id('video') : undefined}
          onChange={(event) => pick(event.target.value)}
        >
          {fileId === null && <option value="">Pick one</option>}
          {fileId !== null && !ready.some((asset) => asset.id === fileId) && <option value={String(fileId)}>{current?.original_name ?? 'A file that is gone'} (not ready)</option>}
          {ready.some((asset) => asset.kind === 'video') && (
            <optgroup label="Videos">
              {ready.filter((asset) => asset.kind === 'video').map((asset) => <option key={asset.id} value={asset.id}>{asset.original_name} ({formatLength(asset.duration_ms)})</option>)}
            </optgroup>
          )}
          {ready.some((asset) => asset.kind === 'image') && (
            <optgroup label="Pictures">
              {ready.filter((asset) => asset.kind === 'image').map((asset) => <option key={asset.id} value={asset.id}>{asset.original_name}</option>)}
            </optgroup>
          )}
        </select>
        <FieldError id={id('video')} text={problem('video') ?? problem('image')} />
      </label>
      <QuickUpload accountId={accountId} assets={assets} purpose="media" onReady={(asset) => pick(String(asset.id))} />
      {layer.video !== null && (
        <label className="stream-props__field">
          <span>Volume: {Math.round(layer.volume * 100)}%</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(layer.volume * 100)}
            aria-valuetext={`${Math.round(layer.volume * 100)}%`}
            onChange={(event) => onChange({ ...layer, volume: Number(event.target.value) / 100 })}
          />
          {current?.kind === 'video' && !current.has_audio && <small className="stream-props__hint">This video has no sound of its own.</small>}
          <FieldError id={id('volume')} text={problem('volume')} />
        </label>
      )}
      <div className="stream-props__grid">
        <NameSelect label="Comes in with" value={layer.show} options={names.show} id={id('show')} problem={problem('show')} onChange={(show) => onChange({ ...layer, show })} />
        <NameSelect label="Goes away with" value={layer.hide} options={names.hide} id={id('hide')} problem={problem('hide')} onChange={(hide) => onChange({ ...layer, hide })} />
      </div>
    </fieldset>
  );
};

const TextFields: React.FC<{
  accountId: number;
  layer: StreamAlertTextLayer;
  kind: StreamAlertType;
  assets: StreamAlertAsset[];
  variables: string[];
  fonts: string[];
  names: StreamAlertAnimationNames;
  problem: (name: string) => string | null;
  id: (name: string) => string;
  onChange: (next: StreamAlertLayer) => void;
}> = ({ accountId, layer, kind, assets, variables, fonts, names, problem, id, onChange }) => {
  const templateInput = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<StreamAlertTextLayer>) => onChange({ ...layer, ...patch });
  const uploadedFonts = assets.filter((asset) => asset.status === 'ready' && asset.url && asset.kind === 'font');
  const templateError = templateProblem(layer.template, kind, variables) ?? problem('template');
  const fontKnown = fonts.includes(layer.font) || uploadedFonts.some((asset) => `asset:${asset.id}` === layer.font);

  const insertVariable = (name: string) => {
    const input = templateInput.current;
    const next = insertAtCursor(layer.template, input?.selectionStart ?? null, input?.selectionEnd ?? null, `{${name}}`);
    set({ template: next.value });
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(next.caret, next.caret);
    });
  };
  const toggle = (key: string, label: React.ReactNode, on: boolean, flip: () => void) => (
    <button key={key} type="button" aria-pressed={on} className={on ? 'is-current' : ''} onClick={flip}>{label}</button>
  );

  return (
    <>
      <fieldset className="stream-props__set">
        <legend>Text</legend>
        <label className="stream-props__field">
          <span>What it says</span>
          <TemplateInput variables={variables.map(name => `{${name}}`)}
            ref={templateInput}
            className="form-control"
            value={layer.template}
            maxLength={MAX_TEMPLATE_LENGTH + 20}
            aria-invalid={Boolean(templateError)}
            aria-describedby={templateError ? id('template') : undefined}
            onChange={(event) => set({ template: event.target.value })}
          />
        </label>
        <div className="stream-props__chips" role="group" aria-label="Add a placeholder where the cursor is">
          {chipVariables(variables).map((name) => (
            <button
              key={name}
              type="button"
              title={`Add ${variableLabel(name).toLowerCase()}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertVariable(name)}
            >
              {`{${name}}`}
              <small>{variableLabel(name)}</small>
            </button>
          ))}
        </div>
        <FieldError id={id('template')} text={templateError} />
        <label className="stream-props__check">
          <input type="checkbox" checked={layer.fit === 'shrink'} onChange={(event) => set({ fit: event.target.checked ? 'shrink' : 'none' })} />
          <span>Make long text smaller so it fits the layer</span>
        </label>
      </fieldset>

      <fieldset className="stream-props__set">
        <legend>Font and colour</legend>
        <label className="stream-props__field">
          <span>Font</span>
          <select
            className="form-control"
            value={layer.font}
            style={{ fontFamily: fontCss(layer.font) }}
            aria-invalid={Boolean(problem('font'))}
            aria-describedby={problem('font') ? id('font') : undefined}
            onChange={(event) => set({ font: event.target.value })}
          >
            {!fontKnown && <option value={layer.font}>{layer.font} (not available)</option>}
            {fonts.map((font) => <option key={font} value={font} style={{ fontFamily: fontCss(font) }}>{font}</option>)}
            {uploadedFonts.length > 0 && (
              <optgroup label="Your fonts">
                {uploadedFonts.map((asset) => (
                  <option key={asset.id} value={`asset:${asset.id}`} style={{ fontFamily: `"${uploadedFontFamily(asset.id)}", sans-serif` }}>
                    {asset.font_family || asset.original_name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <FieldError id={id('font')} text={problem('font')} />
        </label>
        <QuickUpload accountId={accountId} assets={assets} purpose="font" onReady={(asset) => set({ font: `asset:${asset.id}` })} />
        <div className="stream-props__grid">
          <NumberField label="Size (px)" value={layer.size} id={id('size')} problem={problem('size')} min={8} max={800} onValue={(size) => set({ size: Math.round(size) })} />
          <ColourField label="Colour" value={layer.color} id={id('color')} problem={problem('color')} onChange={(color) => set({ color })} />
          <ColourField label="Placeholder colour" value={layer.highlight} id={id('highlight')} problem={problem('highlight')} onChange={(highlight) => set({ highlight })} />
        </div>
        <div className="stream-props__toggles" role="group" aria-label="Text style">
          {toggle('bold', <b>Bold</b>, layer.weight === 700, () => set({ weight: layer.weight === 700 ? 400 : 700 }))}
          {toggle('italic', <i>Italic</i>, layer.italic, () => set({ italic: !layer.italic }))}
          {toggle('shadow', 'Shadow', layer.shadow, () => set({ shadow: !layer.shadow }))}
        </div>
        <div className="stream-props__toggles" role="group" aria-label="Alignment">
          {ALIGNS.map((align) => toggle(align.value, align.label, layer.align === align.value, () => set({ align: align.value })))}
        </div>
      </fieldset>

      <fieldset className="stream-props__set">
        <legend>Outline and background</legend>
        <div className="stream-props__grid">
          <NumberField
            label="Outline width (px, 0 for none)"
            value={layer.outline.width}
            id={id('outline.width')}
            problem={problem('outline.width')}
            min={0}
            max={20}
            onValue={(width) => set({ outline: { ...layer.outline, width } })}
          />
          <ColourField label="Outline colour" value={layer.outline.color} id={id('outline.color')} problem={problem('outline.color')} onChange={(color) => set({ outline: { ...layer.outline, color } })} />
        </div>
        <label className="stream-props__check">
          <input
            type="checkbox"
            checked={layer.background !== null}
            onChange={(event) => set({ background: event.target.checked ? { color: '#000000', opacity: 0.6, padding: 24, radius: 16 } : null })}
          />
          <span>Box behind the text</span>
        </label>
        {layer.background && (
          <div className="stream-props__grid">
            <ColourField
              label="Box colour"
              value={layer.background.color}
              id={id('background.color')}
              problem={problem('background.color')}
              onChange={(color) => set({ background: { ...layer.background!, color } })}
            />
            <label className="stream-props__field">
              <span>Box opacity: {Math.round(layer.background.opacity * 100)}%</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(layer.background.opacity * 100)}
                aria-valuetext={`${Math.round(layer.background.opacity * 100)}%`}
                onChange={(event) => set({ background: { ...layer.background!, opacity: Number(event.target.value) / 100 } })}
              />
              <FieldError id={id('background.opacity')} text={problem('background.opacity')} />
            </label>
            <NumberField
              label="Space around the text (px)"
              value={layer.background.padding}
              id={id('background.padding')}
              problem={problem('background.padding')}
              min={0}
              max={200}
              onValue={(padding) => set({ background: { ...layer.background!, padding } })}
            />
            <NumberField
              label="Corner rounding (px)"
              value={layer.background.radius}
              id={id('background.radius')}
              problem={problem('background.radius')}
              min={0}
              max={200}
              onValue={(radius) => set({ background: { ...layer.background!, radius } })}
            />
          </div>
        )}
      </fieldset>

      <fieldset className="stream-props__set">
        <legend>Animations</legend>
        <div className="stream-props__grid">
          <NameSelect label="Comes in with" value={layer.intro} options={names.intro} id={id('intro')} problem={problem('intro')} onChange={(intro) => set({ intro })} />
          <NameSelect label="Letter animation" value={layer.loop} options={names.loop} id={id('loop')} problem={problem('loop')} onChange={(loop) => set({ loop })} />
          <NameSelect label="Goes away with" value={layer.outro} options={names.outro} id={id('outro')} problem={problem('outro')} onChange={(outro) => set({ outro })} />
        </div>
      </fieldset>
    </>
  );
};
