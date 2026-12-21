// How a frame reaches the screen. The renderer (pixi-renderer.mjs) builds the
// scene graph; this module owns the targets and passes around it:
//
//   bg ──(lens filter, refreshed at features.bgHz)──> background cache (8-bit)
//   hole container ──(bloom: source, threshold, blur chain)──> glow sprite above the hole
//   scene (cached background sprite, world incl. hole and glow, ui, overlay)
//     ├─ tiers with post: ──> scene target (half-float when supported)
//     │                        └─ present pass (grade, tone curve, dither) ──> canvas
//     └─ low tier:        ──> canvas directly (no intermediate, no filters)
//
// Output rule (see pipeline.mjs): with a half-float scene target every shader
// writes linear light and the present pass alone applies exposure, the tone
// curve and dither; with an 8-bit target the hole keeps its own curve.
//
// Dynamic resolution resizes the canvas backing store and both targets; the
// browser scales the canvas to its CSS size and the DOM HUD stays native.
// Presentation only: nothing here reads or writes simulation state.
import { Container, RenderTexture } from 'pixi.js';
import { createHoleBloom, createPresentPass } from './post-fx.mjs';
import { gpuClass, isSoftwareRenderer } from './quality.mjs';

const MIN_RESOLUTION = .5;     // device pixels per CSS pixel never drop below this
const ULTRA_MAX_RATIO = 3;     // ultra may render above the usual 2x cap on dense screens
const WARMUP_SIZE = 64;        // offscreen target used to compile every shader once
// Linear scene exposure in HDR mode, applied once by the present pass.
export const HDR_EXPOSURE = 1;

// ---- GPU capabilities ----

function rendererName(gl) {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch { return ''; }
}

// Half-float colour targets need EXT_color_buffer_float (or _half_float) and
// must actually be complete on this driver. Tested once with raw GL; the
// previous bindings are restored so Pixi's state cache stays valid.
function halfFloatRenderable(gl) {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return false;
  const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D), previousFramebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  const texture = gl.createTexture(), framebuffer = gl.createFramebuffer();
  let complete = false;
  try {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 4, 4, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  } catch { complete = false; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, previousFramebuffer);
  gl.bindTexture(gl.TEXTURE_2D, previousTexture);
  gl.deleteFramebuffer(framebuffer); gl.deleteTexture(texture);
  return complete;
}

export function detectCaps(app) {
  const gl = app.renderer.gl;
  const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const name = rendererName(gl);
  return { webgl2, hdr: webgl2 && halfFloatRenderable(gl), gpu: gpuClass(name), software: isSoftwareRenderer(name) };
}

// ---- Black-frame watchdog ----
//
// The scene always clears to non-black navy, so a pure black frame means a GPU
// pass failed (seen on iOS webviews). The old watchdog read pixels
// synchronously every frame for two seconds, stalling the CPU on the GPU each
// time. This one samples five pixels on a handful of frames only, and on
// WebGL2 reads them into a pixel buffer that is collected frames later, once a
// fence says the GPU finished, so it never waits.
const PROBE_FRAMES = [6, 20, 40, 70, 110, 160];
const PROBE_POINTS = [[.1, .1], [.5, .15], [.9, .5], [.2, .85], [.5, .95]];
const BLACK_PROBES = 3; // consecutive black probes before falling back

