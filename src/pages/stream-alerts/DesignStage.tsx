import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StreamAlertAsset, StreamAlertDesign, StreamAlertLayer, StreamAlertTextLayer } from '@/api/streamAlerts';
import {
  arrowStep,
  fontCss,
  formatLength,
  formatSize,
  layerVisibleAt,
  mediaNaturalSize,
  moveLayer,
  resizeLayer,
  screenToStage,
  shrinkToFit,
  stageScaleFor,
  templateParts,
  timelinePercent,
} from '@/utils/streamAlertDesigns';

/** One colour per layer position, used on the stage outline, the layer list and the timeline markers. */
export const LAYER_COLOURS = ['#22d3ee', '#f472b6', '#fbbf24', '#4ade80', '#a78bfa', '#fb923c', '#38bdf8', '#f87171', '#34d399', '#e879f9', '#facc15', '#60a5fa'];
export const layerColour = (index: number) => LAYER_COLOURS[index % LAYER_COLOURS.length];

export type Zoom = 'fit' | 0.5 | 1;
const ZOOMS: { value: Zoom; label: string }[] = [
  { value: 'fit', label: 'Fit' },
  { value: 0.5, label: '50%' },
  { value: 1, label: '100%' },
];

type Drag = { what: 'move' | 'resize'; id: string; pointerId: number; startX: number; startY: number; start: StreamAlertLayer };

/** The file a media layer shows, from the library. */
export const layerAsset = (layer: StreamAlertLayer, assets: readonly StreamAlertAsset[]) => (
  layer.type === 'media' ? assets.find((asset) => asset.id === (layer.video ?? layer.image)) ?? null : null
);

/** Width over height that resizing keeps: the file's own shape while Lock ratio is on, else none. */
export function layerRatio(layer: StreamAlertLayer, assets: readonly StreamAlertAsset[]): number | null {
  if (layer.type !== 'media' || !layer.keep_ratio) return null;
  const asset = layerAsset(layer, assets);
  const { width, height } = asset ? mediaNaturalSize(asset) : { width: layer.w, height: layer.h };
  return width > 0 && height > 0 ? width / height : null;
}

const rgba = (hex: string, alpha: number) => {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return `rgba(0, 0, 0, ${alpha})`;
  return `rgba(${parseInt(match[1], 16)}, ${parseInt(match[2], 16)}, ${parseInt(match[3], 16)}, ${alpha})`;
};

/** A text layer's words, its placeholders in the highlight colour, made smaller until they fit when the layer says so. */
const LayerText: React.FC<{ layer: StreamAlertTextLayer; values: Record<string, string>; fontsVersion: number }> = ({ layer, values, fontsVersion }) => {
  const ref = useRef<HTMLDivElement>(null);
  const parts = templateParts(layer.template, values);
  const content = parts.map((part) => part.text).join('');
  useLayoutEffect(() => {
    const element = ref.current;
    const box = element?.parentElement;
    if (!element || !box) return;
    if (layer.fit !== 'shrink') {
      element.style.fontSize = `${layer.size}px`;
      return;
    }
    // Inside the padded area: a background box keeps its padding around the text.
    const style = getComputedStyle(box);
    const room = box.clientHeight - parseFloat(style.paddingTop || '0') - parseFloat(style.paddingBottom || '0');
    const fits = (size: number) => {
      element.style.fontSize = `${size}px`;
      return element.scrollWidth <= element.clientWidth + 1 && element.offsetHeight <= room + 1;
    };
    element.style.fontSize = `${shrinkToFit(layer.size, fits, 4)}px`;
  }, [layer.size, content, layer.fit, layer.font, layer.weight, layer.italic, layer.w, layer.h, layer.outline.width, layer.background, fontsVersion]);

  const stroke = layer.outline.width > 0 ? { WebkitTextStroke: `${layer.outline.width * 2}px ${layer.outline.color}`, paintOrder: 'stroke fill' } : {};
  return (
    <div
      ref={ref}
      className="stream-stage__text"
      style={{
        fontFamily: fontCss(layer.font),
        fontWeight: layer.weight,
        fontStyle: layer.italic ? 'italic' : 'normal',
        color: layer.color,
        textAlign: layer.align,
        textShadow: layer.shadow ? '0 0.04em 0.12em rgba(0, 0, 0, 0.75)' : 'none',
        ...stroke,
      } as React.CSSProperties}
    >
      {parts.map((part, index) => (part.variable ? <span key={index} style={{ color: layer.highlight }}>{part.text}</span> : <React.Fragment key={index}>{part.text}</React.Fragment>))}
    </div>
  );
};

