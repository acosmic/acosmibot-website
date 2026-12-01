import React, { useEffect, useState } from 'react';
import type { StreamAlertAnimationNames, StreamAlertAsset, StreamAlertCanvas, StreamAlertDesign, StreamAlertLayer, StreamAlertType } from '@/api/streamAlerts';
import {
  canAddLayer,
  designLength,
  fieldLayerIndex,
  formatLength,
  formatSize,
  hasVideoLayer,
  newDesign,
  newLayerId,
  newMediaLayer,
  newTextDesign,
  newTextLayer,
  nextTextTemplate,
  rescaleDesign,
  sameSize,
} from '@/utils/streamAlertDesigns';
import { DesignStage } from './DesignStage';
import { FieldError } from './FieldError';
import { LayerList } from './LayerList';
import { LayerProperties } from './LayerProperties';
import { QuickUpload } from './assetUpload';
import { useDesignFonts } from './designFonts';
import './StreamAlertDesigns.css';

/** Design fields the editor has an input for, outside the layers. */
const TOP_FIELDS = ['canvas', 'duration_ms', 'sound', 'sound_volume', 'layers'];

/**
 * The Custom style: up to 12 layers (videos, pictures and texts) placed at exact pixels of the
 * canvas, with their own timing. The page owns the design and saves it with the rest of the
 * alert; this only edits it.
 */