export function createBlackFrameProbe(gl, webgl2, onBlack) {
  const state = { frame: 0, next: 0, streak: 0, done: true, pending: null, buffer: null, reads: 0, waited: 0 };
  const pixels = new Uint8Array(PROBE_POINTS.length * 4);
  function points() {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    return PROBE_POINTS.map(([fx, fy]) => [Math.floor(w * fx), Math.floor(h * fy)]);
  }
  function judge(data) {
    let lit = false;
    for (let i = 0; i < data.length; i += 4) if (data[i] | data[i + 1] | data[i + 2]) { lit = true; break; }
    state.streak = lit ? 0 : state.streak + 1;
    if (state.streak >= BLACK_PROBES) { state.done = true; onBlack(); }
  }
  function issue() {
    const readBinding = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING ?? gl.FRAMEBUFFER_BINDING);
    state.reads++;
    if (!webgl2) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const one = new Uint8Array(4);
      points().forEach(([x, y], i) => { gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); pixels.set(one, i * 4); });
      gl.bindFramebuffer(gl.FRAMEBUFFER, readBinding);
      judge(pixels);
      return;
    }
    state.buffer ??= gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, state.buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, pixels.length, gl.STREAM_READ);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    points().forEach(([x, y], i) => gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, i * 4));
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readBinding);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    state.pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }
  function collect() {
    const status = gl.clientWaitSync(state.pending, 0, 0);
    if (status !== gl.ALREADY_SIGNALED && status !== gl.CONDITION_SATISFIED) return;
    gl.deleteSync(state.pending); state.pending = null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, state.buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    judge(pixels);
  }
  return {
    // Start watching again (startup, resize, context restore, a new pass layout).
    arm() { if (state.pending) gl.deleteSync(state.pending); Object.assign(state, { frame: 0, next: 0, streak: 0, done: false, pending: null }); },
    stop() { state.done = true; },
    // After a lost context every GL object is gone; start from scratch.
    reset() { state.pending = null; state.buffer = null; state.done = true; },
    // Call right after the frame was drawn to the canvas, in the same task.
    afterFrame() {
      if (state.done) return;
      try {
        state.frame++;
        if (state.pending && ++state.waited > 60) { gl.deleteSync(state.pending); state.pending = null; }
        if (state.pending) collect();
        if (!state.pending && state.next < PROBE_FRAMES.length && state.frame >= PROBE_FRAMES[state.next]) { state.next++; state.waited = 0; issue(); }
        if (!state.pending && state.next >= PROBE_FRAMES.length) state.done = true;
      } catch { state.done = true; state.pending = null; }
    },
    get reads() { return state.reads; },
    get active() { return !state.done; },
    destroy() { if (state.pending) gl.deleteSync(state.pending); if (state.buffer) gl.deleteBuffer(state.buffer); state.done = true; },
  };
}

// ---- The pipeline ----

