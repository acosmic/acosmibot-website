/**
 * Pure helpers for the media library and the alert designer: which variables each alert kind
 * may use (with its name alias), template checks, sample values, the canvas, the layer maths,
 * version 1 to version 2 conversion, and the resolved design the preview overlay gets. Nothing
 * here touches the page, so it is unit tested as is.
 */
import type {
  StreamAlertAsset,
  StreamAlertAssetKind,
  StreamAlertCanvas,
  StreamAlertDesign,
  StreamAlertDesignText,
  StreamAlertDesignV1,
  StreamAlertLayer,
  StreamAlertMediaFacts,
  StreamAlertMediaLayer,
  StreamAlertResolvedDesign,
  StreamAlertResolvedMediaLayer,
  StreamAlertTextLayer,
  StreamAlertTier,
  StreamAlertType,
} from '../api/streamAlerts';

/** React Query keys, each carrying the account id so one account's files never show for another. */
export const assetsQueryKey = (accountId: number) => ['stream-alerts', accountId, 'assets'] as const;
export const designsQueryKey = (accountId: number) => ['stream-alerts', accountId, 'designs'] as const;

/* ---- Alert kinds, variables and fonts ---- */

export const MAX_TEMPLATE_LENGTH = 200;

export const DESIGN_KINDS: StreamAlertType[] = ['follow', 'sub', 'resub', 'gift', 'cheer', 'raid', 'hypetrain', 'donation'];

export const KIND_LABELS: Record<StreamAlertType, string> = {
  donation: 'Donation',
  follow: 'Follow',
  sub: 'New sub',
  resub: 'Resub',
  gift: 'Gift subs',
  cheer: 'Cheer',
  raid: 'Raid',
  hypetrain: 'Hype train',
};

/** Each kind's own word for the viewer's name. It means exactly {name}; a hype train has none. */
export const KIND_ALIAS: Record<StreamAlertType, string | null> = {
  follow: 'follower',
  sub: 'subscriber',
  resub: 'subscriber',
  gift: 'gifter',
  cheer: 'cheerer',
  raid: 'raider',
  donation: 'donor',
  hypetrain: null,
};
export const ALIAS_NAMES = ['follower', 'subscriber', 'gifter', 'cheerer', 'raider', 'donor'] as const;

export type TemplateVariable =
  | 'name' | (typeof ALIAS_NAMES)[number] | 'amount' | 'message' | 'tier' | 'months' | 'count' | 'bits' | 'viewers' | 'level';

/** The variables a template may use, per alert kind, in the API's order: {name}, the alias, then the rest. */
export const KIND_VARIABLES: Record<StreamAlertType, TemplateVariable[]> = {
  follow: ['name', 'follower'],
  donation: ['name', 'donor', 'amount', 'message'],
  sub: ['name', 'subscriber', 'tier'],
  resub: ['name', 'subscriber', 'months', 'tier', 'message'],
  gift: ['name', 'gifter', 'count', 'tier'],
  cheer: ['name', 'cheerer', 'bits', 'message'],
  raid: ['name', 'raider', 'viewers'],
  hypetrain: ['name', 'level'],
};

/** What each variable is, in the words the page uses. */
export const VARIABLE_LABELS: Record<TemplateVariable, string> = {
  name: 'Name',
  follower: "Follower's name",
  subscriber: "Subscriber's name",
  gifter: "Gifter's name",
  cheerer: "Cheerer's name",
  raider: "Raider's name",
  donor: "Donor's name",
  amount: 'Amount',
  message: 'Message',
  tier: 'Sub tier',
  months: 'Months',
  count: 'Gifted subs',
  bits: 'Bits',
  viewers: 'Raiders',
  level: 'Level',
};

/** The message a new look or design starts with: the kind's alias, never a bare {name}. */
export const KIND_TEMPLATES: Record<StreamAlertType, string> = {
  follow: '{follower} is now following!',
  sub: '{subscriber} just subscribed!',
  resub: '{subscriber} resubscribed for {months} months!',
  gift: '{gifter} gifted {count} subs!',
  cheer: '{cheerer} cheered {bits} bits!',
  raid: '{raider} is raiding with {viewers} viewers!',
  hypetrain: 'Hype train level {level}!',
  donation: '{donor} donated {amount}!',
};

/** The Google Fonts every part of stream alerts knows (API, overlay and this page). */
export const DESIGN_FONTS = [
  'Poppins', 'Montserrat', 'Bebas Neue', 'Oswald', 'Playfair Display', 'Lora', 'Merriweather', 'Roboto Slab',
  'Pacifico', 'Caveat', 'Permanent Marker', 'Righteous', 'Bangers', 'Orbitron', 'Press Start 2P',
];

/** The styles each listed font really has on Google Fonts. Asking for one it lacks fails the whole stylesheet. */
const FONT_AXES: Record<string, string> = {
  Poppins: 'ital,wght@0,400;0,700;1,400;1,700',
  Montserrat: 'ital,wght@0,400;0,700;1,400;1,700',
  Oswald: 'wght@400;700',
  'Playfair Display': 'ital,wght@0,400;0,700;1,400;1,700',
  Lora: 'ital,wght@0,400;0,700;1,400;1,700',
  Merriweather: 'ital,wght@0,400;0,700;1,400;1,700',
  'Roboto Slab': 'wght@400;700',
  Caveat: 'wght@400;700',
  Orbitron: 'wght@400;700',
};

/** One Google Fonts stylesheet for the given fonts (unknown names are left out). */
export function googleFontsHref(fonts: readonly string[] = DESIGN_FONTS): string | null {
  const known = fonts.filter((font) => DESIGN_FONTS.includes(font));
  if (known.length === 0) return null;
  const families = known.map((font) => {
    const name = font.replace(/ /g, '+');
    return `family=${FONT_AXES[font] ? `${name}:${FONT_AXES[font]}` : name}`;
  });
  return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}

/** The family name an uploaded font is loaded under, here and in the resolved design. */
export const uploadedFontFamily = (assetId: number) => `acosmic-font-${assetId}`;

/** The asset id in "asset:<id>", or null for a listed font. */
export function fontAssetId(font: string): number | null {
  const match = /^asset:([1-9]\d{0,15})$/.exec(font);
  return match ? Number(match[1]) : null;
}

/** The CSS font-family for a text layer's font. */
export function fontCss(font: string): string {
  const id = fontAssetId(font);
  if (id !== null) return `"${uploadedFontFamily(id)}", sans-serif`;
  return `"${font.replace(/"/g, '')}", sans-serif`;
}

/** "{amount}" or "amount" from the API, as a bare name. */
const bareVariable = (value: string) => value.trim().replace(/^\{/, '').replace(/\}$/, '');

/**
 * The variables a kind may use: the API's list when it sent one, else the fixed table.
 * `name` is always first; the rest keep their order.
 */
export function variablesFor(kind: StreamAlertType, fromApi?: readonly string[] | null): string[] {
  const list = fromApi && fromApi.length > 0 ? fromApi.map(bareVariable).filter(Boolean) : KIND_VARIABLES[kind] ?? ['name'];
  const unique = [...new Set(list)];
  return ['name', ...unique.filter((name) => name !== 'name')];
}