export const CustomDesignEditor: React.FC<{
  accountId: number;
  kind: StreamAlertType;
  design: StreamAlertDesign | null;
  onChange: (next: StreamAlertDesign | null) => void;
  assets: StreamAlertAsset[];
  assetsLoading: boolean;
  /** The account's canvas (General settings). New designs are made for it. */
  canvas: StreamAlertCanvas;
  fonts: string[];
  variables: string[];
  names: StreamAlertAnimationNames;
  /** Sample text for each variable, as the stage fills the templates. */
  values: Record<string, string>;
  /** The problem for a design field ("layers.0.template", "duration_ms"), or null. */
  problem: (field: string) => string | null;
  /** A layer the page wants opened, such as the one a refused save is about. */
  focusLayer?: number | null;
}> = ({ accountId, kind, design, onChange, assets, assetsLoading, canvas, fonts, variables, names, values, problem, focusLayer }) => {
  const [selected, setSelected] = useState<string | null>(design?.layers[design.layers.length - 1]?.id ?? null);
  const [time, setTime] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [startWith, setStartWith] = useState('');
  const [adding, setAdding] = useState(false);
  const [addPick, setAddPick] = useState('');
  const fontsVersion = useDesignFonts(fonts, assets);

  const readyMedia = assets.filter((asset) => asset.status === 'ready' && asset.url && (asset.kind === 'video' || asset.kind === 'image'));
  const readySounds = assets.filter((asset) => asset.status === 'ready' && asset.url && asset.kind === 'sound');
  const length = design ? designLength(design, assets) : 0;

  // A new kind (or a change of length) starts the scrubber in the middle, where the text usually shows.
  const lengthKey = `${kind}:${length}`;
  useEffect(() => { setTime(Math.round(length / 2)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [lengthKey]);
  useEffect(() => {
    if (focusLayer === null || focusLayer === undefined || !design?.layers[focusLayer]) return;
    setSelected(design.layers[focusLayer].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusLayer]);
  useEffect(() => {
    if (design && selected !== null && !design.layers.some((layer) => layer.id === selected)) setSelected(design.layers[design.layers.length - 1]?.id ?? null);
  }, [design, selected]);

  const start = (next: StreamAlertDesign) => {
    onChange(next);
    setSelected(next.layers[next.layers.length - 1]?.id ?? null);
  };

  if (!design) {
    return (
      <div className="stream-designs__builtin">
        <p><strong>No custom design yet.</strong></p>
        <p className="stream-props__hint">Your canvas is {formatSize(canvas)}. A video or picture starts at its own size in the middle, with the message above it.</p>
        {readyMedia.length === 0 ? (
          <p className="stream-accounts__empty">
            {assetsLoading ? 'Loading the media library…' : 'Upload a video or a picture to start, or start with text only.'}
          </p>
        ) : (
          <div className="stream-designs__start">
            <label className="stream-props__field">
              <span>Start with</span>
              <select className="form-control" value={startWith || String(readyMedia[0].id)} onChange={(event) => setStartWith(event.target.value)}>
                {readyMedia.map((asset) => <option key={asset.id} value={asset.id}>{asset.original_name}</option>)}
              </select>
            </label>
            <button
              type="button"
              className="is-primary"
              onClick={() => start(newDesign(kind, readyMedia.find((asset) => String(asset.id) === startWith) ?? readyMedia[0], canvas))}
            >
              Make a custom design
            </button>
          </div>
        )}
        {!assetsLoading && (
          <QuickUpload accountId={accountId} assets={assets} purpose="media" onReady={(asset) => start(newDesign(kind, asset, canvas))} />
        )}
        <div className="stream-designs__actions">
          <button type="button" onClick={() => start(newTextDesign(kind, canvas))}>Start with text only</button>
        </div>
        <FieldError id="stream-design-missing" text={problem('')} />
      </div>
    );
  }

  const change = (next: StreamAlertDesign) => onChange(next);
  const selectedIndex = design.layers.findIndex((layer) => layer.id === selected);
  const selectedLayer = selectedIndex >= 0 ? design.layers[selectedIndex] : null;
  const ids = design.layers.map((layer) => layer.id);
  const textBlocked = canAddLayer(design.layers, 'text');
  const mediaBlocked = canAddLayer(design.layers, 'media');
  const video = hasVideoLayer(design.layers);

  const addLayer = (layer: StreamAlertLayer) => {
    change({ ...design, layers: [...design.layers, layer] });
    setSelected(layer.id);
    setHidden((list) => list.filter((id) => id !== layer.id));
  };
  const addText = () => {
    if (textBlocked) return;
    const layer = newTextLayer(design.canvas, newLayerId(ids), nextTextTemplate(kind, design.layers));
    addLayer({ ...layer, appear_ms: Math.min(Math.round(time), 29000) });
  };
  const addMedia = (asset: StreamAlertAsset) => {
    if (mediaBlocked) return;
    addLayer(newMediaLayer(asset, design.canvas, newLayerId(ids)));
    setAdding(false);
  };
  const changeLayer = (layer: StreamAlertLayer) => change({ ...design, layers: design.layers.map((item) => (item.id === layer.id ? layer : item)) });
  const layerProblem = (index: number) => (name: string) => problem(`layers.${index}.${name}`);
  const hasProblem = (index: number) => [
    'id', 'x', 'y', 'w', 'h', 'video', 'image', 'volume', 'show', 'hide', 'template', 'font', 'size', 'color', 'highlight',
    'outline.color', 'outline.width', 'background.color', 'background.opacity', 'background.padding', 'background.radius',
    'appear_ms', 'disappear_ms', 'intro', 'loop', 'outro', '',
  ].some((name) => Boolean(problem(name ? `layers.${index}.${name}` : `layers.${index}`)));

  return (
    <div className="stream-designs stream-designs__panel">
      {!sameSize(design.canvas, canvas) && (
        <div className="stream-designs__note" role="note">
          <p>
            This design was made for a {formatSize(design.canvas)} canvas. Your canvas is {formatSize(canvas)}, so OBS scales the design to fit it.
          </p>
          <button type="button" onClick={() => change(rescaleDesign(design, canvas))}>Resize the design to {formatSize(canvas)}</button>
        </div>
      )}
      <FieldError id="stream-design-canvas" text={problem('canvas')} />

      <div className="stream-designs__design">
        <div className="stream-props__field">
          <span>Length</span>
          <label className="stream-props__check">
            <input
              type="checkbox"
              checked={design.duration_ms === null}
              disabled={!video && design.duration_ms !== null}
              onChange={(event) => change({ ...design, duration_ms: event.target.checked ? null : Math.min(30000, Math.max(1000, Math.round(length / 500) * 500)) })}
            />
            <span>Until the video ends{design.duration_ms === null && video ? ` (${formatLength(length)})` : ''}</span>
          </label>
          {design.duration_ms !== null && (
            <label className="stream-props__field">
              <span>Shows for (seconds)</span>
              <input
                className="form-control"
                type="number"
                min={1}
                max={30}
                step={0.5}
                value={design.duration_ms / 1000}
                aria-invalid={Boolean(problem('duration_ms'))}
                aria-describedby={problem('duration_ms') ? 'stream-design-duration' : undefined}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (event.target.value !== '' && Number.isFinite(value)) change({ ...design, duration_ms: Math.round(value * 1000) });
                }}
              />
            </label>
          )}
          {!video && <small className="stream-props__hint">Only a video layer can set the length, so type how many seconds to show it.</small>}
          <FieldError id="stream-design-duration" text={problem('duration_ms')} />
        </div>
        <div className="stream-designs__pick">
          <label className="stream-props__field">
            <span>Extra sound (plays once at the start)</span>
            <select
              className="form-control"
              value={design.sound === null ? '' : String(design.sound)}
              aria-invalid={Boolean(problem('sound'))}
              aria-describedby={problem('sound') ? 'stream-design-sound' : undefined}
              onChange={(event) => change({ ...design, sound: event.target.value ? Number(event.target.value) : null })}
            >
              <option value="">None</option>
              {design.sound !== null && !readySounds.some((asset) => asset.id === design.sound) && <option value={String(design.sound)}>A sound that is not ready</option>}
              {readySounds.map((asset) => <option key={asset.id} value={asset.id}>{asset.original_name}</option>)}
            </select>
            <FieldError id="stream-design-sound" text={problem('sound')} />
          </label>
          {!assetsLoading && <QuickUpload accountId={accountId} assets={assets} purpose="sound" onReady={(asset) => change({ ...design, sound: asset.id })} />}
          {design.sound !== null && (
            <label className="stream-props__field">
              <span>Sound volume: {Math.round(design.sound_volume * 100)}%</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(design.sound_volume * 100)}
                aria-valuetext={`${Math.round(design.sound_volume * 100)}%`}
                onChange={(event) => change({ ...design, sound_volume: Number(event.target.value) / 100 })}
              />
              <FieldError id="stream-design-sound-volume" text={problem('sound_volume')} />
            </label>
          )}
        </div>
      </div>

      <div className="stream-designs__work">
        <div className="stream-designs__stage">
          <DesignStage
            design={design}
            assets={assets}
            length={length}
            time={time}
            onTime={setTime}
            values={values}
            selected={selected}
            onSelect={setSelected}
            hidden={hidden}
            onChange={change}
            fontsVersion={fontsVersion}
          />
        </div>

        <div className="stream-designs__side">
          <div className="stream-designs__actions">
            <button type="button" disabled={Boolean(textBlocked)} onClick={addText}>{textBlocked ? 'No more text layers' : 'Add text'}</button>
            <button type="button" aria-expanded={adding} disabled={Boolean(mediaBlocked)} onClick={() => setAdding(!adding)}>
              {mediaBlocked ? 'No more videos or pictures' : 'Add video or picture'}
            </button>
          </div>
          {(textBlocked || mediaBlocked) && <p className="stream-props__hint">{mediaBlocked ?? textBlocked}</p>}
          {adding && !mediaBlocked && (
            <div className="stream-designs__add" role="group" aria-label="Add a video or picture">
              {readyMedia.length > 0 && (
                <div className="stream-designs__add-row">
                  <label className="stream-props__field">
                    <span>From your media library</span>
                    <select className="form-control" value={addPick || String(readyMedia[0].id)} onChange={(event) => setAddPick(event.target.value)}>
                      {readyMedia.map((asset) => <option key={asset.id} value={asset.id}>{asset.original_name}{asset.kind === 'video' ? ` (${formatLength(asset.duration_ms)})` : ''}</option>)}
                    </select>
                  </label>
                  <button type="button" className="is-primary" onClick={() => addMedia(readyMedia.find((asset) => String(asset.id) === addPick) ?? readyMedia[0])}>Add it</button>
                </div>
              )}
              <QuickUpload accountId={accountId} assets={assets} purpose="media" onReady={addMedia} />
            </div>
          )}
          <FieldError id="stream-design-layers" text={problem('layers')} />
          <LayerList
            design={design}
            assets={assets}
            selected={selected}
            onSelect={setSelected}
            hidden={hidden}
            onToggleHidden={(id) => setHidden((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]))}
            onChange={change}
            hasProblem={hasProblem}
          />
          <p className="stream-props__hint">Layers higher in the list are drawn over the ones below. Hide only hides a layer here, while you edit.</p>
          {selectedLayer ? (
            <LayerProperties
              key={selectedLayer.id}
              accountId={accountId}
              index={selectedIndex}
              layer={selectedLayer}
              kind={kind}
              canvas={design.canvas}
              assets={assets}
              variables={variables}
              fonts={fonts}
              names={names}
              time={time}
              length={length}
              problem={layerProblem(selectedIndex)}
              onChange={changeLayer}
            />
          ) : (
            <p className="stream-accounts__empty">
              {design.layers.length === 0 ? 'No layers yet. Add text, or a video or picture.' : 'Pick a layer on the stage or in the list to change it.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

/** Which layer a design field is about, and whether the editor has an input for the field. */
export function designFieldOwner(field: string): { layer: number | null; known: boolean } {
  const layer = fieldLayerIndex(field);
  if (layer !== null) return { layer, known: true };
  return { layer: null, known: TOP_FIELDS.includes(field) };
}
