import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { initBallisticsLab } from '../src/simulator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

// ============================================================
// 1. Production Build, Headers, Security & Wrangler Checks
// ============================================================
const requiredDistFiles = ['index.html', '_headers', '404.html', '404.css', 'favicon.svg'];
for (const rel of requiredDistFiles) {
  assert(fs.existsSync(path.join(distDir, rel)), `Missing dist/${rel}`);
}

const assetsDir = path.join(distDir, 'assets');
assert(fs.existsSync(assetsDir), 'Missing dist/assets directory');
const assetFiles = fs.readdirSync(assetsDir);
const jsBundles = assetFiles.filter((f) => f.endsWith('.js'));
const cssBundles = assetFiles.filter((f) => f.endsWith('.css'));
assert(jsBundles.length >= 1, 'Expected at least 1 hashed JS bundle in dist/assets');
assert(cssBundles.length >= 1, 'Expected at least 1 hashed CSS bundle in dist/assets');

const distHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const srcHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const notFoundHtml = fs.readFileSync(path.join(distDir, '404.html'), 'utf8');
const simSrc = fs.readFileSync(path.join(rootDir, 'src', 'simulator.js'), 'utf8');
const mainSrc = fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8');
const stylesSrc = fs.readFileSync(path.join(rootDir, 'src', 'styles.css'), 'utf8');
const headersTxt = fs.readFileSync(path.join(distDir, '_headers'), 'utf8');

// Zero external runtime CDN URLs
const bannedCdns = ['gstatic.com', 'cdn.jsdelivr', 'unpkg.com'];
for (const cdn of bannedCdns) {
  assert(!distHtml.includes(cdn), `Unexpected CDN reference (${cdn}) in dist/index.html`);
  for (const jf of jsBundles) {
    const content = fs.readFileSync(path.join(assetsDir, jf), 'utf8');
    assert(!content.includes(cdn), `Unexpected CDN reference (${cdn}) in dist/assets/${jf}`);
  }
}

// Zero inline <script>, zero inline style="", zero sub-12px classes, zero unsafe DOM sinks
for (const [label, htmlTxt] of [['index.html', srcHtml], ['dist/index.html', distHtml], ['404.html', notFoundHtml]]) {
  const scriptTags = [...htmlTxt.matchAll(/<script\b([^>]*)>/gi)];
  for (const tag of scriptTags) {
    assert(/\bsrc=/i.test(tag[1]), `Inline <script> prohibited by strict CSP in ${label}`);
  }
  assert(!/\sstyle\s*=/i.test(htmlTxt), `Inline style attribute prohibited by strict CSP in ${label}`);
}

const unsafeSinks = ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function'];
for (const sink of unsafeSinks) {
  for (const [name, txt] of [['src/simulator.js', simSrc], ['src/main.js', mainSrc], ['index.html', srcHtml], ['dist/index.html', distHtml]]) {
    assert(!txt.includes(sink), `Unsafe sink "${sink}" found in ${name}`);
  }
}
assert(!/text-\[(?:[0-9]|1[01])px\]/.test(srcHtml), 'Found sub-12px Tailwind text-[...] class');

// Strict security headers verification
assert(headersTxt.includes("default-src 'self'"), 'CSP missing default-src self');
assert(headersTxt.includes("script-src 'self'"), 'CSP missing script-src self');
assert(headersTxt.includes("style-src 'self'"), 'CSP missing style-src self');
assert(headersTxt.includes("frame-ancestors 'none'"), 'CSP missing frame-ancestors none');
assert(!headersTxt.includes('unsafe-inline') && !headersTxt.includes('unsafe-eval'), 'CSP must not allow unsafe-inline or unsafe-eval');
assert(headersTxt.includes('X-Content-Type-Options: nosniff'), 'Missing X-Content-Type-Options: nosniff');
assert(headersTxt.includes('X-Frame-Options: DENY'), 'Missing X-Frame-Options: DENY');
assert(headersTxt.includes('Referrer-Policy: no-referrer'), 'Missing Referrer-Policy');
assert(headersTxt.includes('Permissions-Policy:'), 'Missing Permissions-Policy');

// Compiled CSS includes dynamic utility classes, custom theme variables & mobile rules
const compiledCss = cssBundles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');
for (const needle of ['animate-pulse', 'opacity-40', 'cursor-not-allowed', '--primary', '--card', 'meter-bar', 'xray-stacked', '390px', 'touch-pan-y', 'grid-cols-2', 'grid-cols-3', 'col-span-3', 'border-t', 'truncate']) {
  assert(compiledCss.includes(needle), `Compiled CSS missing "${needle}"`);
}
assert(stylesSrc.includes('.xray-stacked') && stylesSrc.includes('390px'), 'src/styles.css missing mobile stacked rule');
assert(/id="sim-canvas"[^>]*touch-pan-y/.test(srcHtml), '#sim-canvas must use touch-pan-y');
assert(/id="btn-fire"[^>]*touch-none/.test(srcHtml), '#btn-fire must retain touch-none');

// Validate wrangler.jsonc
const wranglerRaw = fs.readFileSync(path.join(rootDir, 'wrangler.jsonc'), 'utf8');
const wranglerCfg = JSON.parse(wranglerRaw);
assert(wranglerCfg.compatibility_date, 'wrangler.jsonc missing compatibility_date');
assert.strictEqual(wranglerCfg.assets?.directory, './dist');
assert(Array.isArray(wranglerCfg.routes) && wranglerCfg.routes.some((r) => r.pattern === 'ballistics.mooshieblob.com' && r.custom_domain === true));
assert.strictEqual(wranglerCfg.observability?.enabled, true, 'Observability logs must be enabled');
assert.strictEqual(wranglerCfg.observability?.traces?.enabled, true, 'Observability traces must be enabled');

// ============================================================
// 2. Functional Simulator Verification (ES Module)
// ============================================================
const currentCtxHolder = { ctx: null };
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
    shadowColor: 'transparent', shadowBlur: 0,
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
    _getDepth: () => saveDepth, _resetDepth: () => { saveDepth = 0; },
    _fills: fills, _texts: texts, _lines: lines,
    _clearLog: () => { fills.length = 0; texts.length = 0; lines.length = 0; }
  };
  currentCtxHolder.ctx = ctx;
  return ctx;
}

class ClassListMock {
  constructor() { this.set = new Set(); }
  add(...n) { n.forEach((x) => this.set.add(x)); }
  remove(...n) { n.forEach((x) => this.set.delete(x)); }
  toggle(n, f) { if (f === undefined) { if (this.set.has(n)) { this.set.delete(n); return false; } this.set.add(n); return true; } if (f) this.set.add(n); else this.set.delete(n); return f; }
  contains(n) { return this.set.has(n); }
}

