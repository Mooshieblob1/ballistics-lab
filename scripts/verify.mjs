import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as viteBuild } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const cfOutDir = path.join(rootDir, '.svelte-kit', 'cloudflare');
const immDir = path.join(cfOutDir, '_app', 'immutable');

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

// ============================================================
// 1. Cloudflare SvelteKit Build, CSP, Security & Source Audits
// ============================================================
assert(fs.existsSync(path.join(cfOutDir, '_worker.js')), 'Missing .svelte-kit/cloudflare/_worker.js');
assert(fs.existsSync(path.join(cfOutDir, '_headers')), 'Missing .svelte-kit/cloudflare/_headers');
assert(fs.existsSync(path.join(cfOutDir, 'favicon.svg')), 'Missing .svelte-kit/cloudflare/favicon.svg');
assert(fs.existsSync(immDir), 'Missing .svelte-kit/cloudflare/_app/immutable');

const immFiles = walkFiles(immDir);
const jsBundles = immFiles.filter((f) => f.endsWith('.js')).map((f) => path.relative(cfOutDir, f).replace(/\\/g, '/'));
const cssBundles = immFiles.filter((f) => f.endsWith('.css')).map((f) => path.relative(cfOutDir, f).replace(/\\/g, '/'));
const wasmBundles = immFiles.filter((f) => f.endsWith('.wasm')).map((f) => path.relative(cfOutDir, f).replace(/\\/g, '/'));

assert(jsBundles.length >= 1, 'Expected at least 1 hashed JS bundle in _app/immutable');
assert(cssBundles.length >= 1, 'Expected at least 1 hashed CSS bundle in _app/immutable');
assert(wasmBundles.length >= 1, 'Expected at least 1 hashed WASM asset in _app/immutable');

const wasmBuiltPath = path.join(cfOutDir, wasmBundles[0]);
const wasmBytes = fs.statSync(wasmBuiltPath).size;
assert(wasmBytes > 100000, `Expected substantial compiled WASM module, got ${wasmBytes} bytes`);

// Check CSP & security headers config
const svelteConfigTxt = fs.readFileSync(path.join(rootDir, 'svelte.config.js'), 'utf8');
assert(svelteConfigTxt.includes("mode: 'nonce'"), "svelte.config.js must enable csp.mode = 'nonce'");
assert(svelteConfigTxt.includes('wasm-unsafe-eval'), "svelte.config.js script-src must include 'wasm-unsafe-eval'");
assert(svelteConfigTxt.includes("'style-src': ['self']"), "svelte.config.js must lock style-src to 'self'");
assert(svelteConfigTxt.includes("'frame-ancestors': ['none']"), "svelte.config.js must set frame-ancestors 'none'");
assert(!/'unsafe-inline'/.test(svelteConfigTxt) && !/'unsafe-eval'/.test(svelteConfigTxt), 'CSP must not allow unsafe-inline or unsafe-eval');

const hooksTxt = fs.readFileSync(path.join(rootDir, 'src', 'hooks.server.ts'), 'utf8');
for (const h of ['X-Content-Type-Options', 'nosniff', 'X-Frame-Options', 'DENY', 'Referrer-Policy', 'no-referrer', 'Permissions-Policy']) {
  assert(hooksTxt.includes(h), `src/hooks.server.ts missing security header token "${h}"`);
}

const appHtmlTxt = fs.readFileSync(path.join(rootDir, 'src', 'app.html'), 'utf8');
assert(appHtmlTxt.includes('<div class="contents">%sveltekit.body%</div>'), 'src/app.html must wrap body with class="contents" (no inline style)');
assert(!/\sstyle\s*=/i.test(appHtmlTxt), 'Inline style attribute prohibited by strict CSP in src/app.html');
for (const tag of [...appHtmlTxt.matchAll(/<script\b([^>]*)>/gi)]) {
  assert(/\bsrc=/i.test(tag[1]), 'Inline <script> prohibited by strict CSP in src/app.html');
}