/** The variables in the order the chips show them: the kind's alias first, then {name}, then the rest. */
export function chipVariables(variables: readonly string[]): string[] {
  const aliases = variables.filter((name) => (ALIAS_NAMES as readonly string[]).includes(name));
  return [...aliases, ...variables.filter((name) => !aliases.includes(name))];
}

export const variableLabel = (name: string) => VARIABLE_LABELS[name as TemplateVariable] ?? name;

/** The variables a template uses, in order, each once. */
export function templateVariables(template: string): string[] {
  return [...new Set([...template.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]))];
}

/** The template's problem in a sentence, or null when it can be saved. */
export function templateProblem(template: string, kind: StreamAlertType, allowed: readonly string[]): string | null {
  if (template.trim() === '') return 'Type some text, or add a variable such as {name}.';
  if (template.length > MAX_TEMPLATE_LENGTH) return `Keep the text to ${MAX_TEMPLATE_LENGTH} characters or fewer.`;
  const unknown = templateVariables(template).filter((name) => !allowed.includes(name));
  if (unknown.length > 0) {
    const label = KIND_LABELS[kind] ?? kind;
    const can = allowed.map((name) => `{${name}}`).join(', ');
    return `{${unknown[0]}} cannot be used in a ${label} alert. You can use ${can}.`;
  }
  const withoutVariables = template.replace(/\{[^{}]*\}/g, '');
  if (/[{}]/.test(withoutVariables)) return 'Each { needs a } after it, like {name}.';
  return null;
}

/** The text with each known variable filled in. Unknown ones stay as typed. */
export function fillTemplate(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{([^{}]*)\}/g, (whole, name: string) => (name in values ? values[name] : whole));
}

/** The template in pieces, each filled variable marked so it can be drawn in the highlight colour. */
export function templateParts(template: string, values: Readonly<Record<string, string>>): { text: string; variable: boolean }[] {
  const parts: { text: string; variable: boolean }[] = [];
  let last = 0;
  for (const match of template.matchAll(/\{([^{}]*)\}/g)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ text: template.slice(last, at), variable: false });
    const known = match[1] in values;
    parts.push({ text: known ? values[match[1]] : match[0], variable: known });
    last = at + match[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last), variable: false });
  return parts.filter((part) => part.text !== '');
}

/** Puts `insert` where the cursor is (replacing a selection) and says where the cursor goes after it. */
export function insertAtCursor(value: string, start: number | null, end: number | null, insert: string): { value: string; caret: number } {
  const from = Math.max(0, Math.min(start ?? value.length, value.length));
  const to = Math.max(from, Math.min(end ?? from, value.length));
  return { value: value.slice(0, from) + insert + value.slice(to), caret: from + insert.length };
}

/* ---- Sample values ---- */

export interface SampleValues {
  name: string;
  amount: string;
  message: string;
  tier: StreamAlertTier;
  months: string;
  count: string;
  bits: string;
  viewers: string;
  level: string;
}

export const DEFAULT_SAMPLES: SampleValues = {
  name: 'Nova',
  amount: '$5.00',
  message: 'Love the stream, keep building.',
  tier: '1000',
  months: '14',
  count: '5',
  bits: '500',
  viewers: '42',
  level: '2',
};

export function tierLabel(tier: string | null | undefined): string {
  const value = String(tier ?? '1000').toLowerCase();
  if (value === 'prime') return 'Prime';
  if (value === '3000') return 'Tier 3';
  if (value === '2000') return 'Tier 2';
  return 'Tier 1';
}

/** The kind's number variable (months, gifted subs, bits, raiders, level), if it has one. */
export const NUMBER_VARIABLE: Partial<Record<StreamAlertType, 'months' | 'count' | 'bits' | 'viewers' | 'level'>> = {
  resub: 'months', gift: 'count', cheer: 'bits', raid: 'viewers', hypetrain: 'level',
};

const wholeOr = (text: string, fallback: number) => {
  const number = Number(String(text).trim());
  return Number.isFinite(number) && number >= 1 ? Math.round(number) : fallback;
};

/** "$5.00" -> 500 cents. Anything unreadable is $5.00. */
export function amountMinor(text: string): number {
  const cleaned = String(text).replace(/[^0-9.]/g, '');
  const number = Number(cleaned);
  if (!cleaned || !Number.isFinite(number) || number <= 0) return 500;
  return Math.min(Math.round(number * 100), 100_000_00);
}

const counted = (value: number) => value.toLocaleString('en-US');

/**
 * The text each variable is filled with on the stage, as the overlay fills it: numbers with
 * thousands commas, a hype train (which has no viewer) named "Hype Train", and every alias the
 * same as the name.
 */
export function sampleTemplateValues(samples: SampleValues, kind?: StreamAlertType): Record<string, string> {
  const name = kind === 'hypetrain' ? 'Hype Train' : samples.name.trim() || 'Nova';
  return {
    name,
    ...Object.fromEntries(ALIAS_NAMES.map((alias) => [alias, name])),
    amount: samples.amount.trim() || '$5.00',
    message: samples.message.slice(0, 220),
    tier: tierLabel(samples.tier),
    months: counted(wholeOr(samples.months, 14)),
    count: counted(wholeOr(samples.count, 5)),
    bits: counted(wholeOr(samples.bits, 500)),
    viewers: counted(wholeOr(samples.viewers, 42)),
    level: counted(wholeOr(samples.level, 2)),
  };
}

/** The kind's sample number as a number (no commas). */
const sampleNumber = (samples: SampleValues, name: 'months' | 'count' | 'bits' | 'viewers' | 'level', fallback: number) => wholeOr(samples[name], fallback);
const NUMBER_FALLBACK = { months: 14, count: 5, bits: 500, viewers: 42, level: 2 } as const;

const usesVariable = (kind: StreamAlertType, name: TemplateVariable) => KIND_VARIABLES[kind].includes(name);

/** The options the overlay's `AcosmicFX.fire(kind, options)` takes for these sample values. */
export function sampleFireOptions(kind: StreamAlertType, samples: SampleValues): Record<string, unknown> {
  const filled = sampleTemplateValues(samples);
  const options: Record<string, unknown> = { user: filled.name, test: true };
  if (usesVariable(kind, 'message')) options.text = samples.message;
  if (usesVariable(kind, 'tier')) options.tier = samples.tier;
  if (kind === 'donation') options.amount = filled.amount;
  const number = NUMBER_VARIABLE[kind];
  if (number) options.value = sampleNumber(samples, number, NUMBER_FALLBACK[number]);
  return options;
}

/** The test alert ("Send to OBS") for these sample values. */
export function sampleTestInput(kind: StreamAlertType, samples: SampleValues) {
  const filled = sampleTemplateValues(samples);
  const input: { type: StreamAlertType; name: string; message?: string; tier?: StreamAlertTier; value?: number; amount_minor?: number } = {
    type: kind, name: filled.name.slice(0, 32),
  };
  if (usesVariable(kind, 'message') && samples.message.trim()) input.message = samples.message.trim().slice(0, 200);
  if (usesVariable(kind, 'tier')) input.tier = samples.tier;
  if (kind === 'donation') input.amount_minor = amountMinor(samples.amount);
  const number = NUMBER_VARIABLE[kind];
  if (number) input.value = sampleNumber(samples, number, NUMBER_FALLBACK[number]);
  return input;
}