class ElementMock {
  constructor(id, tagName = 'div', attrs = {}) {
    this.id = id; this.tagName = tagName.toUpperCase(); this.attrs = { ...attrs };
    this.classList = new ClassListMock(); this.children = []; this.listeners = {};
    this.value = attrs.value !== undefined ? attrs.value : '';
    this.textContent = ''; this.title = ''; this.disabled = false;
    this.width = 760; this.height = 360; this._ctx = makeTrackedContext();
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  appendChild(el) { this.children.push(el); el.parentNode = this; return el; }
  get firstChild() { return this.children[0] || null; }
  removeChild(el) {
    const idx = this.children.indexOf(el);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      el.parentNode = null;
    }
    return el;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatchEvent(ev) { ev.target = ev.target || this; ev.preventDefault = ev.preventDefault || (() => {}); for (const fn of (this.listeners[ev.type] || [])) fn(ev); }
  click() { this.dispatchEvent({ type: 'click', button: 0 }); }
  focus() {}
  closest(sel) { const m = sel.match(/^button\[(.+)\]$/); return (m && this.tagName === 'BUTTON' && this.getAttribute(m[1]) !== null) ? this : null; }
  querySelectorAll(sel) { return sel === 'button' ? this.children.filter((c) => c.tagName === 'BUTTON') : []; }
  getBoundingClientRect() { return { width: this.width, height: this.height, top: 0, left: 0 }; }
  getContext() { return this._ctx; }
}

const elementsById = {
  'weapon-select': new ElementMock('weapon-select', 'select'),
  'btn-fire': new ElementMock('btn-fire', 'button'),
  'fire-dot': new ElementMock('fire-dot', 'span'),
  'btn-single': new ElementMock('btn-single', 'button'),
  'btn-burst': new ElementMock('btn-burst', 'button'),
  'btn-auto': new ElementMock('btn-auto', 'button'),
  'rpm-slider': new ElementMock('rpm-slider', 'input', { value: '562' }),
  'rpm-input': new ElementMock('rpm-input', 'input', { value: '800' }),
  'timescale-group': new ElementMock('timescale-group', 'div'),
  'sim-canvas': new ElementMock('sim-canvas', 'canvas'),
  'supp-db-badge': new ElementMock('supp-db-badge', 'span'),
  'supp-mode-group': new ElementMock('supp-mode-group', 'div'),
  'supp-compat-note': new ElementMock('supp-compat-note', 'p'),
  'btn-cutaway': new ElementMock('btn-cutaway', 'button'),
  'btn-schlieren': new ElementMock('btn-schlieren', 'button'),
  'xray-panel': new ElementMock('xray-panel', 'div'),
  'xray-canvas': new ElementMock('xray-canvas', 'canvas'),
  'xray-action-badge': new ElementMock('xray-action-badge', 'span'),
  'xray-cycle-readout': new ElementMock('xray-cycle-readout', 'span'),
  'btn-xray-toggle': new ElementMock('btn-xray-toggle', 'button'),
  'wipe-panel': new ElementMock('wipe-panel', 'div'),
  'wipe-medium-group': new ElementMock('wipe-medium-group', 'div'),
  'wipe-pct': new ElementMock('wipe-pct', 'span'),
  'wipe-bar': new ElementMock('wipe-bar', 'progress', { value: 100 }),
  'wipe-wear-rate': new ElementMock('wipe-wear-rate', 'p'),
  'btn-replace-wipes': new ElementMock('btn-replace-wipes', 'button'),
  'wet-meter-wrap': new ElementMock('wet-meter-wrap', 'div'),
  'wet-pct': new ElementMock('wet-pct', 'span'),
  'wet-bar': new ElementMock('wet-bar', 'progress', { value: 100 }),
  'btn-rewet': new ElementMock('btn-rewet', 'button'),
  'caliber-badge': new ElementMock('caliber-badge', 'span'),
  'ammo-mode-group': new ElementMock('ammo-mode-group', 'div'),
  'ammo-compat-note': new ElementMock('ammo-compat-note', 'p'),
  'range-scale-group': new ElementMock('range-scale-group', 'div'),
  'ammo-type-wrap': new ElementMock('ammo-type-wrap', 'div'),
  'ammo-type-label': new ElementMock('ammo-type-label', 'span'),
  'ammo-profile-badge': new ElementMock('ammo-profile-badge', 'span'),
  'ammo-type-group': new ElementMock('ammo-type-group', 'div'),
  'ammo-load-note': new ElementMock('ammo-load-note', 'p'),
  'telem-vel': new ElementMock('telem-vel', 'span'),
  'telem-mach': new ElementMock('telem-mach', 'span'),
  'telem-energy': new ElementMock('telem-energy', 'span'),
  'telem-cone': new ElementMock('telem-cone', 'span'),
  'telem-drop-label': new ElementMock('telem-drop-label', 'span'),
  'telem-drop': new ElementMock('telem-drop', 'span'),
  'btn-reset': new ElementMock('btn-reset', 'button'),
  'btn-mute': new ElementMock('btn-mute', 'button'),
  'vol-slider': new ElementMock('vol-slider', 'input', { value: '78' }),
  'vol-readout': new ElementMock('vol-readout', 'span'),
  'physics-status': new ElementMock('physics-status', 'p')
};

for (const s of [1, 0.5, 0.25, 0.1, 0.05, 0.01, 0.002]) elementsById['timescale-group'].appendChild(new ElementMock('', 'button', { 'data-scale': s }));
for (const m of ['none', 'baffles', 'baffles_wipes']) elementsById['supp-mode-group'].appendChild(new ElementMock('', 'button', { 'data-supp': m }));
for (const w of ['dry', 'wet']) elementsById['wipe-medium-group'].appendChild(new ElementMock('', 'button', { 'data-wet': w }));
for (const a of ['super', 'sub']) elementsById['ammo-mode-group'].appendChild(new ElementMock('', 'button', { 'data-ammo': a }));
for (const r of [5, 50, 300]) elementsById['range-scale-group'].appendChild(new ElementMock('', 'button', { 'data-range': r }));

let simRealSec = 10.0;
let nextTimerId = 1;
const activeIntervals = new Map();
const winListeners = {};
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
  devicePixelRatio: 1, AudioContext: MockAudioContext,
  addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
  dispatchEvent: (ev) => { for (const fn of (winListeners[ev.type] || [])) fn(ev); },
  setInterval: (fn, ms) => { const id = nextTimerId++; activeIntervals.set(id, { fn, intervalSec: ms / 1000, nextFire: simRealSec + ms / 1000 }); return id; },
  clearInterval: (id) => { activeIntervals.delete(id); },
  requestAnimationFrame: () => 1
};
globalThis.document = {
  documentElement: {
    classList: { contains: (c) => (c === 'light' ? isLightTheme : false) },
    style: { getPropertyValue: () => '' }
  },
  activeElement: null, hidden: false,
  getElementById: (id) => elementsById[id] || null,
  createElement: (tag) => new ElementMock('', tag),
  addEventListener: () => {}
};
globalThis.performance = { now: () => simRealSec * 1000 };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
globalThis.ResizeObserver = function () { this.observe = () => {}; };
globalThis.MutationObserver = function () { this.observe = () => {}; };

let LAB = null;
initBallisticsLab((api) => { LAB = api; });
assert(LAB, 'Expected initBallisticsLab test handle');

const shotLog = [];
const origTrigger = LAB.audio.triggerShot.bind(LAB.audio);
LAB.audio.triggerShot = function (timeSec, params, ...rest) {
  shotLog.push({
    time: timeSec,
    simOffset: LAB.state.simClockSec + (timeSec - simRealSec) * LAB.state.timeScale,
    effectiveRpm: params.effectiveRpm,
    acousticRpm: params.acousticRpm
  });
  return origTrigger(timeSec, params, ...rest);
};

