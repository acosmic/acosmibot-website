import React from 'react';
import type { StreamAlertAsset, StreamAlertDesign, StreamAlertLayer } from '@/api/streamAlerts';
import { canAddLayer, duplicateLayer, formatLength, moveLayerInList } from '@/utils/streamAlertDesigns';
import { layerAsset, layerColour } from './DesignStage';

/** "Text: {follower} just followed!" or "Video: outline.webm", for the list and the properties heading. */
export function layerTitle(layer: StreamAlertLayer, assets: readonly StreamAlertAsset[]): string {
  if (layer.type === 'text') {
    const words = layer.template.trim() || 'Empty text';
    return `Text: ${words.length > 48 ? `${words.slice(0, 47)}…` : words}`;
  }
  const asset = layerAsset(layer, assets);
  return `${layer.video !== null ? 'Video' : 'Picture'}: ${asset?.original_name ?? 'a file that is gone'}`;
}

/**
 * The design's layers, top first (the top one is drawn over the others): pick one to change it,
 * hide it while editing, move it up or down, duplicate or delete it.
 */
export const LayerList: React.FC<{
  design: StreamAlertDesign;
  assets: StreamAlertAsset[];
  selected: string | null;
  onSelect: (id: string) => void;
  hidden: readonly string[];
  onToggleHidden: (id: string) => void;
  onChange: (next: StreamAlertDesign) => void;
  /** True when a layer has something to fix before saving. */
  hasProblem: (index: number) => boolean;
}> = ({ design, assets, selected, onSelect, hidden, onToggleHidden, onChange, hasProblem }) => {
  const rows = design.layers.map((layer, index) => ({ layer, index })).reverse();
  return (
    <ol className="stream-layers" aria-label="Layers, top first">
      {rows.map(({ layer, index }) => {
        const number = index + 1;
        const isHidden = hidden.includes(layer.id);
        const current = selected === layer.id;
        const times = `${formatLength(layer.appear_ms)} to ${layer.disappear_ms === null ? 'the end' : formatLength(layer.disappear_ms)}`;
        return (
          <li key={layer.id} className={`stream-layers__row${current ? ' is-current' : ''}`} style={{ '--box-colour': layerColour(index) } as React.CSSProperties}>
            <button type="button" className="stream-layers__pick" aria-pressed={current} onClick={() => onSelect(layer.id)}>
              <span className="stream-layers__tag" aria-hidden="true">{number}</span>
              <span className="stream-layers__about">
                <strong>{layerTitle(layer, assets)}</strong>
                <small>
                  Layer {number}, shows {times}
                  {isHidden ? '. Hidden while editing' : ''}
                  {hasProblem(index) ? '. Needs a fix' : ''}
                </small>
              </span>
            </button>
            <div className="stream-layers__tools" role="group" aria-label={`Layer ${number}`}>
              <button type="button" aria-pressed={isHidden} aria-label={isHidden ? `Show layer ${number} on the stage` : `Hide layer ${number} while editing`} onClick={() => onToggleHidden(layer.id)}>
                {isHidden ? 'Show' : 'Hide'}
              </button>
              <button type="button" aria-label={`Move layer ${number} up`} disabled={index === design.layers.length - 1} onClick={() => onChange(moveLayerInList(design, index, 1))}>Up</button>
              <button type="button" aria-label={`Move layer ${number} down`} disabled={index === 0} onClick={() => onChange(moveLayerInList(design, index, -1))}>Down</button>
              <button
                type="button"
                aria-label={`Duplicate layer ${number}`}
                disabled={Boolean(canAddLayer(design.layers, layer.type))}
                title={canAddLayer(design.layers, layer.type) ?? undefined}
                onClick={() => {
                  const next = duplicateLayer(design, index);
                  if (next) { onChange(next); onSelect(next.layers[index + 1].id); }
                }}
              >
                Copy
              </button>
              <button type="button" className="is-danger" aria-label={`Delete layer ${number}`} onClick={() => onChange({ ...design, layers: design.layers.filter((item) => item.id !== layer.id) })}>
                Delete
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
};