/* ---- Canvas ---- */

/** The canvas an account has until it picks one, and the one version 1 designs were made for. */
export const DEFAULT_CANVAS: StreamAlertCanvas = { width: 1920, height: 1080 };
export const V1_CANVAS: StreamAlertCanvas = { width: 1920, height: 1080 };
export const CANVAS_LIMITS = { minWidth: 640, maxWidth: 7680, minHeight: 360, maxHeight: 4320 } as const;
export const CANVAS_PRESETS: { width: number; height: number; label: string }[] = [
  { width: 1280, height: 720, label: '720p' },
  { width: 1920, height: 1080, label: '1080p' },
  { width: 2560, height: 1440, label: '1440p' },
  { width: 3840, height: 2160, label: '4K' },
];
export const CANVAS_ERROR = 'The canvas must be between 640 × 360 and 7680 × 4320, in even numbers.';

/** "3840 × 2160". */
export const formatSize = (size: { width: number; height: number }) => `${size.width} × ${size.height}`;

/** Null when the canvas can be saved, else the sentence the API would give. */
export function canvasProblem(canvas: { width: unknown; height: unknown } | null | undefined): string | null {
  const { width, height } = canvas ?? {};
  const even = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isInteger(value) && value % 2 === 0 && value >= min && value <= max;
  return even(width, CANVAS_LIMITS.minWidth, CANVAS_LIMITS.maxWidth) && even(height, CANVAS_LIMITS.minHeight, CANVAS_LIMITS.maxHeight) ? null : CANVAS_ERROR;
}

/** A canvas from the API (or nothing), with the default for whatever is missing. Typed values are kept so the check can name them. */
export function normalizeCanvas(raw: unknown): StreamAlertCanvas {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const pick = (value: unknown, fallback: number) => (typeof value === 'number' && !Number.isNaN(value) ? value : fallback);
  return { width: pick(source.width, DEFAULT_CANVAS.width), height: pick(source.height, DEFAULT_CANVAS.height) };
}

/** The canvas in general settings (or a preview's copy of them), always a usable size. */
export function canvasOf(general: unknown): StreamAlertCanvas {
  const canvas = normalizeCanvas(general && typeof general === 'object' ? (general as Record<string, unknown>).canvas : null);
  return canvasProblem(canvas) ? { ...DEFAULT_CANVAS } : canvas;
}

export const sameSize = (a: StreamAlertCanvas, b: StreamAlertCanvas) => a.width === b.width && a.height === b.height;

/** True when the two sizes have the same shape, within `tolerance` (1%). */
export function sameShape(a: StreamAlertCanvas, b: StreamAlertCanvas, tolerance = 0.01): boolean {
  if (!(a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0)) return false;
  const ratio = a.width / a.height;
  const other = b.width / b.height;
  return Math.abs(ratio - other) / other <= tolerance;
}

/**
 * What the OBS link card says about the browser source's size: a warning when its shape is not
 * the canvas shape (alerts would land in the wrong place), a note when it is only smaller.
 */
export function viewportAdvice(viewport: StreamAlertCanvas | null | undefined, canvas: StreamAlertCanvas): { tone: 'warn' | 'note'; text: string } | null {
  if (!viewport || !(viewport.width > 0 && viewport.height > 0)) return null;
  const seen = `Your OBS browser source is ${formatSize(viewport)}.`;
  if (!sameShape(viewport, canvas)) {
    return { tone: 'warn', text: `${seen} Set its Width to ${canvas.width} and Height to ${canvas.height} (your canvas) so alerts land in the right place.` };
  }
  if (viewport.width < canvas.width || viewport.height < canvas.height) {
    return { tone: 'note', text: `${seen} Set it to ${formatSize(canvas)} for full sharpness.` };
  }
  return null;
}

/* ---- Stage maths ---- */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
/** Pixels are kept to one decimal place, here and in the API. Halves round up. */
export const round1 = (value: number) => Math.round(value * 10) / 10;

/** Size of a media file (its own pixels). A file with unknown size counts as 800x600. */
export function mediaNaturalSize(facts: { width?: number | null; height?: number | null } | null | undefined): { width: number; height: number } {
  const width = Number(facts?.width) > 0 ? Number(facts?.width) : 800;
  const height = Number(facts?.height) > 0 ? Number(facts?.height) : 600;
  return { width, height };
}

/** A size made smaller (never bigger) until it fits inside the canvas, keeping its shape. */
export function fitInside(size: { width: number; height: number }, canvas: StreamAlertCanvas): { width: number; height: number } {
  const k = Math.min(1, canvas.width / size.width, canvas.height / size.height);
  return { width: round1(size.width * k), height: round1(size.height * k) };
}

/** How far the arrow keys move a layer: 10 px, 50 px with Shift, 1 px with Alt. */
export function arrowStep(key: string, shift: boolean, alt: boolean): { dx: number; dy: number } | null {
  const step = alt ? 1 : shift ? 50 : 10;
  if (key === 'ArrowLeft') return { dx: -step, dy: 0 };
  if (key === 'ArrowRight') return { dx: step, dy: 0 };
  if (key === 'ArrowUp') return { dx: 0, dy: -step };
  if (key === 'ArrowDown') return { dx: 0, dy: step };
  return null;
}

/** The stage's scale for a box this many screen pixels wide, showing a canvas this wide. */
export const stageScaleFor = (boxWidth: number, canvasWidth: number = DEFAULT_CANVAS.width) => (boxWidth > 0 && canvasWidth > 0 ? boxWidth / canvasWidth : 0);

/** Screen pixels moved over a stage shown at `stageScale`, as canvas pixels. */
export const screenToStage = (screenPixels: number, stageScale: number) => (stageScale > 0 ? screenPixels / stageScale : 0);

/** Where a time sits on the timeline, 0 to 100. */
export const timelinePercent = (ms: number, length: number) => (length > 0 ? clamp((ms / length) * 100, 0, 100) : 0);

/** True when the layer shows at `ms` into the alert. */
export function layerVisibleAt(layer: Pick<StreamAlertLayer, 'appear_ms' | 'disappear_ms'>, ms: number): boolean {
  return ms >= layer.appear_ms && (layer.disappear_ms === null || ms < layer.disappear_ms);
}

/**
 * The largest font size from `size` down to `min` that `fits`. Halves the gap each step, so a
 * box is measured about eight times rather than once per pixel.
 */
export function shrinkToFit(size: number, fits: (size: number) => boolean, min = 4): number {
  if (fits(size)) return size;
  let low = min;
  let high = size;
  if (!fits(low)) return low;
  while (high - low > 0.5) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return Math.floor(low * 2) / 2;
}

/* ---- Layers ---- */

export const MAX_LAYERS = 12;
export const MAX_MEDIA_LAYERS = 4;
export const MAX_TEXT_LAYERS = 8;
export const MIN_LAYER_SIZE = 8;
export const LAYER_ID = /^l_[0-9a-f]{8}$/;