const clackLog = [];
const origClack = LAB.audio._triggerMetallicClack.bind(LAB.audio);
LAB.audio._triggerMetallicClack = function (ctx, tStart, peak, freqA, freqB, durSec, ...rest) {
  clackLog.push({ tStart, peak, freqA, freqB, durSec });
  return origClack(ctx, tStart, peak, freqA, freqB, durSec, ...rest);
};

function advanceReal(durSec, stepSec = 0.005) {
  const steps = Math.max(1, Math.round(durSec / stepSec));
  for (let i = 0; i < steps; i++) {
    simRealSec += stepSec;
    LAB.syncSimClock();
    for (const [, rec] of [...activeIntervals.entries()]) {
      if (simRealSec + 1e-9 >= rec.nextFire) {
        rec.nextFire += rec.intervalSec;
        rec.fn();
      }
    }
    LAB.visualizer.step(simRealSec * 1000);
    LAB.xrayRenderer.draw(elementsById['xray-cycle-readout']);
  }
}

function resetWeapon(wId) {
  LAB.stopAllFiring();
  shotLog.length = 0;
  clackLog.length = 0;
  simRealSec += 2.0;
  LAB.state.lastClockRealSec = null;
  LAB.syncSimClock();
  LAB.selectWeapon(wId);
  LAB.state.timeScale = 1;
  LAB.state.suppressorMode = 'none';
  LAB.state.ammoMode = 'super';
  LAB.setRpm(LAB.WEAPONS[wId].defaultRpm);
  LAB.syncAllUi();
}

// AN-94 600 RPM auto vs 1800 RPM 2-Rd + spam guard + 4 action clacks
resetWeapon('an94');
elementsById['btn-fire'].dispatchEvent({ type: 'pointerdown', button: 0 });
advanceReal(0.35, 0.005);
elementsById['btn-fire'].dispatchEvent({ type: 'pointerup' });
assert.strictEqual(shotLog.length, 4);
assert(Math.abs((shotLog[1].time - shotLog[0].time) * 1000 - 100.0) < 0.5);

resetWeapon('an94');
for (let k = 0; k < 20; k++) {
  elementsById['btn-burst'].click();
  advanceReal(0.015, 0.005);
}
assert(shotLog.length >= 4 && shotLog.length % 2 === 0);
assert(Math.abs((shotLog[1].time - shotLog[0].time) * 1000 - 33.333) < 0.5);
assert((shotLog[2].time - shotLog[1].time) * 1000 >= 99.5);
assert.strictEqual(clackLog.length, shotLog.length * 2);

// G11 460 RPM auto vs 2100 RPM 3-Rd + 6 clacks + zero brass
resetWeapon('g11');
elementsById['btn-burst'].click();
advanceReal(0.16, 0.005);
assert.strictEqual(shotLog.length, 3);
assert.strictEqual(clackLog.length, 6);
assert(Math.abs((shotLog[1].time - shotLog[0].time) * 1000 - 28.571) < 0.5);
assert(Math.abs((shotLog[2].time - shotLog[1].time) * 1000 - 28.571) < 0.5);
assert(Math.abs((LAB.state.nextReadySimSec - shotLog[2].simOffset) * 1000 - 130.435) < 0.5);
assert.strictEqual(LAB.WEAPONS.g11.isCaseless, true);
assert.strictEqual(LAB.WEAPONS.g11.ejectStyle, 'none');

// Nagant M1895 recessed bullet geometry
const nCtx = makeTrackedContext();
isLightTheme = false;
const palDark = LAB.getThemePalette();
nCtx._clearLog();
LAB.xrayRenderer._drawCartridge(nCtx, 100, 120, 40, 4.4, 'nagant', palDark, 'live');
const maxBrass = Math.max(...nCtx._fills.filter((f) => f.style === palDark.brass).flatMap((f) => f.pts.map((p) => p[0])));
const maxCopper = Math.max(...nCtx._fills.filter((f) => f.style === palDark.copper).flatMap((f) => f.pts.map((p) => p[0])));
assert((maxBrass - maxCopper) / 40 >= 0.15, 'Nagant bullet must sit recessed inside brass mouth');

// DSP anti-clipping limiter check
const curve = LAB.buildSoftLimiterCurve();
let clippedSamples = 0;
let maxCurve = 0;
for (let i = 0; i < curve.length; i++) {
  if (Math.abs(curve[i]) > 1.0) clippedSamples++;
  maxCurve = Math.max(maxCurve, Math.abs(curve[i]));
}
assert.strictEqual(clippedSamples, 0);
assert(maxCurve <= 0.892);

// All 40 weapons across Dark & Light themes
const allIds = Object.keys(LAB.WEAPONS);
assert.strictEqual(allIds.length, 40);
let renderPasses = 0;
for (const lightFlag of [false, true]) {
  isLightTheme = lightFlag;
  LAB.visualizer.refreshTheme();
  LAB.xrayRenderer.refreshTheme();
  for (const id of allIds) {
    const w = LAB.WEAPONS[id];
    for (const pFrac of [0, 0.25, 0.75]) {
      const fakeSt = {
        weapon: w, rpm: w.defaultRpm, timeScale: 1,
        suppressorMode: w.canSuppress ? 'baffles' : 'none',
        cutawayEnabled: true, schlierenEnabled: false,
        wipeIntegrity: 90, wipeWetMode: 'dry', wetFluid: 100,
        ammoMode: w.integralSuppressor ? 'sub' : 'super', shotgunPayload: 'buckshot', rangeMeters: 50,
        simClockSec: 1.0 + pFrac * (60 / w.defaultRpm), lastShotSimSec: 1.0,
        nextReadySimSec: 1.0 + (60 / w.defaultRpm), cycleDurSim: 60 / w.defaultRpm,
        cycleEvents: [], isFiring: pFrac > 0
      };
      elementsById['xray-canvas']._ctx._resetDepth();
      LAB.xrayRenderer.getState = () => fakeSt;
      LAB.xrayRenderer.draw(elementsById['xray-cycle-readout']);
      assert.strictEqual(elementsById['xray-canvas']._ctx._getDepth(), 0);

      elementsById['sim-canvas']._ctx._resetDepth();
      LAB.visualizer.getState = () => fakeSt;
      LAB.visualizer._advancePhysics(0.005, 0.005, fakeSt);
      LAB.visualizer.draw(0.005);
      assert.strictEqual(elementsById['sim-canvas']._ctx._getDepth(), 0);
      renderPasses++;
    }
  }
}

// ============================================================
// 3. Mobile Viewport & Touch Responsiveness Checks (360px portrait)
// ============================================================
// Touch swipe on #sim-canvas must scroll page (NOT fire); touch on #btn-fire MUST fire
resetWeapon('m4a1');
elementsById['sim-canvas'].dispatchEvent({ type: 'pointerdown', pointerType: 'touch', button: 0 });
assert.strictEqual(LAB.state.isHoldFiring, false, 'Touch pointerdown on canvas must not trigger Hold to Fire');
elementsById['btn-fire'].dispatchEvent({ type: 'pointerdown', pointerType: 'touch', button: 0 });
assert.strictEqual(LAB.state.isHoldFiring, true, 'Touch pointerdown on #btn-fire must trigger Hold to Fire');
elementsById['btn-fire'].dispatchEvent({ type: 'pointerup', pointerType: 'touch' });
assert.strictEqual(LAB.state.isHoldFiring, false);