// Handwritten src/ audit (zero any, zero unsafe sinks, zero inline style, zero sub-12px classes, zero CDNs)
const bannedCdns = ['gstatic.com', 'cdn.jsdelivr', 'unpkg.com'];
const unsafeSinks = ['{@html', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function'];
const handwrittenSrc = walkFiles(path.join(rootDir, 'src')).filter((f) => {
  const rel = path.relative(rootDir, f).replace(/\\/g, '/');
  if (rel.startsWith('src/lib/wasm/pkg/') || rel.startsWith('src/lib/generated/')) return false;
  return /\.(ts|svelte|html|css)$/.test(rel);
});
assert(handwrittenSrc.length >= 15, 'Expected handwritten TypeScript/SvelteKit sources under src/');

for (const file of handwrittenSrc) {
  const rel = path.relative(rootDir, file).replace(/\\/g, '/');
  const txt = fs.readFileSync(file, 'utf8');
  assert(!/:\s*any\b|\bas\s+any\b|<any>/.test(txt), `Forbidden TypeScript "any" found in ${rel}`);
  for (const sink of unsafeSinks) {
    assert(!txt.includes(sink), `Unsafe sink "${sink}" found in ${rel}`);
  }
  assert(!/\sstyle\s*=/i.test(txt), `Inline style attribute prohibited by strict CSP in ${rel}`);
  assert(!/text-\[(?:[0-9]|1[01])px\]/.test(txt), `Sub-12px Tailwind text-[...] class found in ${rel}`);
  for (const cdn of bannedCdns) {
    assert(!txt.includes(cdn), `Unexpected external CDN (${cdn}) in ${rel}`);
  }
}

for (const rel of jsBundles) {
  const txt = fs.readFileSync(path.join(cfOutDir, rel), 'utf8');
  for (const cdn of bannedCdns) {
    assert(!txt.includes(cdn), `Unexpected external CDN (${cdn}) in ${rel}`);
  }
}

const compiledCss = cssBundles.map((rel) => fs.readFileSync(path.join(cfOutDir, rel), 'utf8')).join('\n');
for (const needle of [
  '--primary', '--card', 'meter-bar', 'xray-stacked', '390px',
  'touch-pan-y', 'touch-none', 'animate-pulse', 'opacity-40',
  'cursor-not-allowed', 'grid-cols-2', 'grid-cols-3', 'col-span-3', 'truncate'
]) {
  assert(compiledCss.includes(needle), `Compiled CSS missing "${needle}"`);
}

const fireBarTxt = fs.readFileSync(path.join(rootDir, 'src', 'lib', 'components', 'FireControlBar.svelte'), 'utf8');
const stageTxt = fs.readFileSync(path.join(rootDir, 'src', 'lib', 'components', 'CanvasStage.svelte'), 'utf8');
const suppCardTxt = fs.readFileSync(path.join(rootDir, 'src', 'lib', 'components', 'SuppressorCard.svelte'), 'utf8');
assert(fireBarTxt.includes('id="btn-fire"') && fireBarTxt.includes('touch-none'), '#btn-fire must retain touch-none');
assert(stageTxt.includes('id="sim-canvas"') && stageTxt.includes('touch-pan-y'), '#sim-canvas must use touch-pan-y');
assert(stageTxt.includes("e.pointerType === 'touch'"), '#sim-canvas must ignore touch pointerdown so page scrolls');
assert(suppCardTxt.includes('id="gas-boundary-group"') && suppCardTxt.includes('Open Field') && suppCardTxt.includes('Enclosed Box'), 'SuppressorCard.svelte must render Open Field / Enclosed Box toggle');

const wranglerCfg = JSON.parse(fs.readFileSync(path.join(rootDir, 'wrangler.jsonc'), 'utf8'));
assert.strictEqual(wranglerCfg.main, '.svelte-kit/cloudflare/_worker.js');
assert.strictEqual(wranglerCfg.assets?.directory, '.svelte-kit/cloudflare');
assert.strictEqual(wranglerCfg.assets?.binding, 'ASSETS');
assert(wranglerCfg.compatibility_date, 'wrangler.jsonc missing compatibility_date');
assert(Array.isArray(wranglerCfg.routes) && wranglerCfg.routes.some((r) => r.pattern === 'ballistics.mooshieblob.com' && r.custom_domain === true));
assert.strictEqual(wranglerCfg.observability?.enabled, true, 'Observability logs must be enabled');
assert.strictEqual(wranglerCfg.observability?.traces?.enabled, true, 'Observability traces must be enabled');

// ============================================================
// 2. Bundle Rust WASM + Strict TS Engine Harness in Temp Dir
// ============================================================
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ballistics-verify-'));
try {
  const entryPath = path.join(tmpDir, 'entry.ts');
  fs.writeFileSync(
    entryPath,
    [
      "export * from '$lib/wasm/engine.js';",
      "export { BallisticsAudioEngine } from '$lib/audio/audioEngine.js';",
      "export { BallisticsVisualizer } from '$lib/render/ballisticsVisualizer.js';",
      "export { ActionXrayRenderer } from '$lib/render/actionXrayRenderer.js';",
      "export { BallisticsLabController } from '$lib/state/labController.js';",
      "export { getThemePalette } from '$lib/theme/palette.js';"
    ].join('\n')
  );

  await viteBuild({
    configFile: false,
    logLevel: 'silent',
    resolve: {
      alias: {
        $lib: path.join(rootDir, 'src', 'lib')
      }
    },
    build: {
      outDir: tmpDir,
      emptyOutDir: false,
      minify: false,
      lib: {
        entry: entryPath,
        formats: ['es'],
        fileName: () => 'harness.mjs'
      }
    }
  });

  const harness = await import(pathToFileURL(path.join(tmpDir, 'harness.mjs')).href);
  const srcWasmBytes = fs.readFileSync(path.join(rootDir, 'src', 'lib', 'wasm', 'pkg', 'ballistics_core_bg.wasm'));
  harness.initBallisticsCoreSync(srcWasmBytes);

  // ============================================================
  // 3. Tracked Canvas & WebAudio Test Doubles
  // ============================================================
  function makeTrackedContext() {
    const fills = [];
    const texts = [];
    const lines = [];
    let currentPath = [];
    let lastPt = null;
    const gradient = { addColorStop: () => {} };
    const checkNums = (args, name) => {
      for (const a of args) {
        if (typeof a === 'number' && !Number.isFinite(a)) {
          throw new Error(`Non-finite canvas arg in ${name}: ${a}`);
        }
      }
    };
    let saveDepth = 0;
    const ctx = {
      fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, font: '12px monospace',
      textAlign: 'left', textBaseline: 'top', globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter',
      shadowColor: 'transparent', shadowBlur: 0, imageSmoothingEnabled: true,
      save: () => { saveDepth++; },
      restore: () => { saveDepth--; if (saveDepth < 0) throw new Error('restore without save'); },
      setTransform: (...a) => checkNums(a, 'setTransform'),
      translate: (...a) => checkNums(a, 'translate'),
      rotate: (...a) => checkNums(a, 'rotate'),
      scale: (...a) => checkNums(a, 'scale'),
      beginPath: () => { currentPath = []; lastPt = null; },
      closePath: () => {},
      moveTo: (x, y) => { checkNums([x, y], 'moveTo'); lastPt = [x, y]; currentPath.push([x, y]); },
      lineTo: (x, y) => { checkNums([x, y], 'lineTo'); if (lastPt) lines.push([lastPt[0], lastPt[1], x, y]); lastPt = [x, y]; currentPath.push([x, y]); },
      arc: (...a) => { checkNums(a, 'arc'); if (a[2] < 0) throw new Error('Negative arc radius: ' + a[2]); },
      arcTo: (...a) => checkNums(a, 'arcTo'),
      ellipse: (...a) => { checkNums(a, 'ellipse'); if (a[2] < 0 || a[3] < 0) throw new Error('Negative ellipse radius'); },
      rect: (x, y, w, h) => { checkNums([x, y, w, h], 'rect'); currentPath.push([x, y], [x + w, y + h]); },
      roundRect: (x, y, w, h, ...rest) => { checkNums([x, y, w, h, ...rest], 'roundRect'); currentPath.push([x, y], [x + w, y + h]); },
      quadraticCurveTo: (cx, cy, x, y) => { checkNums([cx, cy, x, y], 'quadraticCurveTo'); currentPath.push([cx, cy], [x, y]); },
      bezierCurveTo: (...a) => checkNums(a, 'bezierCurveTo'),
      fill: () => { fills.push({ style: ctx.fillStyle, pts: [...currentPath] }); },
      stroke: () => {},
      clip: () => {},
      fillRect: (x, y, w, h) => { checkNums([x, y, w, h], 'fillRect'); fills.push({ style: ctx.fillStyle, pts: [[x, y], [x + w, y + h]] }); },
      strokeRect: (...a) => checkNums(a, 'strokeRect'),
      clearRect: (...a) => checkNums(a, 'clearRect'),
      setLineDash: () => {},
      fillText: (txt, x, y) => { checkNums([x, y], 'fillText'); texts.push(txt); },
      strokeText: (txt, x, y) => checkNums([x, y], 'strokeText'),
      measureText: (txt) => ({ width: String(txt || '').length * 7 }),
      createLinearGradient: (...a) => { checkNums(a, 'createLinearGradient'); return gradient; },
      createRadialGradient: (...a) => { checkNums(a, 'createRadialGradient'); return gradient; },
      _getDepth: () => saveDepth,
      _resetDepth: () => { saveDepth = 0; },
      _fills: fills,
      _texts: texts,
      _lines: lines,
      _clearLog: () => { fills.length = 0; texts.length = 0; lines.length = 0; }
    };
    return ctx;
  }

  class CanvasMock {
    constructor(w, h) {
      this.width = w;
      this.height = h;
      this._ctx = makeTrackedContext();
    }
    getBoundingClientRect() { return { width: this.width, height: this.height, top: 0, left: 0 }; }
    getContext() { return this._ctx; }
  }

  let simRealSec = 10.0;
  let nextTimerId = 1;
  const activeIntervals = new Map();
  let isLightTheme = false;

  const makeAudioParam = (v = 0) => {
    const p = {
      value: v,
      setValueAtTime: (val) => { p.value = val; },
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
      setTargetAtTime: (val) => { p.value = val; },
      cancelScheduledValues: () => {}
    };
    return p;
  };
  class MockAudioContext {
    constructor() { this.sampleRate = 48000; this.state = 'running'; this.destination = { connect: () => {} }; }
    get currentTime() { return simRealSec; }
    resume() { return Promise.resolve(); }
    createGain() { return { gain: makeAudioParam(1), connect: () => {}, disconnect: () => {} }; }
    createBiquadFilter() { return { type: 'lowpass', frequency: makeAudioParam(1000), Q: makeAudioParam(1), gain: makeAudioParam(0), connect: () => {} }; }
    createDynamicsCompressor() { return { threshold: makeAudioParam(-14), knee: makeAudioParam(12), ratio: makeAudioParam(8), attack: makeAudioParam(0.002), release: makeAudioParam(0.05), connect: () => {} }; }
    createWaveShaper() { return { curve: null, oversample: '4x', connect: () => {} }; }
    createAnalyser() { return { fftSize: 256, getFloatTimeDomainData: (arr) => arr.fill(0), connect: () => {} }; }
    createOscillator() { return { type: 'sine', frequency: makeAudioParam(440), connect: () => {}, start: () => {}, stop: () => {}, disconnect: () => {} }; }
    createBuffer(ch, len, sr) { const c = Array.from({ length: ch }, () => new Float32Array(len)); return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: (i) => c[i] }; }
    createBufferSource() { return { buffer: null, playbackRate: makeAudioParam(1), connect: () => {}, start: () => {}, stop: () => {}, disconnect: () => {} }; }
  }

  globalThis.window = {
    devicePixelRatio: 1,
    AudioContext: MockAudioContext,
    addEventListener: () => {},
    removeEventListener: () => {},
    setInterval: (fn, ms) => {
      const id = nextTimerId++;
      activeIntervals.set(id, { fn, intervalSec: ms / 1000, nextFire: simRealSec + ms / 1000 });
      return id;
    },
    clearInterval: (id) => { activeIntervals.delete(id); },
    requestAnimationFrame: () => 1
  };
  globalThis.document = {
    documentElement: {
      classList: { contains: (c) => (c === 'light' ? isLightTheme : false) },
      style: { getPropertyValue: () => '' }
    },
    activeElement: null,
    hidden: false,
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  globalThis.performance = { now: () => simRealSec * 1000 };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
  globalThis.ResizeObserver = function () {
    this.observe = () => {};
    this.disconnect = () => {};
  };

  // ============================================================
  // 4. Functional Simulator & Rust WASM Parity Assertions
  // ============================================================
  const simCanvas = new CanvasMock(760, 360);
  const xrayCanvas = new CanvasMock(760, 275);
  const ctrl = new harness.BallisticsLabController();
  ctrl.attachRenderers(simCanvas, xrayCanvas);

  const catalog = harness.getWeaponCatalog();
  const allIds = Object.keys(catalog.weapons);
  assert.strictEqual(allIds.length, 40, 'Expected 40 weapons in Rust WASM catalog');

  const shotLog = [];
  const origTrigger = ctrl.audio.triggerShot.bind(ctrl.audio);
  ctrl.audio.triggerShot = function (timeSec, params) {
    shotLog.push({
      time: timeSec,
      simOffset: ctrl.state.simClockSec + (timeSec - simRealSec) * ctrl.state.timeScale,
      effectiveRpm: params.effectiveRpm,
      acousticRpm: params.acousticRpm
    });
    return origTrigger(timeSec, params);
  };

  const clackLog = [];
  const origClack = ctrl.audio._triggerMetallicClack.bind(ctrl.audio);
  ctrl.audio._triggerMetallicClack = function (ctx, tStart, peak, freqA, freqB, durSec, voiceGain, stopNodes, trackEnd) {
    clackLog.push({ tStart, peak, freqA, freqB, durSec });
    return origClack(ctx, tStart, peak, freqA, freqB, durSec, voiceGain, stopNodes, trackEnd);
  };

  function advanceReal(durSec, stepSec = 0.005) {
    const steps = Math.max(1, Math.round(durSec / stepSec));
    for (let i = 0; i < steps; i++) {
      simRealSec += stepSec;
      ctrl.syncSimClock();
      for (const [, rec] of [...activeIntervals.entries()]) {
        if (simRealSec + 1e-9 >= rec.nextFire) {
          rec.nextFire += rec.intervalSec;
          rec.fn();
        }
      }
      ctrl.stepFrame(simRealSec * 1000);
    }
  }

  function resetWeapon(wId) {
    ctrl.stopAllFiring();
    shotLog.length = 0;
    clackLog.length = 0;
    simRealSec += 2.0;
    ctrl.state.lastClockRealSec = null;
    ctrl.syncSimClock();
    ctrl.selectWeapon(wId);
    ctrl.state.timeScale = 1;
    ctrl.state.suppressorMode = 'none';
    ctrl.state.ammoMode = 'super';
    ctrl.setRpm(catalog.weapons[wId].defaultRpm);
    return ctrl.getViewModel();
  }

  // AN-94 600 RPM auto vs 1800 RPM 2-Rd + spam guard + 2 clacks per shot
  resetWeapon('an94');
  ctrl.beginHoldFire();
  advanceReal(0.35, 0.005);
  ctrl.endHoldFire();
  assert.strictEqual(shotLog.length, 4);
  assert(Math.abs((shotLog[1].time - shotLog[0].time) * 1000 - 100.0) < 0.5);

  resetWeapon('an94');
  for (let k = 0; k < 20; k++) {
    ctrl.triggerBurst();
    advanceReal(0.015, 0.005);
  }
  assert(shotLog.length >= 4 && shotLog.length % 2 === 0);
  assert(Math.abs((shotLog[1].time - shotLog[0].time) * 1000 - 33.333) < 0.5);
  assert((shotLog[2].time - shotLog[1].time) * 1000 >= 99.5);
  assert.strictEqual(clackLog.length, shotLog.length * 2);

  // G11 460 RPM auto vs 2100 RPM 3-Rd + 6 clacks + zero brass
  resetWeapon('g11');
  ctrl.triggerBurst();
  advanceReal(0.16, 0.005);
  assert.strictEqual(shotLog.length, 3);
  assert.strictEqual(clackLog.length, 6);
  assert(Math.abs((shotLog[1].time - shotLog[0].time) * 1000 - 28.571) < 0.5);
  assert(Math.abs((shotLog[2].time - shotLog[1].time) * 1000 - 28.571) < 0.5);
  assert(Math.abs((ctrl.state.nextReadySimSec - shotLog[2].simOffset) * 1000 - 130.435) < 0.5);
  assert.strictEqual(catalog.weapons.g11.isCaseless, true);
  assert.strictEqual(catalog.weapons.g11.ejectStyle, 'none');

  // Nagant M1895 recessed bullet geometry
  const nCtx = makeTrackedContext();
  isLightTheme = false;
  const palDark = harness.getThemePalette();
  nCtx._clearLog();
  ctrl.xrayRenderer._drawCartridge(nCtx, 100, 120, 40, 4.4, 'nagant', palDark, 'live');
  const maxBrass = Math.max(...nCtx._fills.filter((f) => f.style === palDark.brass).flatMap((f) => f.pts.map((p) => p[0])));
  const maxCopper = Math.max(...nCtx._fills.filter((f) => f.style === palDark.copper).flatMap((f) => f.pts.map((p) => p[0])));
  assert((maxBrass - maxCopper) / 40 >= 0.15, 'Nagant bullet must sit recessed inside brass mouth');

  // DSP anti-clipping limiter check
  const curve = harness.buildSoftLimiterCurve();
  let clippedSamples = 0;
  let maxCurve = 0;
  for (let i = 0; i < curve.length; i++) {
    if (Math.abs(curve[i]) > 1.0) clippedSamples++;
    maxCurve = Math.max(maxCurve, Math.abs(curve[i]));
  }
  assert.strictEqual(clippedSamples, 0);
  assert(maxCurve <= 0.892);

  // All 40 weapons across Dark & Light themes (240 render passes)
  let renderPasses = 0;
  const origVisGetState = ctrl.visualizer.getState;
  const origXrayGetState = ctrl.xrayRenderer.getState;
  for (const lightFlag of [false, true]) {
    isLightTheme = lightFlag;
    ctrl.visualizer.refreshTheme();
    ctrl.xrayRenderer.refreshTheme();
    for (const id of allIds) {
      const w = catalog.weapons[id];
      for (const pFrac of [0, 0.25, 0.75]) {
        const fakeSt = {
          weapon: w, rpm: w.defaultRpm, timeScale: 1,
          suppressorMode: w.canSuppress ? 'baffles' : 'none',
          cutawayEnabled: true, schlierenEnabled: false, fluidBoundaryMode: 'open',
          wipeIntegrity: 90, wipeWetMode: 'dry', wetFluid: 100,
          ammoMode: w.integralSuppressor ? 'sub' : 'super', ammoTypeId: w.ammoTypes?.[0]?.id ?? null,
          shotgunPayload: 'buckshot', rangeMeters: 50,
          simClockSec: 1.0 + pFrac * (60 / w.defaultRpm), lastShotSimSec: 1.0,
          nextReadySimSec: 1.0 + (60 / w.defaultRpm), cycleDurSim: 60 / w.defaultRpm,
          cycleEvents: [], isBurstMode: false, isFiring: pFrac > 0
        };
        xrayCanvas._ctx._resetDepth();
        ctrl.xrayRenderer.getState = () => fakeSt;
        ctrl.xrayRenderer.draw();
        assert.strictEqual(xrayCanvas._ctx._getDepth(), 0);

        simCanvas._ctx._resetDepth();
        ctrl.visualizer.getState = () => fakeSt;
        ctrl.visualizer._advancePhysics(0.005, 0.005, fakeSt);
        ctrl.visualizer.draw(0.005);
        assert.strictEqual(simCanvas._ctx._getDepth(), 0);
        renderPasses++;
      }
    }
  }

  // ============================================================
  // 5. Mobile Viewport & Touch Responsiveness Checks (360px portrait)
  // ============================================================
  resetWeapon('g19');
  assert.strictEqual(ctrl.getViewModel().xrayStacked, false);
  ctrl.setSuppressorMode('baffles_wipes');
  assert.strictEqual(ctrl.getViewModel().xrayStacked, true);
  ctrl.setSuppressorMode('none');
  assert.strictEqual(ctrl.getViewModel().xrayStacked, false);

  ctrl.visualizer.width = 360;
  ctrl.visualizer.height = 290;
  ctrl.xrayRenderer.width = 360;
  ctrl.xrayRenderer.height = 390;

  let mobilePasses = 0;
  for (const cfg of [
    { id: 'an94', supp: 'baffles', range: 5, hyper: true },
    { id: 'm134', supp: 'none', range: 50, hyper: false },
    { id: 'g19', supp: 'baffles_wipes', range: 50, hyper: false },
    { id: 'welrod', supp: 'baffles_wipes', range: 50, hyper: false },
    { id: 'g11', supp: 'baffles', range: 50, hyper: true },
    { id: 'nagant_m1895', supp: 'baffles_wipes', range: 5, hyper: false }
  ]) {
    const w = catalog.weapons[cfg.id];
    const pal = harness.getThemePalette();
    const dur = cfg.hyper ? (60 / w.burstRpm) : (60 / w.defaultRpm);
    const st = {
      weapon: w, rpm: w.defaultRpm, timeScale: 1, suppressorMode: cfg.supp,
      cutawayEnabled: true, schlierenEnabled: false, fluidBoundaryMode: 'open',
      wipeIntegrity: 90, wipeWetMode: 'dry', wetFluid: 100,
      ammoMode: w.integralSuppressor ? 'sub' : 'super', ammoTypeId: w.ammoTypes?.[0]?.id ?? null,
      shotgunPayload: 'buckshot', rangeMeters: cfg.range,
      simClockSec: 1.0 + dur * 0.4, lastShotSimSec: 1.0,
      nextReadySimSec: 1.0 + dur, cycleDurSim: dur,
      cycleEvents: cfg.hyper ? [{
        startSimSec: 1.0, durSim: dur, endSimSec: 1.0 + dur,
        burstStep: 1, burstTotal: w.burstCount, isHyperburst: true,
        isRechamber: false, rechamberLabel: '', activeRpm: w.burstRpm
      }] : [],
      isBurstMode: false,
      isFiring: true
    };
    ctrl.visualizer.getState = () => st;
    ctrl.visualizer._advancePhysics(0.002, 0.002, st);
    const hudCtx = simCanvas._ctx;
    hudCtx._clearLog();
    hudCtx._resetDepth();
    ctrl.visualizer._drawHud(hudCtx, 360, st, harness.computeSuppressionMetrics(cfg.id, cfg.supp, 90, 'dry', 100), { waveform: null, peakLinear: 0, peakDb: -Infinity, clipped: false }, pal, false);
    assert.strictEqual(hudCtx._getDepth(), 0, `Unbalanced save/restore in mobile _drawHud (${cfg.id})`);
    for (const fill of hudCtx._fills) {
      for (const [fx] of fill.pts) {
        assert(fx >= 0 && fx <= 360, `HUD overflowed 360px canvas width on ${cfg.id}: x=${fx}`);
      }
    }

    if (cfg.supp !== 'none') {
      for (const lightFlag of [false, true]) {
        isLightTheme = lightFlag;
        ctrl.xrayRenderer.refreshTheme();
        const xctx = xrayCanvas._ctx;
        xctx._clearLog();
        xctx._resetDepth();
        ctrl.xrayRenderer.getState = () => st;
        ctrl.xrayRenderer.draw();
        assert.strictEqual(xctx._getDepth(), 0);
        const splitY = Math.round(390 * 0.59);
        assert(xctx._lines.some(([x0, y0, x1, y1]) => x0 === 12 && x1 === 348 && y0 === splitY && y1 === splitY), `Expected horizontal stack divider on ${cfg.id} at 360px`);
        mobilePasses++;
      }
      isLightTheme = false;
    }
  }

  ctrl.visualizer.width = 760;
  ctrl.visualizer.height = 360;
  ctrl.visualizer.getState = origVisGetState;
  ctrl.xrayRenderer.width = 760;
  ctrl.xrayRenderer.height = 275;
  ctrl.xrayRenderer.getState = origXrayGetState;

  // ============================================================
  // 6. Single-Shot, Tap & Sustained Full-Auto Loudness Scaling
  // ============================================================
  for (const w of Object.values(catalog.weapons)) {
    const singleFloor = harness.computeAcousticRpm(Infinity, w.defaultRpm, 1, false);
    assert(singleFloor <= 60, `Expected singleFloor <= 60 on ${w.id}, got ${singleFloor}`);
    const sc = harness.computeRateScaling(singleFloor, w.tailDur);
    assert.strictEqual(sc.overlap, 1);
    assert.strictEqual(sc.crackScale, 1);
    assert.strictEqual(sc.bodyScaleGain, 1);
    assert.strictEqual(sc.tailScale, 1);
    assert.strictEqual(sc.lowMudDb, 0);
  }

  resetWeapon('m134');
  assert.strictEqual(ctrl.audio.lowMudFilter.gain.value, 0, 'Idle lowMudFilter must sit at 0 dB');

  for (const wid of ['m4a1', 'g19', 'mg42', 'm134']) {
    resetWeapon(wid);
    ctrl.triggerSingle();
    assert.strictEqual(shotLog.length, 1);
    assert.strictEqual(shotLog[0].acousticRpm, 60);
    const apSingle = harness.computeShotAudioParams(
      wid, 'none', 100, 'super', shotLog[0].effectiveRpm, 1, 1, 'dry', 100,
      { acousticRpm: shotLog[0].acousticRpm }
    );
    assert.strictEqual(apSingle.scale.crackScale, 1);
    assert.strictEqual(apSingle.scale.bodyScaleGain, 1);
    assert.strictEqual(apSingle.scale.tailScale, 1);
    if (!catalog.weapons[wid].isRotary) {
      assert(apSingle.mechFwdPeak > 0);
    }
    advanceReal(0.05, 0.005);
    assert.strictEqual(ctrl.audio.lowMudFilter.gain.value, 0);
  }

  resetWeapon('m4a1');
  ctrl.beginHoldFire();
  ctrl.endHoldFire();
  assert.strictEqual(shotLog.length, 1);
  assert.strictEqual(shotLog[0].acousticRpm, 60);
  assert.strictEqual(ctrl.audio.lowMudFilter.gain.value, 0);

  resetWeapon('m4a1');
  for (let c = 0; c < 3; c++) {
    ctrl.triggerSingle();
    advanceReal(0.25, 0.005);
  }
  assert.strictEqual(shotLog.length, 3);
  for (let c = 0; c < 3; c++) {
    assert.strictEqual(shotLog[c].acousticRpm, 60);
  }

  resetWeapon('m4a1');
  ctrl.beginHoldFire();
  advanceReal(0.25, 0.005);
  assert(shotLog.length >= 4);
  assert.strictEqual(shotLog[0].acousticRpm, 60);
  assert(Math.abs(shotLog[1].acousticRpm - (60 + (800 - 60) * 0.55)) < 1);
  assert(Math.abs(shotLog[2].acousticRpm - 800) < 0.01);
  assert(ctrl.audio.lowMudFilter.gain.value < 0);
  ctrl.endHoldFire();
  assert.strictEqual(ctrl.audio.lowMudFilter.gain.value, 0);

  resetWeapon('m134');
  ctrl.beginHoldFire();
  advanceReal(0.08, 0.005);
  assert(shotLog.length >= 4);
  assert.strictEqual(shotLog[0].acousticRpm, 60);
  assert(shotLog[1].acousticRpm > 1000 && shotLog[1].acousticRpm < 3000);
  assert(Math.abs(shotLog[2].acousticRpm - 3000) < 0.01);
  ctrl.endHoldFire();

  const coldAudio = new harness.BallisticsAudioEngine();
  const freshCtx = coldAudio.ensureStarted();
  assert(freshCtx);
  assert.strictEqual(coldAudio.consumeStartLeadSec(), 0.030);
  assert.strictEqual(coldAudio.consumeStartLeadSec(), 0.004);
  freshCtx.state = 'suspended';
  coldAudio.ensureStarted();
  assert.strictEqual(coldAudio.consumeStartLeadSec(), 0.030);
  assert.strictEqual(ctrl.audio.busCompressor.threshold.value, -10);
  assert.strictEqual(ctrl.audio.busCompressor.ratio.value, 4.5);

  // ============================================================
  // 7. Inherently Subsonic Weapons Lock Out Supersonic Toggle
  // ============================================================
  const expectedSubsonicOnly = new Set([
    'm1911', 'vector', 'thompson_m1a1', 'welrod', 'ppk', 'ruger_mk4', 'nagant_m1895'
  ]);
  ctrl.state.preferredAmmoMode = 'super';
  let subsonicLockedCount = 0;
  let supersonicCapableCount = 0;
  for (const id of allIds) {
    const w = catalog.weapons[id];
    ctrl.selectWeapon(id);
    const vm = ctrl.getViewModel();
    if (expectedSubsonicOnly.has(id)) {
      subsonicLockedCount++;
      assert.strictEqual(harness.isInherentlySubsonic(id), true);
      assert(w.super.vel <= 343 && w.sub.vel <= 343);
      assert.strictEqual(ctrl.state.ammoMode, 'sub');
      assert.strictEqual(vm.superAmmoDisabled, true);
      assert(vm.ammoCompatNote.length > 0);
      ctrl.setAmmoMode('super');
      assert.strictEqual(ctrl.state.ammoMode, 'sub');
      const ball = harness.computeBallistics(id, 'super', 'buckshot', 50);
      assert.strictEqual(ball.ammoMode, 'sub');
      assert.strictEqual(ball.isSupersonic, false);
      const ap = harness.computeShotAudioParams(id, 'none', 100, 'super', 60, 1, 1, 'dry', 100, null);
      assert.strictEqual(ap.nWavePeak, 0);
    } else {
      supersonicCapableCount++;
      assert.strictEqual(harness.isInherentlySubsonic(id), false);
      assert(w.super.vel > 343);
      assert.strictEqual(vm.superAmmoDisabled, false);
      assert.strictEqual(vm.ammoCompatNote, '');
    }
  }
  assert.strictEqual(subsonicLockedCount, 7);
  assert.strictEqual(supersonicCapableCount, 33);

  ctrl.state.preferredAmmoMode = 'super';
  ctrl.selectWeapon('m4a1');
  assert.strictEqual(ctrl.state.ammoMode, 'super');
  ctrl.selectWeapon('m1911');
  assert.strictEqual(ctrl.state.ammoMode, 'sub');
  assert.strictEqual(ctrl.getViewModel().superAmmoDisabled, true);
  ctrl.selectWeapon('ak47');
  assert.strictEqual(ctrl.state.ammoMode, 'super');
  assert.strictEqual(ctrl.getViewModel().superAmmoDisabled, false);

  ctrl.setAmmoMode('sub');
  assert.strictEqual(ctrl.state.ammoMode, 'sub');
  assert.strictEqual(ctrl.state.preferredAmmoMode, 'sub');
  ctrl.selectWeapon('ppk');
  assert.strictEqual(ctrl.state.ammoMode, 'sub');
  ctrl.selectWeapon('m4a1');
  assert.strictEqual(ctrl.state.ammoMode, 'sub');
  ctrl.state.preferredAmmoMode = 'super';
  ctrl.selectWeapon('m4a1');

  // ============================================================
  // 8. Wipe Wear, JHP Lockout, Subsonic Loads & Visual Rechambering
  // ============================================================
  for (const wid of ['m4a1', 'ak47', 'g19', 'm1911', 'welrod']) {
    const w = catalog.weapons[wid];
    const safeWears = [];
    for (const at of w.ammoTypes) {
      if (harness.isWipeIncompatibleAmmo(wid, at.id)) continue;
      const wearDry = harness.computeWipeWearPerShot(wid, 'sub', at.id, 'baffles_wipes', 100, 'dry', 100);
      const wearWet = harness.computeWipeWearPerShot(wid, 'sub', at.id, 'baffles_wipes', 100, 'wet', 100);
      assert(wearWet < wearDry || wearDry === 0.8);
      safeWears.push(wearDry);
    }
    const minWear = Math.min(...safeWears);
    const maxWear = Math.max(...safeWears);
    assert(maxWear > minWear * 1.25);
  }

  const w22 = harness.computeWipeWearPerShot('ruger_mk4', 'sub', '22_lrn', 'baffles_wipes', 100, 'dry', 100);
  const w45 = harness.computeWipeWearPerShot('m1911', 'sub', '45_fmj', 'baffles_wipes', 100, 'dry', 100);
  assert(w22 < w45);

  // Welrod .32 WC > 2.2x .32 FMJ
  resetWeapon('welrod');
  ctrl.setSuppressorMode('baffles_wipes');
  ctrl.setWipeWetMode('dry');
  ctrl.state.wipeIntegrity = 100;
  assert(ctrl.getViewModel().wipeWearText.length > 0);
  ctrl.triggerSingle();
  advanceReal(0.05, 0.005);
  const fmjDrop = 100 - ctrl.state.wipeIntegrity;

  shotLog.length = 0;
  ctrl.state.wipeIntegrity = 100;
  ctrl.selectAmmoType('32_wc');
  assert.strictEqual(shotLog.length, 0);
  advanceReal(2.1, 0.005);
  ctrl.triggerSingle();
  advanceReal(0.05, 0.005);
  const wcDrop = 100 - ctrl.state.wipeIntegrity;
  assert(wcDrop > fmjDrop * 2.2);

  // JHP + wipes lockout
  assert.strictEqual(
    catalog.weapons.welrod.ammoTypes.some((at) => harness.isWipeIncompatibleAmmo('welrod', at.id)),
    false
  );
  for (const wid of allIds) {
    const w = catalog.weapons[wid];
    if (w.ammoTypes && w.ammoTypes.length > 0) {
      assert.strictEqual(harness.isWipeIncompatibleAmmo(wid, w.ammoTypes[0].id), false);
    }
  }

  const wipeCapableJhpWeapons = [
    'sharps', 'luger', 'g19', 'm1911', 'mp5', 'vector', 'm4a1', 'ak47',
    'ppk', 'ruger_mk4', 'thompson_m1a1', 'mp40', 'uzi', 'p90'
  ];
  for (const wid of wipeCapableJhpWeapons) {
    const w = catalog.weapons[wid];
    const safeAmmo = w.ammoTypes[0];
    const jhpAmmo = w.ammoTypes.find((at) => harness.isWipeIncompatibleAmmo(wid, at.id));
    assert(jhpAmmo, `Expected a JHP load on ${wid}`);

    resetWeapon(wid);
    ctrl.selectAmmoType(jhpAmmo.id);
    let vm = ctrl.getViewModel();
    assert.strictEqual(ctrl.state.ammoTypeId, jhpAmmo.id);
    assert.strictEqual(vm.bafflesWipesDisabled, true);
    assert(vm.suppCompatNote.toLowerCase().includes('baffle lock'));
    ctrl.setSuppressorMode('baffles_wipes');
    assert.strictEqual(ctrl.state.suppressorMode, 'baffles');
    assert.strictEqual(harness.resolveSuppressorMode(wid, 'baffles_wipes', jhpAmmo.id), 'baffles');
    assert.strictEqual(harness.computeSuppressionMetrics(wid, 'baffles_wipes', 100, 'dry', 100, jhpAmmo.id).mode, 'baffles');

    resetWeapon(wid);
    ctrl.setSuppressorMode('baffles_wipes');
    vm = ctrl.getViewModel();
    assert.strictEqual(ctrl.state.suppressorMode, 'baffles_wipes');
    const jhpBtn = vm.ammoButtons.find((b) => b.id === jhpAmmo.id);
    assert(jhpBtn && jhpBtn.disabled === true);
    assert(vm.ammoLoadNote.toLowerCase().includes('baffle lock'));
    ctrl.selectAmmoType(jhpAmmo.id);
    assert.strictEqual(ctrl.state.ammoTypeId, safeAmmo.id);

    ctrl.state.ammoTypeId = jhpAmmo.id;
    ctrl.state.suppressorMode = 'baffles_wipes';
    vm = ctrl.getViewModel();
    assert.strictEqual(ctrl.state.suppressorMode, 'baffles');
    assert.strictEqual(vm.suppressorMode, 'baffles');
  }

  resetWeapon('sw_m29');
  const m29Vm = ctrl.getViewModel();
  const m29JhpBtn = m29Vm.ammoButtons.find((b) => b.id === '44mag_jhp');
  assert(m29JhpBtn && m29JhpBtn.disabled === false);
  assert.strictEqual(m29Vm.ammoLoadNote, '');

  for (const wid of allIds) {
    ctrl.selectWeapon(wid);
    assert.strictEqual(ctrl.getViewModel().hasAmmoTypes, catalog.weapons[wid].ammoTypes.length > 0);
  }

  for (const [wid, subId, backId] of [['sw_m29', '44spl_lrn', '44mag_jsp'], ['ak47', '762_us', '762_m43'], ['p90', '57_sb193', '57_ss190']]) {
    resetWeapon(wid);
    ctrl.state.preferredAmmoMode = 'super';
    ctrl.selectWeapon(wid);
    assert.strictEqual(ctrl.getViewModel().superAmmoDisabled, false);
    ctrl.selectAmmoType(subId);
    assert.strictEqual(ctrl.state.ammoMode, 'sub');
    assert.strictEqual(ctrl.getViewModel().superAmmoDisabled, true);
    ctrl.selectAmmoType(backId);
    assert.strictEqual(ctrl.getViewModel().superAmmoDisabled, false);
    assert.strictEqual(ctrl.state.ammoMode, 'super');
  }

  // Visual rechambering across 7 actions
  for (const [wid, nextAmmoId, expectEject] of [
    ['m4a1', '556_m855a1', true],
    ['benelli_m4', 'flechette', true],
    ['sw_m29', '44mag_jhp', false],
    ['nagant_m1895', '762r_wc', false],
    ['flintlock', '69_buckball', false],
    ['thompson_m1a1', '45_jhp', true],
    ['g19', '9mm_ap', true]
  ]) {
    resetWeapon(wid);
    ctrl.visualizer.casings.length = 0;
    ctrl.selectAmmoType(nextAmmoId);
    assert.strictEqual(shotLog.length, 0);
    assert.strictEqual(ctrl.state.ammoTypeId, nextAmmoId);
    const lastEv = ctrl.state.cycleEvents[ctrl.state.cycleEvents.length - 1];
    assert(lastEv && lastEv.isRechamber === true);
    if (expectEject) {
      assert(ctrl.visualizer.casings.some((c) => c.isLiveEject === true));
    } else {
      assert.strictEqual(ctrl.visualizer.casings.some((c) => c.isLiveEject === true), false);
    }
    for (const frac of [0.25, 0.75]) {
      simRealSec += lastEv.durSim * frac;
      ctrl.state.simClockSec = lastEv.startSimSec + lastEv.durSim * frac;
      const kin = ctrl.xrayRenderer.getCycleKinematics(ctrl.getSimStateSnapshot());
      assert.strictEqual(kin.isRechamber, true);
      assert.strictEqual(kin.burn, 0);
      xrayCanvas._ctx._resetDepth();
      ctrl.xrayRenderer.draw();
      assert.strictEqual(xrayCanvas._ctx._getDepth(), 0);
      simCanvas._ctx._resetDepth();
      ctrl.visualizer.draw(0.016);
      assert.strictEqual(simCanvas._ctx._getDepth(), 0);
    }
  }

  // Flechette, buck & ball, tracer projectile flags
  for (const [wid, ammoId, pred] of [
    ['benelli_m4', 'flechette', (b) => b.isFlechette],
    ['flintlock', '69_buckball', (b) => b.isBall],
    ['g3', '308_m62', (b) => b.isTracer]
  ]) {
    resetWeapon(wid);
    ctrl.state.ammoTypeId = ammoId;
    ctrl.triggerSingle();
    advanceReal(0.05, 0.005);
    assert(ctrl.visualizer.bullets.some(pred), `Expected projectile flag on ${wid}/${ammoId}`);
    simCanvas._ctx._resetDepth();
    ctrl.visualizer.draw(0.016);
    assert.strictEqual(simCanvas._ctx._getDepth(), 0);
  }

  // Degraded 0% dry wipes louder than dedicated Baffles
  for (const wid of ['g19', 'm4a1', 'm1911', 'welrod']) {
    const w = catalog.weapons[wid];
    const ammoId = w.ammoTypes[0].id;
    const freshDry = harness.computeSuppressionMetrics(wid, 'baffles_wipes', 100, 'dry', 0, ammoId);
    const baffles = harness.computeSuppressionMetrics(wid, 'baffles', 100, 'dry', 0, ammoId);
    const deadDry = harness.computeSuppressionMetrics(wid, 'baffles_wipes', 0, 'dry', 0, ammoId);
    const deadWet = harness.computeSuppressionMetrics(wid, 'baffles_wipes', 0, 'wet', 100, ammoId);
    const deadWetEmpty = harness.computeSuppressionMetrics(wid, 'baffles_wipes', 0, 'wet', 0, ammoId);

    assert(freshDry.dbReduction > baffles.dbReduction);
    assert(freshDry.blastAtten < baffles.blastAtten);
    assert(freshDry.gasEscape < baffles.gasEscape);

    assert(deadDry.dbReduction < baffles.dbReduction);
    assert(deadDry.blastAtten > baffles.blastAtten);
    assert(deadDry.gasEscape > baffles.gasEscape);

    assert(deadWet.dbReduction > baffles.dbReduction);
    assert(deadWet.blastAtten < baffles.blastAtten);
    assert.strictEqual(deadWetEmpty.dbReduction, deadDry.dbReduction);
    assert.strictEqual(deadWetEmpty.blastAtten, deadDry.blastAtten);
    assert.strictEqual(deadWetEmpty.gasEscape, deadDry.gasEscape);

    const apFresh = harness.computeShotAudioParams(wid, 'baffles_wipes', 100, 'sub', 60, 1, 0, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });
    const apBafflesWarm = harness.computeShotAudioParams(wid, 'baffles', 100, 'sub', 60, 1, 0, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });
    const apDeadWarm = harness.computeShotAudioParams(wid, 'baffles_wipes', 0, 'sub', 60, 1, 0, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });
    const apBafflesCold = harness.computeShotAudioParams(wid, 'baffles', 100, 'sub', 60, 1, 1, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });
    const apDeadCold = harness.computeShotAudioParams(wid, 'baffles_wipes', 0, 'sub', 60, 1, 1, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });

    assert(apFresh.thumpPeak < apBafflesWarm.thumpPeak);
    assert(apFresh.muzzleSnapPeak < apBafflesWarm.muzzleSnapPeak);

    assert(apDeadWarm.thumpPeak > apBafflesWarm.thumpPeak);
    assert(apDeadWarm.tailPeak > apBafflesWarm.tailPeak);
    assert(apDeadWarm.bleedPeak > apBafflesWarm.bleedPeak);
    assert(apDeadWarm.muzzleSnapPeak > apBafflesWarm.muzzleSnapPeak);
    assert(apDeadWarm.muzzleSnapStartHz > apBafflesWarm.muzzleSnapStartHz);
    assert(apDeadCold.frpBoost > apBafflesCold.frpBoost);
  }

  resetWeapon('g19');
  ctrl.setSuppressorMode('baffles_wipes');
  ctrl.setWipeWetMode('dry');
  ctrl.setAmmoMode('sub');
  ctrl.state.wipeIntegrity = 0;
  assert(ctrl.getViewModel().physicsStatus.includes('louder than Baffles-only'));

  // ============================================================
  // 9. Rust WASM 2D Fluid, Acoustic Wave, Schlieren & Flat-Buffer Views
  // ============================================================
  const fluidField = ctrl.visualizer.fluidField;
  const wasmBuf = harness.getWasmMemory().buffer;

  // Fire across supersonic rifle, wet suppressed pistol, black-powder musket, cylinder gap, and 6000 RPM M134
  let schlierenContrast = 0;
  for (const scenario of [
    { id: 'm4a1', supp: 'none', ammo: 'super', wet: 'dry', shots: 1, burst: false },
    { id: 'welrod', supp: 'baffles_wipes', ammo: 'sub', wet: 'wet', shots: 1, burst: false },
    { id: 'flintlock', supp: 'none', ammo: 'super', wet: 'dry', shots: 1, burst: false },
    { id: 'sw_m29', supp: 'none', ammo: 'super', wet: 'dry', shots: 1, burst: false },
    { id: 'm134', supp: 'none', ammo: 'super', wet: 'dry', shots: 5, burst: true }
  ]) {
    resetWeapon(scenario.id);
    ctrl.visualizer.resetStats();
    assert.strictEqual(fluidField.isActive(), false);
    ctrl.setSuppressorMode(scenario.supp);
    ctrl.setWipeWetMode(scenario.wet);
    ctrl.setAmmoMode(scenario.ammo);
    if (scenario.burst) {
      ctrl.beginHoldFire();
      advanceReal(0.11, 0.005);
      ctrl.endHoldFire();
    } else {
      ctrl.triggerSingle();
      advanceReal(0.06, 0.005);
    }

    assert.strictEqual(fluidField.isActive(), true, `Expected fluidField active on ${scenario.id}`);
    assert(fluidField.activeEnergy() > 0 && Number.isFinite(fluidField.activeEnergy()));

    const gasView = fluidField.getGasParticlesView();
    const blastView = fluidField.getBlastWavesView();
    const jetView = fluidField.getMuzzleJetsView();
    assert(gasView.count > 0, `Expected flat gas particles on ${scenario.id}`);
    assert(blastView.count > 0, `Expected flat blast waves on ${scenario.id}`);
    assert.strictEqual(gasView.data.buffer, wasmBuf, 'gasView must share WebAssembly.Memory ArrayBuffer (zero copy)');
    assert.strictEqual(blastView.data.buffer, wasmBuf, 'blastView must share WebAssembly.Memory ArrayBuffer (zero copy)');
    assert.strictEqual(jetView.data.buffer, wasmBuf, 'jetView must share WebAssembly.Memory ArrayBuffer (zero copy)');

    for (const slice of [gasView, blastView, jetView]) {
      for (let i = 0; i < slice.count * slice.stride; i++) {
        assert(Number.isFinite(slice.data[i]), `Non-finite float in WASM fluid slice on ${scenario.id}`);
      }
    }

    const rgbaSchlieren = fluidField.renderField(true, false);
    assert(rgbaSchlieren && rgbaSchlieren.buffer === wasmBuf, 'rgbaView must share WebAssembly.Memory ArrayBuffer');
    let nonZeroSchlieren = 0;
    let minLuma = 255;
    let maxLuma = 0;
    for (let pIdx = 0; pIdx < rgbaSchlieren.length; pIdx += 4) {
      if (rgbaSchlieren[pIdx + 3] > 20) {
        nonZeroSchlieren++;
        const luma = (rgbaSchlieren[pIdx] + rgbaSchlieren[pIdx + 1] + rgbaSchlieren[pIdx + 2]) / 3;
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
      }
    }
    assert(nonZeroSchlieren > 40, `Expected visible Schlieren pixels on ${scenario.id}`);
    schlierenContrast = Math.max(schlierenContrast, Math.round(maxLuma - minLuma));
    assert(maxLuma - minLuma >= 60, `Expected strong Schlieren optical contrast on ${scenario.id}, got ${maxLuma - minLuma}`);

    const rgbaNormal = fluidField.renderField(false, false);
    assert(rgbaNormal && rgbaNormal.some((_, idx) => idx % 4 === 3 && rgbaNormal[idx] > 10), `Expected volumetric normal fluid pixels on ${scenario.id}`);
  }

  // Open Field default allows particles/waves to exit past canvas edges; Enclosed Box confines them
  assert.strictEqual(ctrl.state.fluidBoundaryMode, 'open');
  assert.strictEqual(fluidField.isEnclosedBox(), false);

  resetWeapon('flintlock');
  ctrl.visualizer.resetStats();
  ctrl.setFluidBoundaryMode('open');
  fluidField.emitMuzzleExit(260, 22, -0.95, 0.9, 1.2, 1.0, 0.0, true, false, false, 3430, 0, 1.0);
  for (let s = 0; s < 25; s++) {
    fluidField.step(0.016, 0.016, 1.0, 3430);
  }
  const openGas = fluidField.getGasParticlesView();
  let openEscapedTop = false;
  for (let i = 0; i < openGas.count; i++) {
    if (openGas.data[i * openGas.stride + 1] < 0) openEscapedTop = true;
  }
  assert.strictEqual(openEscapedTop, true, 'Open Field must let upward gas exit above y = 0');

  ctrl.visualizer.resetStats();
  ctrl.setFluidBoundaryMode('box');
  assert.strictEqual(fluidField.isEnclosedBox(), true);
  assert.strictEqual(ctrl.getViewModel().fluidBoundaryMode, 'box');
  fluidField.emitMuzzleExit(260, 22, -0.95, 0.9, 1.2, 1.0, 0.0, true, false, false, 3430, 0, 1.0);
  for (let s = 0; s < 25; s++) {
    fluidField.step(0.016, 0.016, 1.0, 3430);
  }
  const boxGas = fluidField.getGasParticlesView();
  assert(boxGas.count > 0);
  for (let i = 0; i < boxGas.count; i++) {
    const px = boxGas.data[i * boxGas.stride];
    const py = boxGas.data[i * boxGas.stride + 1];
    assert(px >= 0 && px <= ctrl.visualizer.width && py >= 0 && py <= ctrl.visualizer.height, `Enclosed Box must contain particles, got (${px}, ${py})`);
  }
  const boxSchlieren = fluidField.renderField(true, false);
  assert(boxSchlieren && boxSchlieren.some((_, idx) => idx % 4 === 3 && boxSchlieren[idx] > 20));
  ctrl.toggleFluidBoundaryMode();
  assert.strictEqual(ctrl.state.fluidBoundaryMode, 'open');
  assert.strictEqual(fluidField.isEnclosedBox(), false);

  ctrl.visualizer.resetStats();
  assert.strictEqual(fluidField.isActive(), false);
  assert.strictEqual(fluidField.getGasParticlesView().count, 0);
  assert.strictEqual(fluidField.getBlastWavesView().count, 0);
  assert.strictEqual(fluidField.getMuzzleJetsView().count, 0);

  ctrl.detachRenderers();

  console.log(JSON.stringify({
    status: 'PASS',
    jsBundles: jsBundles.length,
    cssBundles: cssBundles.length,
    wasmBundles: wasmBundles.length,
    wasmBytes,
    fluidGrid: `${fluidField.gridWidth}x${fluidField.gridHeight}`,
    schlierenContrast,
    weaponsCount: allIds.length,
    renderPasses,
    mobilePasses,
    clippedSamples,
    limiterMaxLinear: +maxCurve.toFixed(5)
  }, null, 2));
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