/** The id a converted or filled-in layer gets: "l_" and its index as 8 hex digits. */
export const layerIdAt = (index: number) => `l_${index.toString(16).padStart(8, '0')}`;

/** A new "l_" + 8 hex id that no layer of the design has yet. */
export function newLayerId(taken: readonly string[], random: () => number = Math.random): string {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    let hex = '';
    for (let i = 0; i < 8; i += 1) hex += Math.floor(Math.min(0.9999999, Math.max(0, random())) * 16).toString(16);
    const id = `l_${hex}`;
    if (!taken.includes(id)) return id;
  }
  for (let n = 0; ; n += 1) {
    const id = layerIdAt(n);
    if (!taken.includes(id)) return id;
  }
}

export function layerCounts(layers: readonly StreamAlertLayer[]): { media: number; text: number; total: number } {
  const media = layers.filter((layer) => layer.type === 'media').length;
  return { media, text: layers.length - media, total: layers.length };
}

/** Whether one more layer of this type fits under the limits, and if not, why. */
export function canAddLayer(layers: readonly StreamAlertLayer[], type: StreamAlertLayer['type']): string | null {
  const counts = layerCounts(layers);
  if (counts.total >= MAX_LAYERS) return `A design can have at most ${MAX_LAYERS} layers.`;
  if (type === 'media' && counts.media >= MAX_MEDIA_LAYERS) return `A design can have at most ${MAX_MEDIA_LAYERS} videos or pictures.`;
  if (type === 'text' && counts.text >= MAX_TEXT_LAYERS) return `A design can have at most ${MAX_TEXT_LAYERS} text layers.`;
  return null;
}

type MediaInfo = Pick<StreamAlertAsset, 'id' | 'kind' | 'width' | 'height'>;

/** A video or picture layer at the file's own size (smaller only when it is bigger than the canvas), in the middle of the canvas. */
export function newMediaLayer(media: MediaInfo, canvas: StreamAlertCanvas, id: string): StreamAlertMediaLayer {
  const size = fitInside(mediaNaturalSize(media), canvas);
  return {
    id,
    type: 'media',
    video: media.kind === 'video' ? media.id : null,
    image: media.kind === 'video' ? null : media.id,
    x: round1((canvas.width - size.width) / 2),
    y: round1((canvas.height - size.height) / 2),
    w: size.width,
    h: size.height,
    keep_ratio: true,
    volume: 1,
    appear_ms: 0,
    disappear_ms: null,
    show: 'fade',
    hide: 'fade',
  };
}

/** A text layer across the middle 60% of the canvas, with its top at `top` (else in the middle). */
export function newTextLayer(canvas: StreamAlertCanvas, id: string, template: string, top?: number): StreamAlertTextLayer {
  const w = Math.round(canvas.width * 0.6);
  const h = Math.round(canvas.height * 0.12);
  return {
    id,
    type: 'text',
    template,
    x: round1((canvas.width - w) / 2),
    y: round1(clamp(top ?? (canvas.height - h) / 2, 0, Math.max(0, canvas.height - h))),
    w,
    h,
    font: 'Poppins',
    size: Math.round(clamp(canvas.height * 0.06, 8, 800)),
    color: '#ffffff',
    highlight: '#61daf1',
    weight: 700,
    italic: false,
    align: 'center',
    shadow: true,
    outline: { color: '#000000', width: 0 },
    background: null,
    appear_ms: 0,
    disappear_ms: null,
    intro: 'fade',
    loop: 'none',
    outro: 'fade',
    fit: 'shrink',
  };
}

/** The text a new text layer starts with: the kind's message first, then its message variable, then a thank you. */
export function nextTextTemplate(kind: StreamAlertType, layers: readonly StreamAlertLayer[]): string {
  const texts = layers.filter((layer): layer is StreamAlertTextLayer => layer.type === 'text');
  if (texts.length === 0) return KIND_TEMPLATES[kind];
  if (KIND_VARIABLES[kind].includes('message') && !texts.some((text) => text.template.includes('{message}'))) return '{message}';
  return 'Thank you!';
}

/** A first design for a video or picture: the file at its own size in the middle, with the kind's message above it. */
export function newDesign(kind: StreamAlertType, media: MediaInfo, canvas: StreamAlertCanvas = DEFAULT_CANVAS): StreamAlertDesign {
  const layer = newMediaLayer(media, canvas, layerIdAt(0));
  const textHeight = Math.round(canvas.height * 0.12);
  const gap = Math.round(canvas.height * 0.02);
  // Above the media when there is room, else across its lower part.
  const top = layer.y >= textHeight + gap ? layer.y - textHeight - gap : layer.y + layer.h * 0.7;
  return {
    version: 2,
    canvas: { ...canvas },
    duration_ms: media.kind === 'video' ? null : 6000,
    sound: null,
    sound_volume: 0.8,
    layers: [layer, newTextLayer(canvas, layerIdAt(1), KIND_TEMPLATES[kind], round1(top))],
  };
}

/** "Start with text only": one text layer in the middle, shown for six seconds. */
export function newTextDesign(kind: StreamAlertType, canvas: StreamAlertCanvas = DEFAULT_CANVAS): StreamAlertDesign {
  const text = newTextLayer(canvas, layerIdAt(0), KIND_TEMPLATES[kind]);
  const h = Math.round(canvas.height * 0.16);
  return {
    version: 2,
    canvas: { ...canvas },
    duration_ms: 6000,
    sound: null,
    sound_volume: 0.8,
    layers: [{ ...text, h, y: round1((canvas.height - h) / 2), size: Math.round(clamp(canvas.height * 0.07, 8, 800)) }],
  };
}

/** The layer moved by canvas pixels, in whole pixels. It may go partly off the canvas. */
export function moveLayer<L extends Pick<StreamAlertLayer, 'x' | 'y'>>(layer: L, dx: number, dy: number): L {
  return { ...layer, x: Math.round(layer.x + dx), y: Math.round(layer.y + dy) };
}

/**
 * The layer resized from its bottom right corner by canvas pixels. With `ratio` (width over
 * height) the height follows the width. Never smaller than 8 px.
 */
export function resizeLayer<L extends Pick<StreamAlertLayer, 'w' | 'h'>>(layer: L, dw: number, dh: number, ratio: number | null): L {
  const w = Math.max(MIN_LAYER_SIZE, Math.round(layer.w + dw));
  if (ratio && ratio > 0) return { ...layer, w, h: Math.max(MIN_LAYER_SIZE, round1(w / ratio)) };
  return { ...layer, w, h: Math.max(MIN_LAYER_SIZE, Math.round(layer.h + dh)) };
}

/** One of X, Y, Width or Height typed in. With `ratio`, typing a width or height changes the other too. */
export function setLayerGeometry<L extends Pick<StreamAlertLayer, 'x' | 'y' | 'w' | 'h'>>(layer: L, field: 'x' | 'y' | 'w' | 'h', value: number, ratio: number | null): L {
  if (!Number.isFinite(value)) return layer;
  const typed = round1(value);
  if (field === 'x' || field === 'y') return { ...layer, [field]: typed };
  if (!ratio || ratio <= 0) return { ...layer, [field]: typed };
  return field === 'w' ? { ...layer, w: typed, h: round1(typed / ratio) } : { ...layer, h: typed, w: round1(typed * ratio) };
}