// Toggle .xray-stacked on #xray-panel when equipping/removing suppressor
resetWeapon('g19');
assert.strictEqual(elementsById['xray-panel'].classList.contains('xray-stacked'), false);
LAB.state.suppressorMode = 'baffles_wipes';
LAB.syncAllUi();
assert.strictEqual(elementsById['xray-panel'].classList.contains('xray-stacked'), true);
LAB.state.suppressorMode = 'none';
LAB.syncAllUi();
assert.strictEqual(elementsById['xray-panel'].classList.contains('xray-stacked'), false);

// Portrait phone HUD & Stacked X-Ray Cutaway checks at 360px width
const origVisGetState = LAB.visualizer.getState;
const origXrayGetState = LAB.xrayRenderer.getState;
LAB.visualizer.width = 360;
LAB.visualizer.height = 290;
LAB.xrayRenderer.width = 360;
LAB.xrayRenderer.height = 390;

let mobilePasses = 0;
for (const cfg of [
  { id: 'an94', supp: 'baffles', range: 5, hyper: true },
  { id: 'm134', supp: 'none', range: 50, hyper: false },
  { id: 'g19', supp: 'baffles_wipes', range: 50, hyper: false },
  { id: 'welrod', supp: 'baffles_wipes', range: 50, hyper: false },
  { id: 'g11', supp: 'baffles', range: 50, hyper: true },
  { id: 'nagant_m1895', supp: 'baffles_wipes', range: 5, hyper: false }
]) {
  const w = LAB.WEAPONS[cfg.id];
  const pal = LAB.getThemePalette();
  const dur = cfg.hyper ? (60 / w.burstRpm) : (60 / w.defaultRpm);
  const st = {
    weapon: w, rpm: w.defaultRpm, timeScale: 1, suppressorMode: cfg.supp,
    cutawayEnabled: true, schlierenEnabled: false,
    wipeIntegrity: 90, wipeWetMode: 'dry', wetFluid: 100,
    ammoMode: w.integralSuppressor ? 'sub' : 'super', shotgunPayload: 'buckshot',
    rangeMeters: cfg.range,
    simClockSec: 1.0 + dur * 0.4,
    lastShotSimSec: 1.0,
    nextReadySimSec: 1.0 + dur,
    cycleDurSim: dur,
    cycleEvents: cfg.hyper ? [{
      startSimSec: 1.0, durSim: dur, endSimSec: 1.0 + dur,
      burstStep: 1, burstTotal: w.burstCount, isHyperburst: true, activeRpm: w.burstRpm
    }] : [],
    isFiring: true
  };
  LAB.visualizer.getState = () => st;
  LAB.visualizer._advancePhysics(0.002, 0.002, st);
  const hudCtx = elementsById['sim-canvas']._ctx;
  hudCtx._clearLog();
  hudCtx._resetDepth();
  LAB.visualizer._drawHud(hudCtx, 360, st, LAB.computeSuppressionMetrics(w, cfg.supp, 90, 'dry', 100), { waveform: null, peakDb: -Infinity, clipped: false }, pal, false);
  assert.strictEqual(hudCtx._getDepth(), 0, `Unbalanced save/restore in mobile _drawHud (${cfg.id})`);
  for (const fill of hudCtx._fills) {
    for (const [fx] of fill.pts) {
      assert(fx >= 0 && fx <= 360, `HUD overflowed 360px canvas width on ${cfg.id}: x=${fx}`);
    }
  }

  if (cfg.supp !== 'none') {
    for (const lightFlag of [false, true]) {
      isLightTheme = lightFlag;
      LAB.xrayRenderer.refreshTheme();
      const xctx = elementsById['xray-canvas']._ctx;
      xctx._clearLog();
      xctx._resetDepth();
      LAB.xrayRenderer.getState = () => st;
      LAB.xrayRenderer.draw(elementsById['xray-cycle-readout']);
      assert.strictEqual(xctx._getDepth(), 0);
      const splitY = Math.round(390 * 0.59);
      assert(xctx._lines.some(([x0, y0, x1, y1]) => x0 === 12 && x1 === 348 && y0 === splitY && y1 === splitY), `Expected horizontal stack divider on ${cfg.id} at 360px`);
      mobilePasses++;
    }
    isLightTheme = false;
  }
}

// Restore default desktop dimensions
LAB.visualizer.width = 760;
LAB.visualizer.height = 360;
LAB.visualizer.getState = origVisGetState;
LAB.xrayRenderer.width = 760;
LAB.xrayRenderer.height = 275;
LAB.xrayRenderer.getState = origXrayGetState;

// ============================================================
// 4. Single-Shot, Tap & Sustained Full-Auto Loudness Scaling
// ============================================================
// All 40 weapons at singleFloor <= 60 RPM achieve zero rate attenuation
for (const w of Object.values(LAB.WEAPONS)) {
  const singleFloor = LAB.computeAcousticRpm(Infinity, w.defaultRpm, 1, false);
  assert(singleFloor <= 60, `Expected singleFloor <= 60 on ${w.id}, got ${singleFloor}`);
  const sc = LAB.computeRateScaling(singleFloor, w.tailDur);
  assert.strictEqual(sc.overlap, 1, `Expected overlap=1 at singleFloor on ${w.id}`);
  assert.strictEqual(sc.crackScale, 1, `Expected crackScale=1 at singleFloor on ${w.id}`);
  assert.strictEqual(sc.bodyScaleGain, 1, `Expected bodyScaleGain=1 at singleFloor on ${w.id}`);
  assert.strictEqual(sc.tailScale, 1, `Expected tailScale=1 at singleFloor on ${w.id}`);
  assert.strictEqual(sc.lowMudDb, 0, `Expected lowMudDb=0 at singleFloor on ${w.id}`);
}

// Idle setRpm must not pre-attenuate lowMudFilter
resetWeapon('m134');
assert.strictEqual(LAB.audio.lowMudFilter.gain.value, 0, 'Idle lowMudFilter must sit at 0 dB');

// Single click gives full 0 dB loudness (acousticRpm=60) on high-RPM weapons
for (const wid of ['m4a1', 'g19', 'mg42', 'm134']) {
  resetWeapon(wid);
  elementsById['btn-single'].click();
  assert.strictEqual(shotLog.length, 1, `Single click should schedule 1 shot on ${wid}`);
  assert.strictEqual(shotLog[0].acousticRpm, 60, `Single shot on ${wid} must use acousticRpm=60`);
  const apSingle = LAB.computeShotAudioParams(
    LAB.WEAPONS[wid], 'none', 100, 'super', shotLog[0].effectiveRpm, 1, 1, 'dry', 100,
    { acousticRpm: shotLog[0].acousticRpm }
  );
  assert.strictEqual(apSingle.scale.crackScale, 1);
  assert.strictEqual(apSingle.scale.bodyScaleGain, 1);
  assert.strictEqual(apSingle.scale.tailScale, 1);
  if (!LAB.WEAPONS[wid].isRotary) {
    assert(apSingle.mechFwdPeak > 0, `Single shot on ${wid} should retain two-phase mech clack`);
  }
  advanceReal(0.05, 0.005);
  assert.strictEqual(LAB.audio.lowMudFilter.gain.value, 0, `lowMudFilter should be 0 dB after single shot on ${wid}`);
}