/**
 * The design's canvas scaled to fit (or zoomed), with every layer drawn at its canvas pixels in
 * list order, plus the timeline under it. Everything here is in canvas pixels: the whole canvas
 * is drawn at full size and scaled down, so text wraps as it will in OBS.
 */
export const DesignStage: React.FC<{
  design: StreamAlertDesign;
  assets: StreamAlertAsset[];
  /** How long the alert lasts, in ms. */
  length: number;
  time: number;
  onTime: (ms: number) => void;
  /** Sample text for each variable. */
  values: Record<string, string>;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Layers hidden while editing (the eye in the layer list). */
  hidden: readonly string[];
  onChange: (next: StreamAlertDesign) => void;
  fontsVersion: number;
}> = ({ design, assets, length, time, onTime, values, selected, onSelect, hidden, onChange, fontsVersion }) => {
  const outer = useRef<HTMLDivElement>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const drag = useRef<Drag | null>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [playing, setPlaying] = useState(false);
  const clock = useRef<{ frame: number | null; startedAt: number; from: number }>({ frame: null, startedAt: 0, from: 0 });
  const { canvas } = design;

  useLayoutEffect(() => {
    const element = outer.current;
    if (!element) return undefined;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const scale = zoom === 'fit' ? stageScaleFor(width, canvas.width) : zoom;
  const selectedLayer = design.layers.find((layer) => layer.id === selected) ?? null;

  // Zoomed in, the stage box shows the selected layer (or the middle) rather than the top left corner.
  useLayoutEffect(() => {
    const element = outer.current;
    if (!element || zoom === 'fit') return;
    const focus = selectedLayer ?? { x: 0, y: 0, w: canvas.width, h: canvas.height };
    element.scrollLeft = Math.max(0, (focus.x + focus.w / 2) * scale - element.clientWidth / 2);
    element.scrollTop = Math.max(0, (focus.y + focus.h / 2) * scale - element.clientHeight / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  /** Each video shows its own frame for the time: a layer's video starts when the layer appears. */
  const syncVideos = useCallback((ms: number, running: boolean) => {
    for (const layer of design.layers) {
      if (layer.type !== 'media' || layer.video === null) continue;
      const element = videos.current.get(layer.id);
      if (!element) continue;
      const target = Math.max(0, (ms - layer.appear_ms) / 1000);
      const shown = layerVisibleAt(layer, ms);
      if (running && shown) {
        if (Math.abs(element.currentTime - target) > 0.3) {
          try { element.currentTime = target; } catch { /* not seekable yet */ }
        }
        if (element.paused) element.play().catch(() => { /* muted autoplay can still be refused */ });
      } else {
        if (!element.paused) element.pause();
        if (Math.abs(element.currentTime - target) > 0.02) {
          try { element.currentTime = target; } catch { /* not seekable yet */ }
        }
      }
    }
  }, [design.layers]);

  useEffect(() => { if (!playing) syncVideos(time, false); }, [time, playing, syncVideos]);

  const stopClock = useCallback(() => {
    if (clock.current.frame !== null) cancelAnimationFrame(clock.current.frame);
    clock.current.frame = null;
  }, []);
  useEffect(() => () => stopClock(), [stopClock]);

  const pause = () => {
    stopClock();
    setPlaying(false);
    for (const element of videos.current.values()) element.pause();
  };
  const play = () => {
    const from = time >= length ? 0 : time;
    clock.current = { frame: null, startedAt: performance.now(), from };
    setPlaying(true);
    const tick = () => {
      const now = Math.min(length, clock.current.from + (performance.now() - clock.current.startedAt));
      onTime(Math.round(now));
      syncVideos(now, true);
      if (now >= length) { pause(); return; }
      clock.current.frame = requestAnimationFrame(tick);
    };
    clock.current.frame = requestAnimationFrame(tick);
  };

  const replaceLayer = (base: StreamAlertDesign, layer: StreamAlertLayer) => onChange({ ...base, layers: base.layers.map((item) => (item.id === layer.id ? layer : item)) });

  const startDrag = (event: React.PointerEvent, what: Drag['what'], layer: StreamAlertLayer) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    onSelect(layer.id);
    drag.current = { what, id: layer.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, start: layer };
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const dx = screenToStage(event.clientX - current.startX, scale);
    const dy = screenToStage(event.clientY - current.startY, scale);
    const next = current.what === 'move' ? moveLayer(current.start, dx, dy) : resizeLayer(current.start, dx, dy, layerRatio(current.start, assets));
    replaceLayer(design, next);
  };
  const endDrag = (event: React.PointerEvent) => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  };

  const keyLayer = (event: React.KeyboardEvent, layer: StreamAlertLayer, what: Drag['what']) => {
    if (event.key === 'Escape') { onSelect(null); return; }
    const step = arrowStep(event.key, event.shiftKey, event.altKey);
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    replaceLayer(design, what === 'move' ? moveLayer(layer, step.dx, step.dy) : resizeLayer(layer, step.dx, step.dy, layerRatio(layer, assets)));
  };

  const markers = design.layers.flatMap((layer, index) => [
    { key: `a${layer.id}`, index, id: layer.id, ms: layer.appear_ms, kind: 'appear' as const },
    ...(layer.disappear_ms === null ? [] : [{ key: `d${layer.id}`, index, id: layer.id, ms: layer.disappear_ms, kind: 'disappear' as const }]),
  ]);

  return (
    <div className="stream-stage">
      <div className="stream-stage__tools">
        <span id="stream-stage-zoom-label">Zoom</span>
        <div className="stream-stage__zoom" role="group" aria-labelledby="stream-stage-zoom-label">
          {ZOOMS.map((item) => (
            <button key={String(item.value)} type="button" aria-pressed={zoom === item.value} className={zoom === item.value ? 'is-current' : ''} onClick={() => setZoom(item.value)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="stream-stage__outer" ref={outer}>
        <div className="stream-stage__sizer" style={{ width: canvas.width * scale, height: canvas.height * scale }}>
          <div
            className="stream-stage__world"
            style={{ width: canvas.width, height: canvas.height, transform: `scale(${scale})`, '--stage-scale': scale || 1 } as React.CSSProperties}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onPointerDown={(event) => { if (event.target === event.currentTarget) onSelect(null); }}
          >
            <span className="stream-stage__label">Your stream ({formatSize(canvas)})</span>
            {design.layers.length === 0 && <p className="stream-stage__empty">No layers yet. Add text or a video or picture.</p>}
            {design.layers.map((layer, index) => {
              if (hidden.includes(layer.id)) return null;
              const visible = layerVisibleAt(layer, time) && time < length;
              const isSelected = selected === layer.id;
              if (!visible && !isSelected) return null;
              const asset = layerAsset(layer, assets);
              const ready = asset && asset.status === 'ready' && asset.url ? asset : null;
              const name = layer.type === 'text' ? 'Text' : layer.video !== null ? 'Video' : 'Picture';
              const background: React.CSSProperties = layer.type === 'text' && layer.background
                ? { background: rgba(layer.background.color, layer.background.opacity), padding: layer.background.padding, borderRadius: layer.background.radius }
                : {};
              return (
                <div
                  key={layer.id}
                  className={`stream-stage__layer is-${layer.type}${isSelected ? ' is-selected' : ''}${visible ? '' : ' is-hidden'}`}
                  style={{ left: layer.x, top: layer.y, width: layer.w, height: layer.h, '--box-colour': layerColour(index), ...(visible ? background : {}) } as React.CSSProperties}
                  tabIndex={0}
                  role="group"
                  aria-label={`Layer ${index + 1}, ${name.toLowerCase()}, at ${Math.round(layer.x)}, ${Math.round(layer.y)}${visible ? '' : ', not shown at this time'}. Drag it, or use the arrow keys to move it. Shift moves further, Alt moves 1 pixel.`}
                  onPointerDown={(event) => startDrag(event, 'move', layer)}
                  onKeyDown={(event) => keyLayer(event, layer, 'move')}
                  onFocus={() => onSelect(layer.id)}
                >
                  {!visible && <span className="stream-stage__hidden-note">Not shown at this time</span>}
                  {visible && layer.type === 'text' && <LayerText layer={layer} values={values} fontsVersion={fontsVersion} />}
                  {visible && layer.type === 'media' && (ready ? (
                    layer.video !== null ? (
                      <video
                        ref={(element) => { if (element) videos.current.set(layer.id, element); else videos.current.delete(layer.id); }}
                        src={ready.url ?? undefined}
                        muted
                        playsInline
                        preload="auto"
                        aria-hidden="true"
                        style={{ objectFit: layer.keep_ratio ? 'contain' : 'fill' }}
                        onLoadedData={() => syncVideos(time, playing)}
                      />
                    ) : (
                      <img src={ready.url ?? undefined} alt="" draggable={false} style={{ objectFit: layer.keep_ratio ? 'contain' : 'fill' }} />
                    )
                  ) : <span className="stream-stage__hidden-note">This file is not ready, so it cannot be shown here.</span>)}
                  <span className="stream-stage__tag" aria-hidden="true">{index + 1}</span>
                  {isSelected && (
                    <span
                      className="stream-stage__handle"
                      tabIndex={0}
                      role="button"
                      aria-label={`Resize layer ${index + 1}. Use the arrow keys to make it wider, narrower, taller or shorter.`}
                      onPointerDown={(event) => startDrag(event, 'resize', layer)}
                      onKeyDown={(event) => keyLayer(event, layer, 'resize')}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="stream-timeline">
        <button type="button" onClick={playing ? pause : play} disabled={length <= 0}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <div className="stream-timeline__track">
          <input
            type="range"
            min={0}
            max={Math.max(1, length)}
            step={10}
            value={Math.min(time, length)}
            aria-label="Time in the alert"
            aria-valuetext={`${formatLength(time)} of ${formatLength(length)}`}
            onChange={(event) => { if (playing) pause(); onTime(Number(event.target.value)); }}
          />
          <div className="stream-timeline__markers" aria-hidden="true">
            {markers.map((marker) => (
              <span
                key={marker.key}
                className={`stream-timeline__marker is-${marker.kind}${selected === marker.id ? ' is-selected' : ''}`}
                style={{ left: `${timelinePercent(marker.ms, length)}%`, '--box-colour': layerColour(marker.index) } as React.CSSProperties}
                title={`Layer ${marker.index + 1} ${marker.kind === 'appear' ? 'appears' : 'disappears'} at ${formatLength(marker.ms)}`}
              >
                {marker.index + 1}
              </span>
            ))}
          </div>
        </div>
        <span className="stream-timeline__time">{formatLength(time)} / {formatLength(length)}</span>
      </div>
      <p className="stream-stage__hint">
        The stage plays without sound. Markers under the timeline show when each layer appears (solid) and disappears (outlined).
      </p>
    </div>
  );
};