/** The layer in the middle of the canvas. */
export function centreLayer<L extends Pick<StreamAlertLayer, 'x' | 'y' | 'w' | 'h'>>(layer: L, canvas: StreamAlertCanvas): L {
  return { ...layer, x: round1((canvas.width - layer.w) / 2), y: round1((canvas.height - layer.h) / 2) };
}

/** A media layer at the file's exact own size, around the same centre. */
export function actualSize<L extends Pick<StreamAlertLayer, 'x' | 'y' | 'w' | 'h'>>(layer: L, media: { width?: number | null; height?: number | null } | null | undefined): L {
  const { width, height } = mediaNaturalSize(media);
  const cx = layer.x + layer.w / 2;
  const cy = layer.y + layer.h / 2;
  return { ...layer, w: width, h: height, x: round1(cx - width / 2), y: round1(cy - height / 2) };
}

/** A copy of the layer with a new id, a little down and to the right, right above the original. Null when the limits are reached. */
export function duplicateLayer(design: StreamAlertDesign, index: number, random: () => number = Math.random): StreamAlertDesign | null {
  const layer = design.layers[index];
  if (!layer || canAddLayer(design.layers, layer.type)) return null;
  const offset = Math.round(design.canvas.height * 0.02);
  const copy = { ...JSON.parse(JSON.stringify(layer)), id: newLayerId(design.layers.map((item) => item.id), random), x: layer.x + offset, y: layer.y + offset } as StreamAlertLayer;
  const layers = design.layers.slice();
  layers.splice(index + 1, 0, copy);
  return { ...design, layers };
}

/** Moves a layer one place towards the top (+1, drawn over more) or the bottom (-1). */
export function moveLayerInList(design: StreamAlertDesign, index: number, delta: -1 | 1): StreamAlertDesign {
  const to = index + delta;
  if (index < 0 || to < 0 || to >= design.layers.length) return design;
  const layers = design.layers.slice();
  const [moved] = layers.splice(index, 1);
  layers.splice(to, 0, moved);
  return { ...design, layers };
}

/**
 * The design redrawn for another canvas, the way OBS scales it: every position and size times
 * the smaller of the two axis ratios.
 */
export function rescaleDesign(design: StreamAlertDesign, canvas: StreamAlertCanvas): StreamAlertDesign {
  const k = Math.min(canvas.width / design.canvas.width, canvas.height / design.canvas.height);
  if (!Number.isFinite(k) || k <= 0) return design;
  const box = <L extends StreamAlertLayer>(layer: L): L => ({ ...layer, x: round1(layer.x * k), y: round1(layer.y * k), w: round1(layer.w * k), h: round1(layer.h * k) });
  return {
    ...design,
    canvas: { ...canvas },
    layers: design.layers.map((layer) => {
      if (layer.type === 'media') return box(layer);
      return {
        ...box(layer),
        size: Math.round(clamp(layer.size * k, 8, 800)),
        outline: { ...layer.outline, width: round1(clamp(layer.outline.width * k, 0, 20)) },
        background: layer.background
          ? { ...layer.background, padding: Math.round(clamp(layer.background.padding * k, 0, 200)), radius: Math.round(clamp(layer.background.radius * k, 0, 200)) }
          : null,
      };
    }),
  };
}

type DurationInfo = Pick<StreamAlertAsset, 'id' | 'kind' | 'duration_ms'>;

/**
 * How long the alert lasts, as the overlay times it: its set length, else the latest end of its
 * video layers (a layer ends when its video does, or at its disappear time if that is sooner),
 * at most 30 seconds. Six seconds while that is not known.
 */
export function designLength(design: Pick<StreamAlertDesign, 'duration_ms' | 'layers'>, assets: readonly DurationInfo[]): number {
  if (design.duration_ms !== null) return design.duration_ms;
  let latest = 0;
  for (const layer of design.layers) {
    if (layer.type !== 'media' || layer.video === null) continue;
    const asset = assets.find((item) => item.id === layer.video);
    const length = Number(asset?.duration_ms) || 0;
    if (length <= 0) continue;
    const end = Math.min(layer.appear_ms + length, layer.disappear_ms ?? Number.POSITIVE_INFINITY);
    latest = Math.max(latest, end);
  }
  return latest > 0 ? Math.min(30000, latest) : 6000;
}

export const hasVideoLayer = (layers: readonly StreamAlertLayer[]) => layers.some((layer) => layer.type === 'media' && layer.video !== null);

/* ---- Version 1 to version 2 ---- */

/** What version 1 to version 2 conversion needs to know about the media file. */
export type V1MediaFacts = { width?: number | null; height?: number | null; has_audio?: boolean | null } | null | undefined;

/**
 * A phase 4 design as layers, exactly as the API and the overlay convert it: the media becomes
 * a layer at its old size and place on the 1920x1080 stage, and each text box a text layer at
 * its place on the media. `sizeOf` gives the media file's facts (800x600 when unknown). As in
 * version 1, a video with its own sound drops the extra sound.
 */
export function convertV1Design(v1: StreamAlertDesignV1, sizeOf: (id: number) => V1MediaFacts = () => null): StreamAlertDesign {
  const mediaId = v1.video ?? v1.image;
  const media = mediaId === null ? null : sizeOf(mediaId);
  const { width: w0, height: h0 } = mediaNaturalSize(media);
  const mw = w0 * v1.scale;
  const mh = h0 * v1.scale;
  const mx = v1.x - mw / 2;
  const my = v1.y - mh / 2;
  const layers: StreamAlertLayer[] = [];
  if (mediaId !== null) {
    layers.push({
      id: layerIdAt(layers.length),
      type: 'media',
      video: v1.video,
      image: v1.video === null ? v1.image : null,
      x: round1(mx),
      y: round1(my),
      w: round1(mw),
      h: round1(mh),
      keep_ratio: true,
      volume: v1.volume,
      appear_ms: 0,
      disappear_ms: null,
      show: 'none',
      hide: 'none',
    });
  }
  for (const text of v1.texts) {
    layers.push({
      id: layerIdAt(layers.length),
      type: 'text',
      template: text.template,
      x: round1(mx + text.x * mw),
      y: round1(my + text.y * mh),
      w: round1(text.w * mw),
      h: round1(text.h * mh),
      font: text.font,
      size: Math.round(text.size * v1.scale),
      color: text.color,
      highlight: text.color,
      weight: text.weight,
      italic: text.italic,
      align: text.align,
      shadow: text.shadow,
      outline: { color: '#000000', width: 0 },
      background: null,
      appear_ms: text.appear_ms,
      disappear_ms: text.disappear_ms,
      intro: text.entrance === 'fade' ? 'fade' : text.entrance === 'typewriter' ? 'typewriter' : 'none',
      loop: 'none',
      outro: 'none',
      fit: text.fit,
    });
  }
  return {
    version: 2,
    canvas: { ...V1_CANVAS },
    duration_ms: v1.video !== null ? null : v1.duration_ms,
    sound: v1.video !== null && media?.has_audio ? null : v1.sound,
    sound_volume: 0.8,
    layers,
  };
}