// Quick tap of Hold to Fire gives exact same full loudness as Single
resetWeapon('m4a1');
elementsById['btn-fire'].dispatchEvent({ type: 'pointerdown', button: 0 });
elementsById['btn-fire'].dispatchEvent({ type: 'pointerup' });
assert.strictEqual(shotLog.length, 1, 'Single Hold-to-Fire tap must fire 1 shot');
assert.strictEqual(shotLog[0].acousticRpm, 60, 'Single tap must match Single button loudness (acousticRpm=60)');
assert.strictEqual(LAB.audio.lowMudFilter.gain.value, 0, 'lowMudFilter must return to 0 dB after tap release');

// Moderate manual clicking on Single (250 ms apart = 240 RPM) stays at full loudness (acousticRpm=60)
resetWeapon('m4a1');
for (let c = 0; c < 3; c++) {
  elementsById['btn-single'].click();
  advanceReal(0.25, 0.005);
}
assert.strictEqual(shotLog.length, 3);
for (let c = 0; c < 3; c++) {
  assert.strictEqual(shotLog[c].acousticRpm, 60, `Moderate manual Single tap #${c + 1} must remain unattenuated`);
}

// Sustained full-auto ramps smoothly from Shot 0 (60) -> Shot 1 (blend) -> Shot 2+ (cyclic)
resetWeapon('m4a1');
elementsById['btn-fire'].dispatchEvent({ type: 'pointerdown', button: 0 });
advanceReal(0.25, 0.005);
assert(shotLog.length >= 4, 'Expected at least 4 shots in 0.25s full-auto M4A1 burst');
assert.strictEqual(shotLog[0].acousticRpm, 60);
assert(Math.abs(shotLog[1].acousticRpm - (60 + (800 - 60) * 0.55)) < 1, `Expected intermediate Shot 1 ramp on M4A1, got ${shotLog[1].acousticRpm}`);
assert(Math.abs(shotLog[2].acousticRpm - 800) < 0.01, `Expected Shot 2 acousticRpm ~800 on M4A1, got ${shotLog[2].acousticRpm}`);
assert(LAB.audio.lowMudFilter.gain.value < 0, 'Sustained full-auto should engage lowMudFilter');
elementsById['btn-fire'].dispatchEvent({ type: 'pointerup' });
assert.strictEqual(LAB.audio.lowMudFilter.gain.value, 0, 'Releasing trigger must reset lowMudFilter back to 0 dB');

resetWeapon('m134');
elementsById['btn-fire'].dispatchEvent({ type: 'pointerdown', button: 0 });
advanceReal(0.08, 0.005);
assert(shotLog.length >= 4, 'Expected at least 4 shots in 0.08s M134 burst');
assert.strictEqual(shotLog[0].acousticRpm, 60);
assert(shotLog[1].acousticRpm > 1000 && shotLog[1].acousticRpm < 3000, `Expected smooth Shot 1 ramp on M134, got ${shotLog[1].acousticRpm}`);
assert(Math.abs(shotLog[2].acousticRpm - 3000) < 0.01, `Expected Shot 2 acousticRpm ~3000 on M134, got ${shotLog[2].acousticRpm}`);
elementsById['btn-fire'].dispatchEvent({ type: 'pointerup' });

// Cold-start AudioContext lead-in & compressor transient tuning check
const coldAudio = new LAB.BallisticsAudioEngine();
const freshCtx = coldAudio.ensureStarted();
assert(freshCtx);
assert.strictEqual(coldAudio.consumeStartLeadSec(), 0.030, 'Cold AudioContext must schedule 30ms lead-in');
assert.strictEqual(coldAudio.consumeStartLeadSec(), 0.004, 'Warm AudioContext should use 4ms lookahead');
freshCtx.state = 'suspended';
coldAudio.ensureStarted();
assert.strictEqual(coldAudio.consumeStartLeadSec(), 0.030, 'Resuming suspended AudioContext must schedule 30ms lead-in');
assert.strictEqual(LAB.audio.busCompressor.threshold.value, -10);
assert.strictEqual(LAB.audio.busCompressor.ratio.value, 4.5);

// ============================================================
// 5. Inherently Subsonic Weapons Lock Out Supersonic Toggle
// ============================================================
assert(distHtml.includes('id="ammo-compat-note"'), 'dist/index.html missing #ammo-compat-note');
const expectedSubsonicOnly = new Set([
  'm1911', 'vector', 'thompson_m1a1', 'welrod', 'ppk', 'ruger_mk4', 'nagant_m1895'
]);
const ammoBtns = elementsById['ammo-mode-group'].querySelectorAll('button');
const superBtn = ammoBtns.find((b) => b.getAttribute('data-ammo') === 'super');
const subBtn = ammoBtns.find((b) => b.getAttribute('data-ammo') === 'sub');
assert(superBtn && subBtn, 'Missing super/sub buttons in ammo-mode-group');

LAB.state.preferredAmmoMode = 'super';
let subsonicLockedCount = 0;
let supersonicCapableCount = 0;
for (const id of allIds) {
  const w = LAB.WEAPONS[id];
  LAB.selectWeapon(id);
  if (expectedSubsonicOnly.has(id)) {
    subsonicLockedCount++;
    assert.strictEqual(LAB.isInherentlySubsonic(w), true, `Expected ${id} to be inherently subsonic`);
    assert(w.super.vel <= 343 && w.sub.vel <= 343, `Expected ${id} velocities <= 343 m/s`);
    assert.strictEqual(LAB.state.ammoMode, 'sub', `Expected ${id} forced to subsonic ammoMode`);
    assert.strictEqual(superBtn.disabled, true, `Supersonic button must be disabled on ${id}`);
    assert.strictEqual(superBtn.getAttribute('aria-pressed'), 'false');
    assert.strictEqual(superBtn.classList.contains('opacity-40'), true);
    assert.strictEqual(superBtn.classList.contains('cursor-not-allowed'), true);
    assert.strictEqual(superBtn.classList.contains('cursor-pointer'), false);
    assert.strictEqual(subBtn.disabled, false);
    assert.strictEqual(subBtn.getAttribute('aria-pressed'), 'true');
    assert.strictEqual(elementsById['ammo-compat-note'].classList.contains('hidden'), false, `Expected compat note visible on ${id}`);
    assert(elementsById['ammo-compat-note'].textContent.length > 0);

    // Attempting to click disabled Supersonic button must remain Subsonic
    elementsById['ammo-mode-group'].dispatchEvent({ type: 'click', target: superBtn });
    assert.strictEqual(LAB.state.ammoMode, 'sub');

    const ball = LAB.computeBallistics(w, 'super', 'buckshot', 50);
    assert.strictEqual(ball.ammoMode, 'sub');
    assert.strictEqual(ball.isSupersonic, false);
    const ap = LAB.computeShotAudioParams(w, 'none', 100, 'super', 60, 1, 1, 'dry', 100, null);
    assert.strictEqual(ap.nWavePeak, 0, `Subsonic-only ${id} must have zero supersonic N-wave crack`);
  } else {
    supersonicCapableCount++;
    assert.strictEqual(LAB.isInherentlySubsonic(w), false, `Expected ${id} to allow supersonic`);
    assert(w.super.vel > 343, `Expected supersonic ${id} super.vel > 343 m/s`);
    assert.strictEqual(superBtn.disabled, false, `Supersonic button must be enabled on ${id}`);
    assert.strictEqual(superBtn.classList.contains('cursor-pointer'), true);
    assert.strictEqual(subBtn.disabled, false);
    assert.strictEqual(elementsById['ammo-compat-note'].classList.contains('hidden'), true, `Expected compat note hidden on ${id}`);
  }
}
assert.strictEqual(subsonicLockedCount, 7);
assert.strictEqual(supersonicCapableCount, 33);