export function createRenderPipeline(app, caps, { onBlack = () => {} } = {}) {
  const renderer = app.renderer;
  const present = createPresentPass();
  const presentRoot = new Container();
  presentRoot.addChild(present.mesh);
  const probe = createBlackFrameProbe(renderer.gl, caps.webgl2, () => { failed = true; onBlack(); });
  const bloom = createHoleBloom(renderer);
  let failed = false;
  let width = 1, height = 1, resolution = 1, hdr = false, post = false;
  let sceneTarget = null;
  // The background cache persists across scene rebuilds; only its size changes.
  const background = RenderTexture.create({ width: 1, height: 1, resolution: 1 });
  let backgroundAt = -Infinity, backgroundDirty = true;

  function sceneFormat() { return hdr ? 'rgba16float' : 'rgba8unorm'; }
  function ensureSceneTarget() {
    if (sceneTarget && sceneTarget.source.format !== sceneFormat()) { present.clearSource(); sceneTarget.destroy(true); sceneTarget = null; }
    if (!sceneTarget) sceneTarget = RenderTexture.create({ width, height, resolution, format: sceneFormat() });
    else if (sceneTarget.width !== width || sceneTarget.height !== height || sceneTarget.source.resolution !== resolution) sceneTarget.resize(width, height, resolution);
  }

  // Apply a size and quality level. `ratio` is the reference density (100%),
  // `deviceRatio` the screen's own; returns the resolution now in use.
  function configure({ width: w, height: h, ratio, deviceRatio = ratio, tier, scale, features, reduced }) {
    const reference = tier === 'ultra' && !reduced ? Math.max(ratio, Math.min(deviceRatio, ULTRA_MAX_RATIO)) : ratio;
    const nextResolution = Math.max(MIN_RESOLUTION, Math.round(reference * scale * 100) / 100);
    const nextHdr = !failed && caps.hdr && features.post && features.hdr;
    const sizeChanged = w !== width || h !== height;
    const resized = sizeChanged || nextResolution !== resolution;
    // The black-frame probe watches for a pass layout that renders nothing
    // (seen on iOS). A new resolution keeps the layout, so it does not re-arm
    // the probe: each probe read is a GPU round trip that can stall a frame.
    const layoutChanged = nextHdr !== hdr || features.post !== post;
    width = w; height = h; resolution = nextResolution; hdr = nextHdr; post = features.post;
    if (resized) {
      renderer.resize(width, height, resolution);
      background.resize(width, height, resolution);
      backgroundDirty = true;
    }
    if (features.post) ensureSceneTarget();
    else if (sceneTarget) { present.clearSource(); sceneTarget.destroy(true); sceneTarget = null; }
    if (sceneTarget) present.setSource(sceneTarget, { hdr, exposure: hdr ? HDR_EXPOSURE : 1 });
    bloom.configure({ enabled: features.post && features.bloom, hdr, scale: features.bloomScale, levels: features.bloomLevels, resolution });
    if ((sizeChanged || layoutChanged) && features.post && !failed) probe.arm();
    return resolution;
  }

  // Redraw the background cache when it is due. `live` forces it (a comet
  // crossing, a tide ripple in the lens: fast motion that must not step).
  let framesSinceBackground = 0;
  function refreshBackground(bg, t, features, live = false) {
    framesSinceBackground++;
    const due = (t - backgroundAt >= 1 / features.bgHz || t < backgroundAt) && framesSinceBackground >= (features.bgEvery ?? 1);
    if (!backgroundDirty && !live && !due) return false;
    renderer.render({ container: bg, target: background, clear: true });
    backgroundAt = t; backgroundDirty = false; framesSinceBackground = 0;
    return true;
  }

  function draw(scene, features) {
    if (features.post && sceneTarget) {
      renderer.render({ container: scene, target: sceneTarget, clear: true });
      renderer.render({ container: presentRoot, clear: false });
    } else renderer.render({ container: scene, clear: true });
    if (features.post) probe.afterFrame();
  }

  // Compile every shader the scene can use while the lobby is showing, so
  // the first flight does not stall on lazy compilation. Everything hidden is
  // shown for one draw into a tiny offscreen target, then hidden again.
  // Compile every program before play: the scene (hidden nodes revealed), the
  // present pass, the bloom passes and `extras`: other trees to draw once, such
  // as the background with its lens filter and pixi-warmup.mjs's throwaway set.
  // Returns the time taken in milliseconds.
  // With full = false only visible nodes are drawn and the bloom passes are skipped.
  function warmUp(root, extras = [], { full = true } = {}) {
    const revealed = [];
    if (full) (function reveal(node) {
      if (!node.visible) { node.visible = true; revealed.push(node); }
      for (const child of node.children) reveal(child);
    })(root);
    const target = RenderTexture.create({ width: WARMUP_SIZE, height: WARMUP_SIZE, resolution: 1, format: sceneFormat() });
    const small = RenderTexture.create({ width: WARMUP_SIZE, height: WARMUP_SIZE, resolution: 1 });
    const started = performance.now();
    try {
      renderer.render({ container: root, target, clear: true });
      for (const tree of extras) renderer.render({ container: tree, target, clear: true });
      if (sceneTarget) renderer.render({ container: presentRoot, target, clear: true });
      if (full) bloom.warmUp(small);
    } catch { /* a failed warm-up only means compiling later */ }
    for (const node of revealed) node.visible = false;
    target.destroy(true); small.destroy(true);
    return performance.now() - started;
  }

  return {
    present, background, probe, bloom, configure, refreshBackground, draw, warmUp,
    // What shaders that draw into the scene should output (pipeline.mjs).
    get output() { return { hdr, exposure: hdr ? HDR_EXPOSURE : 1 }; },
    invalidateBackground() { backgroundDirty = true; },
    get resolution() { return resolution; },
    get hdr() { return hdr; },
    get failed() { return failed; },
    get textureBytes() {
      const bytes = t => t ? t.source.pixelWidth * t.source.pixelHeight * (t.source.format === 'rgba16float' ? 8 : 4) : 0;
      return bytes(sceneTarget) + bytes(background) + bloom.textureBytes;
    },
    destroy() { probe.destroy(); bloom.destroy(); present.clearSource(); present.destroy(); presentRoot.destroy(); sceneTarget?.destroy(true); background.destroy(true); },
  };
}