/* ---- Normalising and comparing ---- */

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const numberOr = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
/** A typed value is kept even when it is not a number, so the check can name the field. */
const typedOr = (value: unknown, fallback: number) => (typeof value === 'number' ? value : fallback);
const idOrNull = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null);
const timeOrNull = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const str = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);

/** A phase 4 design with every field present. */
export function normalizeDesignV1(raw: Partial<StreamAlertDesignV1> | null | undefined): StreamAlertDesignV1 {
  const source = raw ?? {};
  const texts = Array.isArray(source.texts) ? source.texts : [];
  return {
    video: idOrNull(source.video),
    image: idOrNull(source.image),
    sound: idOrNull(source.sound),
    duration_ms: numberOr(source.duration_ms, 6000),
    x: numberOr(source.x, V1_CANVAS.width / 2),
    y: numberOr(source.y, V1_CANVAS.height / 2),
    scale: numberOr(source.scale, 1),
    volume: numberOr(source.volume, 0.8),
    texts: texts.slice(0, 4).map((text) => normalizeTextV1(text)),
  };
}

function normalizeTextV1(raw: Partial<StreamAlertDesignText>): StreamAlertDesignText {
  return {
    template: typeof raw.template === 'string' ? raw.template : '',
    x: numberOr(raw.x, 0.1),
    y: numberOr(raw.y, 0.4),
    w: numberOr(raw.w, 0.8),
    h: numberOr(raw.h, 0.16),
    font: typeof raw.font === 'string' && raw.font ? raw.font : 'Poppins',
    size: numberOr(raw.size, 56),
    color: typeof raw.color === 'string' ? raw.color : '#ffffff',
    weight: raw.weight === 700 ? 700 : 400,
    italic: raw.italic === true,
    align: raw.align === 'left' || raw.align === 'right' ? raw.align : 'center',
    shadow: raw.shadow === true,
    appear_ms: numberOr(raw.appear_ms, 0),
    disappear_ms: typeof raw.disappear_ms === 'number' && Number.isFinite(raw.disappear_ms) ? raw.disappear_ms : null,
    entrance: raw.entrance === 'fade' || raw.entrance === 'typewriter' ? raw.entrance : 'none',
    fit: raw.fit === 'none' ? 'none' : 'shrink',
  };
}

/** True for a phase 4 design: no version 2 and no layers. */
export const isV1Design = (raw: unknown): boolean => isObject(raw) && raw.version !== 2 && !Array.isArray(raw.layers);

function normalizeLayer(raw: Loose, id: string): StreamAlertLayer {
  const base = {
    id,
    x: typedOr(raw.x, 0),
    y: typedOr(raw.y, 0),
    w: typedOr(raw.w, 400),
    h: typedOr(raw.h, 200),
  };
  const timing = { appear_ms: typedOr(raw.appear_ms, 0), disappear_ms: timeOrNull(raw.disappear_ms) };
  if (raw.type === 'text') {
    const outline = isObject(raw.outline) ? raw.outline : {};
    const background = isObject(raw.background) ? raw.background : null;
    return {
      id,
      type: 'text',
      template: str(raw.template, ''),
      x: base.x,
      y: base.y,
      w: base.w,
      h: base.h,
      font: typeof raw.font === 'string' && raw.font ? raw.font : 'Poppins',
      size: typedOr(raw.size, 72),
      color: str(raw.color, '#ffffff'),
      highlight: str(raw.highlight, '#61daf1'),
      weight: raw.weight === 700 ? 700 : 400,
      italic: raw.italic === true,
      align: raw.align === 'left' || raw.align === 'right' ? raw.align : 'center',
      shadow: raw.shadow === true,
      outline: { color: str(outline.color, '#000000'), width: typedOr(outline.width, 0) },
      background: background
        ? { color: str(background.color, '#000000'), opacity: typedOr(background.opacity, 0.6), padding: typedOr(background.padding, 24), radius: typedOr(background.radius, 16) }
        : null,
      ...timing,
      intro: str(raw.intro, 'none'),
      loop: str(raw.loop, 'none'),
      outro: str(raw.outro, 'none'),
      fit: raw.fit === 'none' ? 'none' : 'shrink',
    };
  }
  return {
    id,
    type: 'media',
    video: idOrNull(raw.video),
    image: idOrNull(raw.image),
    x: base.x,
    y: base.y,
    w: base.w,
    h: base.h,
    keep_ratio: raw.keep_ratio !== false,
    volume: typedOr(raw.volume, 1),
    ...timing,
    show: str(raw.show, 'none'),
    hide: str(raw.hide, 'none'),
  };
}

/**
 * A design from the API (version 1 or 2) as version 2, with every field present and in a fixed
 * order, so two copies compare by JSON. A layer without a good id gets the first free index id.
 */
export function normalizeDesign(raw: unknown, sizeOf?: (id: number) => V1MediaFacts): StreamAlertDesign {
  if (isV1Design(raw)) return convertV1Design(normalizeDesignV1(raw as Partial<StreamAlertDesignV1>), sizeOf);
  const source = isObject(raw) ? raw : {};
  const rawLayers = (Array.isArray(source.layers) ? source.layers : []).filter(isObject);
  const kept = new Set<string>();
  const ids = rawLayers.map((layer) => {
    const id = typeof layer.id === 'string' && LAYER_ID.test(layer.id) && !kept.has(layer.id) ? layer.id : null;
    if (id) kept.add(id);
    return id;
  });
  const layers = rawLayers.map((layer, index) => {
    let id = ids[index];
    if (!id) {
      let n = index;
      while (kept.has(layerIdAt(n))) n += 1;
      id = layerIdAt(n);
      kept.add(id);
    }
    return normalizeLayer(layer, id);
  });
  return {
    version: 2,
    canvas: normalizeCanvas(source.canvas),
    duration_ms: source.duration_ms === null ? null : typedOr(source.duration_ms, 6000),
    sound: idOrNull(source.sound),
    sound_volume: typedOr(source.sound_volume, 0.8),
    layers,
  };
}

/** True when the two designs would save the same. */
export function sameDesign(a: unknown, b: unknown): boolean {
  if (!a || !b) return !a && !b;
  return JSON.stringify(normalizeDesign(a)) === JSON.stringify(normalizeDesign(b));
}

/** "layers[0].template" and "layers.0.template" both become "layers.0.template". */
export function normalizeField(field: unknown): string | null {
  if (typeof field !== 'string' || !field.trim()) return null;
  return field.trim().replace(/\[(\d+)\]/g, '.$1').replace(/^\./, '');
}

/** The layer a field path is about, or null. */
export function fieldLayerIndex(field: string | null): number | null {
  const match = /^layers\.(\d+)(\.|$)/.exec(field ?? '');
  return match ? Number(match[1]) : null;
}

/* ---- Checks before saving ---- */

export interface DesignProblem {
  field: string;
  error: string;
}