// Preference preservation across subsonic-only weapons
LAB.state.preferredAmmoMode = 'super';
LAB.selectWeapon('m4a1');
assert.strictEqual(LAB.state.ammoMode, 'super');
LAB.selectWeapon('m1911');
assert.strictEqual(LAB.state.ammoMode, 'sub');
assert.strictEqual(superBtn.disabled, true);
LAB.selectWeapon('ak47');
assert.strictEqual(LAB.state.ammoMode, 'super');
assert.strictEqual(superBtn.disabled, false);

// Explicit subsonic preference stays active across weapon switches
elementsById['ammo-mode-group'].dispatchEvent({ type: 'click', target: subBtn });
assert.strictEqual(LAB.state.ammoMode, 'sub');
assert.strictEqual(LAB.state.preferredAmmoMode, 'sub');
LAB.selectWeapon('ppk');
assert.strictEqual(LAB.state.ammoMode, 'sub');
LAB.selectWeapon('m4a1');
assert.strictEqual(LAB.state.ammoMode, 'sub');
LAB.state.preferredAmmoMode = 'super';
LAB.selectWeapon('m4a1');

// ============================================================
// 6. Bullet-Dependent Wipe Wear, Multi-Ammo Selector & Visual Rechambering
// ============================================================
assert(
  distHtml.includes('id="ammo-type-wrap"') && distHtml.includes('id="wipe-wear-rate"') && distHtml.includes('id="ammo-load-note"'),
  'dist/index.html missing ammo selector, wipe wear readout, or ammo load note'
);

// Wipe wear physics across wipe-compatible bullet shapes & calibers
for (const wid of ['m4a1', 'ak47', 'g19', 'm1911', 'welrod']) {
  const w = LAB.WEAPONS[wid];
  const suppDry = LAB.computeSuppressionMetrics(w, 'baffles_wipes', 100, 'dry', 100);
  const suppWet = LAB.computeSuppressionMetrics(w, 'baffles_wipes', 100, 'wet', 100);
  const safeWears = [];
  for (const at of w.ammoTypes) {
    if (LAB.isWipeIncompatibleAmmo(at)) continue;
    const ball = LAB.computeBallistics(w, 'sub', at.id, 50);
    const wearDry = LAB.computeWipeWearPerShot(w, ball, suppDry);
    const wearWet = LAB.computeWipeWearPerShot(w, ball, suppWet);
    assert(wearWet < wearDry || wearDry === 0.8, `Expected wet wipes to reduce wear on ${wid}/${at.id}`);
    safeWears.push(wearDry);
  }
  const minWear = Math.min(...safeWears);
  const maxWear = Math.max(...safeWears);
  assert(maxWear > minWear * 1.25, `Expected wipe wear differentiation on ${wid} (min=${minWear}, max=${maxWear})`);
}

const w22 = LAB.computeWipeWearPerShot(
  LAB.WEAPONS.ruger_mk4,
  LAB.computeBallistics(LAB.WEAPONS.ruger_mk4, 'sub', '22_lrn', 50),
  LAB.computeSuppressionMetrics(LAB.WEAPONS.ruger_mk4, 'baffles_wipes', 100, 'dry', 100)
);
const w45 = LAB.computeWipeWearPerShot(
  LAB.WEAPONS.m1911,
  LAB.computeBallistics(LAB.WEAPONS.m1911, 'sub', '45_fmj', 50),
  LAB.computeSuppressionMetrics(LAB.WEAPONS.m1911, 'baffles_wipes', 100, 'dry', 100)
);
assert(w22 < w45, `Expected .22 LR Lead RN (${w22}) to wear wipes less than .45 ACP FMJ (${w45})`);

// Live firing with Welrod .32 Wadcutter erodes wipes > 2.2x faster than .32 FMJ RN
resetWeapon('welrod');
LAB.state.suppressorMode = 'baffles_wipes';
LAB.state.wipeWetMode = 'dry';
LAB.state.wipeIntegrity = 100;
LAB.syncAllUi();
assert(!elementsById['wipe-wear-rate'].classList.contains('hidden'));
elementsById['btn-single'].click();
advanceReal(0.05, 0.005);
const fmjDrop = 100 - LAB.state.wipeIntegrity;

shotLog.length = 0;
LAB.state.wipeIntegrity = 100;
const welrodWcBtn = elementsById['ammo-type-group'].querySelectorAll('button').find((b) => b.getAttribute('data-ammotype') === '32_wc');
assert(welrodWcBtn, 'Expected 32_wc button on Welrod');
elementsById['ammo-type-group'].dispatchEvent({ type: 'click', target: welrodWcBtn });
assert.strictEqual(shotLog.length, 0, 'Rechambering on ammo switch must not fire a shot');
advanceReal(2.1, 0.005); // finish Welrod bolt cycle & rechamber before firing again
elementsById['btn-single'].click();
advanceReal(0.05, 0.005);
const wcDrop = 100 - LAB.state.wipeIntegrity;
assert(wcDrop > fmjDrop * 2.2, `Expected Wadcutter wipe drop (${wcDrop}%) > 2.2x FMJ drop (${fmjDrop}%)`);

// JHP + Rubber Wipes two-way incompatibility guard (prevents baffle lock)
assert.strictEqual(
  LAB.WEAPONS.welrod.ammoTypes.some((at) => LAB.isWipeIncompatibleAmmo(at)),
  false,
  'Integral-wipe Welrod must not offer JHP loads'
);
for (const wid of allIds) {
  const w = LAB.WEAPONS[wid];
  if (w.ammoTypes && w.ammoTypes.length > 0) {
    assert.strictEqual(
      LAB.isWipeIncompatibleAmmo(w.ammoTypes[0]),
      false,
      `Default ammoTypes[0] on ${wid} must be wipe-compatible`
    );
  }
}

const suppModeBtns = elementsById['supp-mode-group'].querySelectorAll('button');
const bafflesOnlyBtn = suppModeBtns.find((b) => b.getAttribute('data-supp') === 'baffles');
const bafflesWipesBtn = suppModeBtns.find((b) => b.getAttribute('data-supp') === 'baffles_wipes');
assert(bafflesOnlyBtn && bafflesWipesBtn, 'Missing suppressor buttons');