type LibraryAsset = Pick<StreamAlertAsset, 'id' | 'kind' | 'status' | 'url' | 'width' | 'height' | 'duration_ms' | 'has_alpha' | 'has_audio' | 'font_family'>;

const ASSET_WORD: Record<StreamAlertAssetKind, string> = { video: 'video', image: 'picture', sound: 'sound', font: 'font' };

function assetProblem(id: number | null, kind: StreamAlertAssetKind, assets: readonly LibraryAsset[]): string | null {
  if (id === null) return null;
  const asset = assets.find((item) => item.id === id);
  if (!asset) return `That ${ASSET_WORD[kind]} is no longer in your media library. Pick another one.`;
  if (asset.kind !== kind) return `That file is not a ${ASSET_WORD[kind]}. Pick another one.`;
  if (asset.status !== 'ready') return `That ${ASSET_WORD[kind]} is not ready yet. Wait until it has finished converting.`;
  return null;
}

const HEX = /^#[0-9a-f]{6}$/i;
const between = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** The animation names a design may use (the look's lists). */
export interface DesignNames {
  show: readonly string[];
  hide: readonly string[];
  intro: readonly string[];
  loop: readonly string[];
  outro: readonly string[];
}

/**
 * Everything the API would refuse, found before sending, each with the field it is about
 * ("layers.2.template"). The API checks again; this only spares a round trip and points at the
 * right input.
 */
export function validateDesign(
  design: StreamAlertDesign,
  kind: StreamAlertType,
  assets: readonly LibraryAsset[],
  options: { variables?: readonly string[]; fonts?: readonly string[]; names?: DesignNames } = {},
): DesignProblem[] {
  const problems: DesignProblem[] = [];
  const add = (field: string, error: string | null) => { if (error) problems.push({ field, error }); };
  const allowed = options.variables ?? variablesFor(kind);
  const fonts = options.fonts ?? DESIGN_FONTS;
  const names = options.names;
  const counts = layerCounts(design.layers);

  add('canvas', canvasProblem(design.canvas));
  if (counts.total === 0) add('layers', 'A design needs at least one layer.');
  else if (counts.total > MAX_LAYERS) add('layers', `A design can have at most ${MAX_LAYERS} layers.`);
  else if (counts.media > MAX_MEDIA_LAYERS) add('layers', `A design can have at most ${MAX_MEDIA_LAYERS} videos or pictures.`);
  else if (counts.text > MAX_TEXT_LAYERS) add('layers', `A design can have at most ${MAX_TEXT_LAYERS} text layers.`);

  if (design.duration_ms === null) {
    if (counts.total > 0 && counts.media === 0) add('duration_ms', 'A text-only design needs a length in seconds.');
    else if (counts.media > 0 && !hasVideoLayer(design.layers)) add('duration_ms', 'Only a video can set the length. Type how many seconds to show it.');
  } else if (!between(design.duration_ms, 1000, 30000)) add('duration_ms', 'Show the alert for 1 to 30 seconds.');
  add('sound', assetProblem(design.sound, 'sound', assets));
  if (!between(design.sound_volume, 0, 1)) add('sound_volume', 'Sound volume must be from 0% to 100%.');

  const seen = new Set<string>();
  design.layers.forEach((layer, index) => {
    const at = (name: string) => `layers.${index}.${name}`;
    if (!LAYER_ID.test(layer.id) || seen.has(layer.id)) add(at('id'), 'This layer has a broken id. Delete it and add it again.');
    seen.add(layer.id);
    if (!(Number.isFinite(layer.x) && Number.isFinite(layer.y))) add(at('x'), 'Type a position in pixels.');
    if (!(Number.isFinite(layer.w) && Number.isFinite(layer.h) && layer.w > 0 && layer.h > 0)) add(at('w'), 'Width and height must be more than 0.');
    if (!between(layer.appear_ms, 0, 30000)) add(at('appear_ms'), 'Appear time must be from 0 to 30 seconds.');
    if (layer.disappear_ms !== null && !(between(layer.disappear_ms, 0, 30000) && layer.disappear_ms > layer.appear_ms)) {
      add(at('disappear_ms'), 'The layer has to disappear after it appears, and within 30 seconds.');
    }
    if (layer.type === 'media') {
      if (layer.video === null && layer.image === null) add(at('video'), 'Pick a video or a picture for this layer.');
      else if (layer.video !== null && layer.image !== null) add(at('video'), 'Pick either a video or a picture, not both.');
      else if (layer.video !== null) add(at('video'), assetProblem(layer.video, 'video', assets));
      else add(at('image'), assetProblem(layer.image, 'image', assets));
      if (!between(layer.volume, 0, 1)) add(at('volume'), 'Volume must be from 0% to 100%.');
      if (names && !names.show.includes(layer.show)) add(at('show'), 'Pick how the layer comes in.');
      if (names && !names.hide.includes(layer.hide)) add(at('hide'), 'Pick how the layer goes away.');
      return;
    }
    add(at('template'), templateProblem(layer.template, kind, allowed));
    const fontId = fontAssetId(layer.font);
    if (fontId !== null) add(at('font'), assetProblem(fontId, 'font', assets));
    else if (!fonts.includes(layer.font)) add(at('font'), 'Pick a font from the list.');
    if (!(Number.isInteger(layer.size) && layer.size >= 8 && layer.size <= 800)) add(at('size'), 'Text size must be a whole number from 8 to 800.');
    if (!HEX.test(layer.color)) add(at('color'), 'Pick a colour.');
    if (!HEX.test(layer.highlight)) add(at('highlight'), 'Pick a highlight colour.');
    if (!HEX.test(layer.outline.color)) add(at('outline.color'), 'Pick an outline colour.');
    if (!between(layer.outline.width, 0, 20)) add(at('outline.width'), 'Outline width must be from 0 to 20.');
    if (layer.background) {
      if (!HEX.test(layer.background.color)) add(at('background.color'), 'Pick a background colour.');
      if (!between(layer.background.opacity, 0, 1)) add(at('background.opacity'), 'Background opacity must be from 0% to 100%.');
      if (!between(layer.background.padding, 0, 200)) add(at('background.padding'), 'Padding must be from 0 to 200.');
      if (!between(layer.background.radius, 0, 200)) add(at('background.radius'), 'Corner rounding must be from 0 to 200.');
    }
    if (names && !names.intro.includes(layer.intro)) add(at('intro'), 'Pick how the text comes in.');
    if (names && !names.loop.includes(layer.loop)) add(at('loop'), 'Pick a letter animation.');
    if (names && !names.outro.includes(layer.outro)) add(at('outro'), 'Pick how the text goes away.');
  });
  return problems;
}

/* ---- What the preview overlay gets ---- */

const facts = (asset: LibraryAsset): StreamAlertMediaFacts => ({
  url: asset.url ?? '',
  width: asset.width,
  height: asset.height,
  duration_ms: asset.duration_ms,
  has_audio: asset.has_audio,
  has_alpha: asset.has_alpha,
});

const readyAsset = (assets: readonly LibraryAsset[], id: number | null, kind: StreamAlertAssetKind) => (
  id === null ? null : assets.find((item) => item.id === id && item.kind === kind && item.status === 'ready' && item.url) ?? undefined
);

/** True when a file the design uses is not ready (or gone): its layer would not show. */
export function designMissingFiles(design: StreamAlertDesign, assets: readonly LibraryAsset[]): boolean {
  if (readyAsset(assets, design.sound, 'sound') === undefined) return true;
  return design.layers.some((layer) => {
    if (layer.type === 'media') return readyAsset(assets, layer.video ?? layer.image, layer.video !== null ? 'video' : 'image') === undefined;
    const fontId = fontAssetId(layer.font);
    return fontId !== null && readyAsset(assets, fontId, 'font') === undefined;
  });
}

/**
 * The draft as the overlay would get it once saved, as the API resolves it: asset ids replaced
 * by the library's facts and uploaded fonts given their family. A media layer whose file is not
 * ready is left out; null when nothing is left, or a sound or font is not ready.
 */
export function resolveDraft(design: StreamAlertDesign, assets: readonly LibraryAsset[]): StreamAlertResolvedDesign | null {
  const sound = readyAsset(assets, design.sound, 'sound');
  if (sound === undefined) return null;
  const fonts: { family: string; url: string }[] = [];
  const layers: StreamAlertResolvedDesign['layers'] = [];
  for (const layer of design.layers) {
    if (layer.type === 'media') {
      const video = layer.video !== null ? readyAsset(assets, layer.video, 'video') : null;
      const image = layer.video === null ? readyAsset(assets, layer.image, 'image') : null;
      if (!video && !image) continue;
      const resolved: StreamAlertResolvedMediaLayer = {
        ...layer,
        video: video ? facts(video) : null,
        image: image ? { url: image.url ?? '', width: image.width, height: image.height } : null,
      };
      layers.push(resolved);
      continue;
    }
    const fontId = fontAssetId(layer.font);
    if (fontId === null) {
      layers.push({ ...layer });
      continue;
    }
    const font = readyAsset(assets, fontId, 'font');
    if (!font) return null;
    const family = uploadedFontFamily(fontId);
    if (!fonts.some((item) => item.family === family)) fonts.push({ family, url: font.url ?? '' });
    layers.push({ ...layer, font: family });
  }
  if (layers.length === 0) return null;
  return {
    version: 2,
    canvas: { ...design.canvas },
    duration_ms: design.duration_ms,
    sound: sound ? { url: sound.url ?? '' } : null,
    sound_volume: design.sound_volume,
    layers,
    fonts,
  };
}

/* ---- Copy a design to other alerts ---- */

/**
 * The design as another kind's alert would get it: the kind's name alias becomes the target's
 * ({follower} to {subscriber}, or {name} for a hype train). Says why when the target lacks a
 * variable the design uses, as the API does.
 */
export function mapDesignToKind(
  design: StreamAlertDesign,
  from: StreamAlertType,
  to: StreamAlertType,
  allowed: readonly string[] = variablesFor(to),
): { design: StreamAlertDesign; reason: null } | { design: null; reason: string } {
  const fromAlias = KIND_ALIAS[from];
  const toAlias = KIND_ALIAS[to] ?? 'name';
  const layers = design.layers.map((layer) => (
    layer.type === 'text' && fromAlias ? { ...layer, template: layer.template.split(`{${fromAlias}}`).join(`{${toAlias}}`) } : layer
  ));
  for (const layer of layers) {
    if (layer.type !== 'text') continue;
    const missing = templateVariables(layer.template).find((name) => !allowed.includes(name));
    if (missing !== undefined) return { design: null, reason: `Uses {${missing}}, which ${KIND_LABELS[to]} alerts do not have.` };
  }
  return { design: { ...design, layers }, reason: null };
}

/* ---- Media library ---- */

export const MAX_UPLOAD_BYTES = 64 * 1024 * 1024;

export const ASSET_KIND_LABELS: Record<StreamAlertAssetKind, string> = { video: 'Video', image: 'Picture', sound: 'Sound', font: 'Font' };

/** What the upload button accepts, in plain words. The API decides by the file's content. */
export const ACCEPTED_WORDS = [
  'Videos: MP4, MOV (including ProRes 4444 with transparency), WebM, MKV, and animated GIF, PNG or WebP. Up to 30 seconds.',
  'Pictures: PNG, JPEG, WebP or GIF.',
  'Sounds: MP3, WAV, OGG, FLAC, AAC or M4A. Up to 30 seconds.',
  'Fonts: TTF, OTF, WOFF or WOFF2.',
];

export const UPLOAD_ACCEPT = [
  '.mp4', '.m4v', '.mov', '.webm', '.mkv', '.gif', '.png', '.apng', '.webp', '.jpg', '.jpeg',
  '.mp3', '.wav', '.ogg', '.oga', '.opus', '.flac', '.aac', '.m4a', '.ttf', '.otf', '.woff', '.woff2',
  'video/*', 'image/*', 'audio/*',
].join(',');

/** "812 KB", "4.2 MB". */
export function formatBytes(bytes: number | null | undefined): string {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${value} bytes`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** "6.0 s", "1:05". */
export function formatLength(ms: number | null | undefined): string {
  const value = Math.max(0, Number(ms) || 0);
  if (value < 60_000) return `${(value / 1000).toFixed(1)} s`;
  const seconds = Math.round(value / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** True while any file is waiting to be converted, so the list is read again every few seconds. */
export const assetsWaiting = (assets: readonly Pick<StreamAlertAsset, 'status'>[] | null | undefined) => (
  (assets ?? []).some((asset) => asset.status === 'queued' || asset.status === 'processing')
);

export function assetStatusText(asset: Pick<StreamAlertAsset, 'status' | 'error'>): string {
  if (asset.status === 'queued') return 'Waiting to convert…';
  if (asset.status === 'processing') return 'Converting…';
  if (asset.status === 'failed') return asset.error?.trim() || 'This file could not be converted.';
  return 'Ready';
}

/** "Transparent" or "Has a background" for videos and pictures; nothing for sounds and fonts. */
export function backgroundText(asset: Pick<StreamAlertAsset, 'kind' | 'status' | 'has_alpha'>): string | null {
  if (asset.status !== 'ready' || (asset.kind !== 'video' && asset.kind !== 'image')) return null;
  return asset.has_alpha ? 'Transparent' : 'Has a background';
}

/** "Used by your Follow alert", "Used by your Follow and Raid alerts". */
export function inUseText(kinds: readonly StreamAlertType[]): string | null {
  if (kinds.length === 0) return null;
  const labels = kinds.map((kind) => KIND_LABELS[kind] ?? kind);
  const words = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
  return `Used by your ${words} ${kinds.length === 1 ? 'alert' : 'alerts'}`;
}

/** Only videos and pictures can have their black background removed. Sounds and fonts never send the choice. */
export function canRemoveBlack(file: { name: string; type: string }): boolean {
  if (/^(audio|font)\//.test(file.type)) return false;
  return !/\.(mp3|wav|ogg|oga|opus|flac|aac|m4a|ttf|otf|woff2?)$/i.test(file.name);
}