const wipeCapableJhpWeapons = [
  'sharps', 'luger', 'g19', 'm1911', 'mp5', 'vector', 'm4a1', 'ak47',
  'ppk', 'ruger_mk4', 'thompson_m1a1', 'mp40', 'uzi', 'p90'
];
for (const wid of wipeCapableJhpWeapons) {
  const w = LAB.WEAPONS[wid];
  const safeAmmo = w.ammoTypes[0];
  const jhpAmmo = w.ammoTypes.find((at) => LAB.isWipeIncompatibleAmmo(at));
  assert(jhpAmmo, `Expected a JHP load on ${wid}`);

  // 1) JHP active -> Baffles+Wipes disabled + warning shown
  resetWeapon(wid);
  const jhpBtn = elementsById['ammo-type-group'].querySelectorAll('button').find((b) => b.getAttribute('data-ammotype') === jhpAmmo.id);
  assert(jhpBtn, `Missing JHP button ${jhpAmmo.id} on ${wid}`);
  elementsById['ammo-type-group'].dispatchEvent({ type: 'click', target: jhpBtn });
  assert.strictEqual(LAB.state.ammoTypeId, jhpAmmo.id);
  assert.strictEqual(bafflesWipesBtn.disabled, true, `baffles_wipes must be disabled when JHP is active on ${wid}`);
  assert.strictEqual(bafflesWipesBtn.classList.contains('opacity-40'), true);
  assert.strictEqual(bafflesWipesBtn.classList.contains('cursor-not-allowed'), true);
  assert.strictEqual(elementsById['supp-compat-note'].classList.contains('hidden'), false, `Expected baffle-lock note on ${wid}`);
  assert(elementsById['supp-compat-note'].textContent.toLowerCase().includes('baffle lock'));
  elementsById['supp-mode-group'].dispatchEvent({ type: 'click', target: bafflesWipesBtn });
  assert.strictEqual(LAB.state.suppressorMode, 'none');
  assert.strictEqual(LAB.resolveSuppressorMode(w, 'baffles_wipes', jhpAmmo), 'baffles');
  assert.strictEqual(LAB.computeSuppressionMetrics(w, 'baffles_wipes', 100, 'dry', 100, jhpAmmo).mode, 'baffles');
  elementsById['supp-mode-group'].dispatchEvent({ type: 'click', target: bafflesOnlyBtn });
  assert.strictEqual(LAB.state.suppressorMode, 'baffles');
  assert.strictEqual(LAB.state.ammoTypeId, jhpAmmo.id);

  // 2) Wipes active -> JHP button disabled + #ammo-load-note shown
  resetWeapon(wid);
  assert.strictEqual(elementsById['ammo-load-note'].classList.contains('hidden'), true);
  elementsById['supp-mode-group'].dispatchEvent({ type: 'click', target: bafflesWipesBtn });
  assert.strictEqual(LAB.state.suppressorMode, 'baffles_wipes');
  const jhpBtnAfterWipes = elementsById['ammo-type-group'].querySelectorAll('button').find((b) => b.getAttribute('data-ammotype') === jhpAmmo.id);
  assert.strictEqual(jhpBtnAfterWipes.disabled, true, `JHP button must be disabled when wipes are active on ${wid}`);
  assert.strictEqual(jhpBtnAfterWipes.classList.contains('opacity-40'), true);
  assert.strictEqual(jhpBtnAfterWipes.classList.contains('cursor-not-allowed'), true);
  assert.strictEqual(elementsById['ammo-load-note'].classList.contains('hidden'), false, `Expected #ammo-load-note visible when wipes active on ${wid}`);
  assert(elementsById['ammo-load-note'].textContent.toLowerCase().includes('baffle lock'));
  elementsById['ammo-type-group'].dispatchEvent({ type: 'click', target: jhpBtnAfterWipes });
  assert.strictEqual(LAB.state.ammoTypeId, safeAmmo.id, `Disabled JHP button click must not change ammo on ${wid}`);

  // 3) Programmatic safety backstop: combining JHP + baffles_wipes auto-steps down to baffles
  LAB.state.ammoTypeId = jhpAmmo.id;
  LAB.state.suppressorMode = 'baffles_wipes';
  LAB.syncAllUi();
  assert.strictEqual(LAB.state.suppressorMode, 'baffles', `syncAllUi must resolve JHP + baffles_wipes to baffles on ${wid}`);
}

// Unsuppressable revolver (sw_m29) keeps JHP enabled and #ammo-load-note hidden
resetWeapon('sw_m29');
const m29JhpBtn = elementsById['ammo-type-group'].querySelectorAll('button').find((b) => b.getAttribute('data-ammotype') === '44mag_jhp');
assert(m29JhpBtn && m29JhpBtn.disabled === false, 'Expected 44mag_jhp enabled on unsuppressable sw_m29');
assert.strictEqual(elementsById['ammo-load-note'].classList.contains('hidden'), true);

// Selector visibility across single-load vs multi-ammo weapons + subsonic-only ammo locking
for (const wid of allIds) {
  LAB.selectWeapon(wid);
  const hasTypes = Boolean(LAB.WEAPONS[wid].ammoTypes && LAB.WEAPONS[wid].ammoTypes.length > 0);
  assert.strictEqual(elementsById['ammo-type-wrap'].classList.contains('hidden'), !hasTypes, `Ammo selector visibility mismatch on ${wid}`);
}

for (const [wid, subId, backId] of [['sw_m29', '44spl_lrn', '44mag_jsp'], ['ak47', '762_us', '762_m43'], ['p90', '57_sb193', '57_ss190']]) {
  resetWeapon(wid);
  LAB.state.preferredAmmoMode = 'super';
  LAB.selectWeapon(wid);
  assert.strictEqual(superBtn.disabled, false, `Default load on ${wid} should allow Supersonic`);
  const subLoadBtn = elementsById['ammo-type-group'].querySelectorAll('button').find((b) => b.getAttribute('data-ammotype') === subId);
  assert(subLoadBtn, `Missing ${subId} button on ${wid}`);
  elementsById['ammo-type-group'].dispatchEvent({ type: 'click', target: subLoadBtn });
  assert.strictEqual(LAB.state.ammoMode, 'sub', `${subId} on ${wid} must force Subsonic`);
  assert.strictEqual(superBtn.disabled, true, `${subId} on ${wid} must disable Supersonic`);
  assert.strictEqual(elementsById['ammo-compat-note'].classList.contains('hidden'), false);
  const backLoadBtn = elementsById['ammo-type-group'].querySelectorAll('button').find((b) => b.getAttribute('data-ammotype') === backId);
  elementsById['ammo-type-group'].dispatchEvent({ type: 'click', target: backLoadBtn });
  assert.strictEqual(superBtn.disabled, false, `Switching back to ${backId} on ${wid} should re-enable Supersonic`);
  assert.strictEqual(LAB.state.ammoMode, 'super');
}

// Visual rechambering cycle across diverse actions + live eject + projectile rendering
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
  LAB.visualizer.casings.length = 0;
  const targetBtn = elementsById['ammo-type-group'].querySelectorAll('button').find((b) => b.getAttribute('data-ammotype') === nextAmmoId);
  assert(targetBtn, `Missing ${nextAmmoId} button on ${wid}`);
  elementsById['ammo-type-group'].dispatchEvent({ type: 'click', target: targetBtn });
  assert.strictEqual(shotLog.length, 0, `Rechamber on ${wid} must not trigger shot audio`);
  assert.strictEqual(LAB.state.ammoTypeId, nextAmmoId);
  const lastEv = LAB.state.cycleEvents[LAB.state.cycleEvents.length - 1];
  assert(lastEv && lastEv.isRechamber === true, `Expected isRechamber event on ${wid}`);
  if (expectEject) {
    assert(LAB.visualizer.casings.some((c) => c.isLiveEject === true), `Expected live unfired eject on ${wid}`);
  } else {
    assert.strictEqual(LAB.visualizer.casings.some((c) => c.isLiveEject === true), false, `Did not expect slide eject on ${wid}`);
  }
  for (const frac of [0.25, 0.75]) {
    simRealSec += (lastEv.durSim * frac);
    LAB.state.simClockSec = lastEv.startSimSec + lastEv.durSim * frac;
    const kin = LAB.xrayRenderer.getCycleKinematics(LAB.getSimStateSnapshot());
    assert.strictEqual(kin.isRechamber, true);
    assert.strictEqual(kin.burn, 0, `Rechamber burn must remain 0 on ${wid}`);
    elementsById['xray-canvas']._ctx._resetDepth();
    LAB.xrayRenderer.draw(elementsById['xray-cycle-readout']);
    assert.strictEqual(elementsById['xray-canvas']._ctx._getDepth(), 0);
    elementsById['sim-canvas']._ctx._resetDepth();
    LAB.visualizer.draw(0.016);
    assert.strictEqual(elementsById['sim-canvas']._ctx._getDepth(), 0);
  }
}

// Exercise flechette, buck_and_ball, and tracer projectiles in sim visualizer
for (const [wid, ammoId, pred] of [
  ['benelli_m4', 'flechette', (b) => b.isFlechette],
  ['flintlock', '69_buckball', (b) => b.isBall],
  ['g3', '308_m62', (b) => b.isTracer]
]) {
  resetWeapon(wid);
  LAB.state.ammoTypeId = ammoId;
  LAB.syncAllUi();
  elementsById['btn-single'].click();
  advanceReal(0.05, 0.005);
  assert(LAB.visualizer.bullets.some(pred), `Expected visual projectile flag for ${wid}/${ammoId}`);
  elementsById['sim-canvas']._ctx._resetDepth();
  LAB.visualizer.draw(0.016);
  assert.strictEqual(elementsById['sim-canvas']._ctx._getDepth(), 0);
}

// Degraded 0% dry wipes must be louder than dedicated Baffles-only (fresh wipes quieter, wet coolant preserves cooling)
for (const wid of ['g19', 'm4a1', 'm1911', 'welrod']) {
  const w = LAB.WEAPONS[wid];
  const ammoId = w.ammoTypes[0].id;
  const freshDry = LAB.computeSuppressionMetrics(w, 'baffles_wipes', 100, 'dry', 0, ammoId);
  const baffles = LAB.computeSuppressionMetrics(w, 'baffles', 100, 'dry', 0, ammoId);
  const deadDry = LAB.computeSuppressionMetrics(w, 'baffles_wipes', 0, 'dry', 0, ammoId);
  const deadWet = LAB.computeSuppressionMetrics(w, 'baffles_wipes', 0, 'wet', 100, ammoId);
  const deadWetEmpty = LAB.computeSuppressionMetrics(w, 'baffles_wipes', 0, 'wet', 0, ammoId);

  assert(freshDry.dbReduction > baffles.dbReduction, `Expected 100% dry wipes quieter than baffles on ${wid}`);
  assert(freshDry.blastAtten < baffles.blastAtten);
  assert(freshDry.gasEscape < baffles.gasEscape);

  assert(deadDry.dbReduction < baffles.dbReduction, `Expected 0% dry wipes louder than baffles on ${wid}`);
  assert(deadDry.blastAtten > baffles.blastAtten);
  assert(deadDry.gasEscape > baffles.gasEscape);

  assert(deadWet.dbReduction > baffles.dbReduction, `Expected wet 0% wipes with coolant quieter than dry baffles on ${wid}`);
  assert(deadWet.blastAtten < baffles.blastAtten);
  assert.strictEqual(deadWetEmpty.dbReduction, deadDry.dbReduction);
  assert.strictEqual(deadWetEmpty.blastAtten, deadDry.blastAtten);
  assert.strictEqual(deadWetEmpty.gasEscape, deadDry.gasEscape);

  const apFresh = LAB.computeShotAudioParams(w, 'baffles_wipes', 100, 'sub', 60, 1, 0, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });
  const apBafflesWarm = LAB.computeShotAudioParams(w, 'baffles', 100, 'sub', 60, 1, 0, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });
  const apDeadWarm = LAB.computeShotAudioParams(w, 'baffles_wipes', 0, 'sub', 60, 1, 0, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });
  const apBafflesCold = LAB.computeShotAudioParams(w, 'baffles', 100, 'sub', 60, 1, 1, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });
  const apDeadCold = LAB.computeShotAudioParams(w, 'baffles_wipes', 0, 'sub', 60, 1, 1, 'dry', 0, { ammoTypeId: ammoId, acousticRpm: 60 });

  assert(apFresh.thumpPeak < apBafflesWarm.thumpPeak);
  assert(apFresh.muzzleSnapPeak < apBafflesWarm.muzzleSnapPeak);

  assert(apDeadWarm.thumpPeak > apBafflesWarm.thumpPeak, `Expected 0% dry thumpPeak louder than baffles on ${wid}`);
  assert(apDeadWarm.tailPeak > apBafflesWarm.tailPeak, `Expected 0% dry tailPeak louder than baffles on ${wid}`);
  assert(apDeadWarm.bleedPeak > apBafflesWarm.bleedPeak, `Expected 0% dry bleedPeak louder than baffles on ${wid}`);
  assert(apDeadWarm.muzzleSnapPeak > apBafflesWarm.muzzleSnapPeak, `Expected 0% dry snap louder than baffles on ${wid}`);
  assert(apDeadWarm.muzzleSnapStartHz > apBafflesWarm.muzzleSnapStartHz, `Expected 0% dry snap brighter than baffles on ${wid}`);
  assert(apDeadCold.frpBoost > apBafflesCold.frpBoost, `Expected 0% dry FRP louder than baffles on ${wid}`);
}

resetWeapon('g19');
LAB.state.suppressorMode = 'baffles_wipes';
LAB.state.wipeWetMode = 'dry';
LAB.state.ammoMode = 'sub';
LAB.state.wipeIntegrity = 0;
LAB.syncAllUi();
assert(
  elementsById['physics-status'].textContent.includes('louder than Baffles-only'),
  `Expected physics-status to note 0% dry wipes are louder than Baffles-only, got: ${elementsById['physics-status'].textContent}`
);

LAB.state.preferredAmmoMode = 'super';
LAB.selectWeapon('m4a1');

console.log(JSON.stringify({
  status: 'PASS',
  jsBundles,
  cssBundles,
  weaponsCount: allIds.length,
  renderPasses,
  mobilePasses,
  clippedSamples,
  limiterMaxLinear: +maxCurve.toFixed(5)
}, null, 2));
