import type {
  AudioTriggerParams,
  OutputMonitorSample
} from '$lib/render/types.js';
import type { BurstOptions } from '$lib/generated/index.js';
import {
  buildSoftLimiterCurve,
  clampVolume,
  computeShotAudioParams,
  getSimConstants
} from '$lib/wasm/engine.js';

interface ActiveVoice {
  voiceGain: GainNode;
  stopNodes: AudioScheduledSourceNode[];
  endTime: number;
}

type AudioContextConstructor = typeof AudioContext;

export class BallisticsAudioEngine {
  ctx: AudioContext | null = null;
  voiceMixBus: GainNode | null = null;
  dcBlocker: BiquadFilterNode | null = null;
  lowMudFilter: BiquadFilterNode | null = null;
  busCompressor: DynamicsCompressorNode | null = null;
  preLimitAtten: GainNode | null = null;
  softLimiter: WaveShaperNode | null = null;
  masterGain: GainNode | null = null;
  analyser: AnalyserNode | null = null;

  rotaryOsc: OscillatorNode | null = null;
  rotaryGain: GainNode | null = null;

  whiteNoiseBuf: AudioBuffer | null = null;
  pinkNoiseBuf: AudioBuffer | null = null;
  nWaveBuf: AudioBuffer | null = null;
  activeVoices: ActiveVoice[] = [];
  timeDomainData: Float32Array<ArrayBuffer> | null = null;

  volume = 0.78;
  muted = false;
  lastPeakLinear = 0;
  lastPeakDb = -Infinity;
  clipHoldTimer = 0;
  garandShotCounter = 0;
  private _coldStartLeadPending = false;

  ensureStarted(): AudioContext | null {
    const win = window as Window & {
      AudioContext?: AudioContextConstructor;
      webkitAudioContext?: AudioContextConstructor;
    };
    const AudioCtx: AudioContextConstructor | undefined =
      win.AudioContext || win.webkitAudioContext;
    if (!AudioCtx) return null;

    let coldStart = false;
    if (!this.ctx) {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this._buildMasterBus();
      this._buildNoiseBuffers();
      this._buildRotaryWhine();
      coldStart = true;
    }

    if (this.ctx.state !== 'running') {
      coldStart = true;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } else if (this.ctx.currentTime < 0.04) {
      coldStart = true;
    }

    if (coldStart) {
      this._coldStartLeadPending = true;
    }
    return this.ctx;
  }

  consumeStartLeadSec(): number {
    if (this._coldStartLeadPending) {
      this._coldStartLeadPending = false;
      return 0.03;
    }
    return 0.004;
  }

  private _buildMasterBus(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const consts = getSimConstants();

    this.voiceMixBus = ctx.createGain();
    this.voiceMixBus.gain.value = 1.0;

    this.dcBlocker = ctx.createBiquadFilter();
    this.dcBlocker.type = 'highpass';
    this.dcBlocker.frequency.value = 34;
    this.dcBlocker.Q.value = 0.707;

    this.lowMudFilter = ctx.createBiquadFilter();
    this.lowMudFilter.type = 'lowshelf';
    this.lowMudFilter.frequency.value = 120;
    this.lowMudFilter.gain.value = 0;

    this.busCompressor = ctx.createDynamicsCompressor();
    this.busCompressor.threshold.value = -10;
    this.busCompressor.knee.value = 10;
    this.busCompressor.ratio.value = 4.5;
    this.busCompressor.attack.value = 0.004;
    this.busCompressor.release.value = 0.045;

    this.preLimitAtten = ctx.createGain();
    this.preLimitAtten.gain.value = 1 / consts.driveHeadroom;

    this.softLimiter = ctx.createWaveShaper();
    this.softLimiter.curve = buildSoftLimiterCurve() as Float32Array<ArrayBuffer>;
    this.softLimiter.oversample = '4x';

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.45;
    this.timeDomainData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

    this.voiceMixBus.connect(this.dcBlocker);
    this.dcBlocker.connect(this.lowMudFilter);
    this.lowMudFilter.connect(this.busCompressor);
    this.busCompressor.connect(this.preLimitAtten);
    this.preLimitAtten.connect(this.softLimiter);
    this.softLimiter.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);
  }

  private _buildNoiseBuffers(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * 2.0);

    const whiteBuf = ctx.createBuffer(1, length, sr);
    const white = whiteBuf.getChannelData(0);
    let sumW = 0;
    for (let i = 0; i < length; i++) {
      const v = Math.random() * 2 - 1;
      white[i] = v;
      sumW += v;
    }
    const meanW = sumW / length;
    let maxW = 0;
    for (let i = 0; i < length; i++) {
      white[i] -= meanW;
      const a = Math.abs(white[i]);
      if (a > maxW) maxW = a;
    }
    const normW = maxW > 0 ? 0.95 / maxW : 1;
    for (let i = 0; i < length; i++) white[i] *= normW;
    this.whiteNoiseBuf = whiteBuf;

    const pinkBuf = ctx.createBuffer(1, length, sr);
    const pink = pinkBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let sumP = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      pink[i] = out;
      sumP += out;
    }
    const meanP = sumP / length;
    let maxP = 0;
    for (let i = 0; i < length; i++) {
      pink[i] -= meanP;
      const a = Math.abs(pink[i]);
      if (a > maxP) maxP = a;
    }
    const normP = maxP > 0 ? 0.95 / maxP : 1;
    for (let i = 0; i < length; i++) pink[i] *= normP;
    this.pinkNoiseBuf = pinkBuf;

    // Physical bipolar N-Wave shock pulse buffer (~12 ms, zero-DC, peak 0.95)
    const nLen = Math.max(256, Math.floor(sr * 0.012));
    const nBuf = ctx.createBuffer(1, nLen, sr);
    const nData = nBuf.getChannelData(0);
    let sumN = 0;
    for (let i = 0; i < nLen; i++) {
      const t = i / sr;
      let v = 0;
      if (t < 0.00008) {
        v = t / 0.00008;
      } else if (t < 0.00068) {
        v = 1.0 - 2.0 * ((t - 0.00008) / 0.00060);
      } else if (t < 0.00078) {
        v = -1.0 + 1.12 * ((t - 0.00068) / 0.00010);
      } else if (t < 0.0048) {
        const dtAir = t - 0.00078;
        const fade = Math.max(0, 1 - dtAir / 0.00402);
        v = 0.12 * Math.exp(-950 * dtAir) * Math.cos(2 * Math.PI * 1650 * dtAir) * fade;
      }
      nData[i] = v;
      sumN += v;
    }
    const meanN = sumN / nLen;
    let maxN = 0;
    for (let i = 0; i < nLen; i++) {
      nData[i] -= meanN;
      const a = Math.abs(nData[i]);
      if (a > maxN) maxN = a;
    }
    const normN = maxN > 0 ? 0.95 / maxN : 1;
    for (let i = 0; i < nLen; i++) nData[i] *= normN;
    this.nWaveBuf = nBuf;
  }

  private _buildRotaryWhine(): void {
    const ctx = this.ctx;
    if (!ctx || !this.voiceMixBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 180;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.voiceMixBus);
    osc.start();

    this.rotaryOsc = osc;
    this.rotaryGain = gain;
  }

  updateRotaryDrive(isRotary: boolean, spinSpeed: number, timeScale: number): void {
    if (!this.ctx || !this.rotaryOsc || !this.rotaryGain) return;
    const now = this.ctx.currentTime;
    if (!isRotary || spinSpeed < 0.5) {
      this.rotaryGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const normSpin = Math.min(1, spinSpeed / 55);
    const freq = (180 + normSpin * 340) * (timeScale < 1 ? 0.72 : 1.0);
    const targetGain = 0.012 + normSpin * 0.024;
    this.rotaryOsc.frequency.setTargetAtTime(freq, now, 0.03);
    this.rotaryGain.gain.setTargetAtTime(targetGain, now, 0.04);
  }

  setVolume(val: number): void {
    this.volume = clampVolume(val);
    this._syncMasterGain();
  }

  setMuted(isMuted: boolean): void {
    this.muted = Boolean(isMuted);
    this._syncMasterGain();
  }

  private _syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.012);
  }

  updateRateFilter(acousticRpm: number, atTime?: number): void {
    if (!this.ctx || !this.lowMudFilter) return;
    const now =
      atTime !== undefined && Number.isFinite(atTime)
        ? Math.max(this.ctx.currentTime, atTime)
        : this.ctx.currentTime;
    const rateNorm = Math.min(1, Math.max(0, ((Number(acousticRpm) || 0) - 300) / 3700));
    const targetDb = rateNorm === 0 ? 0 : -5.5 * rateNorm;
    if (rateNorm === 0) {
      this.lowMudFilter.gain.cancelScheduledValues(now);
      this.lowMudFilter.gain.setTargetAtTime(0, now, 0.005);
    } else {
      this.lowMudFilter.gain.setTargetAtTime(targetDb, now, 0.015);
    }
  }

  getActiveVoiceCount(): number {
    if (!this.ctx) return 0;
    const now = this.ctx.currentTime;
    let count = 0;
    for (let i = 0; i < this.activeVoices.length; i++) {
      if (this.activeVoices[i].endTime > now) count++;
    }
    return count;
  }

  private _pruneAndStealVoices(when: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const maxVoices = getSimConstants().maxVoices;
    const now = ctx.currentTime;
    while (this.activeVoices.length > 0 && this.activeVoices[0].endTime <= now - 0.02) {
      this.activeVoices.shift();
    }

    while (this.activeVoices.length >= maxVoices) {
      const oldest = this.activeVoices.shift();
      if (!oldest) break;
      const stealTime = Math.max(now, Math.min(when, now + 0.02));
      try {
        oldest.voiceGain.gain.cancelScheduledValues(stealTime);
        oldest.voiceGain.gain.setValueAtTime(
          Math.max(0.0001, oldest.voiceGain.gain.value || 0.2),
          stealTime
        );
        oldest.voiceGain.gain.setTargetAtTime(0.0001, stealTime, 0.002);
        for (let i = 0; i < oldest.stopNodes.length; i++) {
          try {
            oldest.stopNodes[i].stop(stealTime + 0.015);
          } catch {
            // source already stopped
          }
        }
      } catch {
        // node disconnected
      }
    }
  }

  triggerShot(when: number, params: AudioTriggerParams): void {
    const ctx = this.ctx;
    if (!ctx || !this.voiceMixBus) return;
    const t0 = Math.max(when, ctx.currentTime + 0.001);
    const weapon = params.weapon;
    const hasAcoustic = Number.isFinite(params.acousticRpm) && params.acousticRpm > 0;
    const hasAmmoType = Boolean(params.ammoTypeId);
    const burstOpts: BurstOptions | null =
      params.isHyperburst || hasAcoustic || hasAmmoType
        ? {
            isHyperburst: Boolean(params.isHyperburst),
            burstStep: params.burstStep || 0,
            burstTotal: params.burstTotal || 0,
            acousticRpm: hasAcoustic ? params.acousticRpm : undefined,
            ammoTypeId: params.ammoTypeId ?? undefined
          }
        : null;

    const ap = computeShotAudioParams(
      weapon.id,
      params.suppressorMode,
      params.wipeIntegrity,
      params.ammoMode,
      params.effectiveRpm,
      params.timeScale,
      params.canOxygen,
      params.wipeWetMode,
      params.wetFluid,
      burstOpts
    );

    this._pruneAndStealVoices(t0);

    const jitter = (spread: number): number => 1 + (Math.random() * 2 - 1) * spread;

    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0.48 * jitter(0.05);

    const nodesToDisconnect: AudioNode[] = [voiceGain];
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = (Math.random() * 2 - 1) * 0.06;
      voiceGain.connect(panner);
      panner.connect(this.voiceMixBus);
      nodesToDisconnect.push(panner);
    } else {
      voiceGain.connect(this.voiceMixBus);
    }

    const stopNodes: AudioScheduledSourceNode[] = [];
    const tFire = t0 + (ap.ignitionDelay || 0);
    let voiceEndTime = tFire + 0.05;
    let longestSource: AudioScheduledSourceNode | null = null;
    const trackEnd = (src: AudioScheduledSourceNode, endTime: number): void => {
      if (!longestSource || endTime > voiceEndTime) {
        voiceEndTime = endTime;
        longestSource = src;
      }
    };

    // Layer 0 (Flintlock only): Pan Spark + Priming Powder Fizz at t0 before tFire boom
    if (ap.panSparkPeak > 0 && this.whiteNoiseBuf) {
      this._triggerMetallicClack(
        ctx,
        t0,
        ap.panSparkPeak * jitter(0.05),
        4150 * ap.pitchFactor * jitter(0.04),
        7900 * ap.pitchFactor * jitter(0.04),
        0.006,
        voiceGain,
        stopNodes,
        trackEnd
      );
      const panSrc = ctx.createBufferSource();
      panSrc.buffer = this.whiteNoiseBuf;
      const panBp = ctx.createBiquadFilter();
      panBp.type = 'bandpass';
      panBp.frequency.setValueAtTime(3800 * ap.pitchFactor, t0);
      panBp.frequency.exponentialRampToValueAtTime(2100 * ap.pitchFactor, t0 + ap.panDur);
      panBp.Q.value = 0.9;
      const panGain = ctx.createGain();
      panGain.gain.setValueAtTime(0.0001, t0 + 0.001);
      panGain.gain.linearRampToValueAtTime(ap.panFizzPeak * jitter(0.06), t0 + 0.004);
      panGain.gain.exponentialRampToValueAtTime(0.0001, t0 + ap.panDur);
      panGain.gain.linearRampToValueAtTime(0, t0 + ap.panDur + 0.003);
      panSrc.connect(panBp);
      panBp.connect(panGain);
      panGain.connect(voiceGain);
      panSrc.start(t0 + 0.001, Math.random() * 1.4, ap.panDur + 0.006);
      panSrc.stop(t0 + ap.panDur + 0.005);
      stopNodes.push(panSrc);
      trackEnd(panSrc, t0 + ap.panDur + 0.005);
    }

    // Layer 1a & 1b: Supersonic Sonic Boom (Bipolar N-Wave shock + Broadband Air-Rip whip tail)
    if (ap.nWavePeak > 0 && this.nWaveBuf && this.whiteNoiseBuf) {
      const tCrack = tFire + ap.crackDelay + Math.random() * 0.002;
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.nWaveBuf;
      nSrc.playbackRate.value =
        (0.76 + 0.26 * Math.min(2.8, ap.ball.mach)) * ap.pitchFactor * jitter(0.06);

      const nHp = ctx.createBiquadFilter();
      nHp.type = 'highpass';
      nHp.frequency.value = 260;
      nHp.Q.value = 0.7;

      const nPresence = ctx.createBiquadFilter();
      nPresence.type = 'peaking';
      nPresence.frequency.value = 2200 * ap.pitchFactor;
      nPresence.Q.value = 0.8;
      nPresence.gain.value = 3.0;

      const nGain = ctx.createGain();
      const nDur = 0.011;
      nGain.gain.setValueAtTime(0.0001, tCrack);
      nGain.gain.linearRampToValueAtTime(ap.nWavePeak * jitter(0.05), tCrack + 0.0004);
      nGain.gain.setValueAtTime(ap.nWavePeak * 0.9, tCrack + 0.004);
      nGain.gain.linearRampToValueAtTime(0, tCrack + nDur);

      nSrc.connect(nHp);
      nHp.connect(nPresence);
      nPresence.connect(nGain);
      nGain.connect(voiceGain);
      nSrc.start(tCrack);
      nSrc.stop(tCrack + nDur + 0.002);
      stopNodes.push(nSrc);
      trackEnd(nSrc, tCrack + nDur + 0.002);

      const ripSrc = ctx.createBufferSource();
      ripSrc.buffer = this.whiteNoiseBuf;

      const ripFilter = ctx.createBiquadFilter();
      ripFilter.type = 'bandpass';
      ripFilter.Q.value = 0.55;
      ripFilter.frequency.setValueAtTime(3600 * ap.pitchFactor * jitter(0.05), tCrack);
      ripFilter.frequency.exponentialRampToValueAtTime(
        Math.max(400, 950 * ap.pitchFactor),
        tCrack + ap.airRipDur
      );

      const ripGain = ctx.createGain();
      ripGain.gain.setValueAtTime(0.0001, tCrack);
      ripGain.gain.linearRampToValueAtTime(ap.airRipPeak * jitter(0.05), tCrack + 0.001);
      ripGain.gain.exponentialRampToValueAtTime(0.0001, tCrack + ap.airRipDur);
      ripGain.gain.linearRampToValueAtTime(0, tCrack + ap.airRipDur + 0.004);

      ripSrc.connect(ripFilter);
      ripFilter.connect(ripGain);
      ripGain.connect(voiceGain);
      ripSrc.start(tCrack, Math.random() * 1.4, ap.airRipDur + 0.008);
      ripSrc.stop(tCrack + ap.airRipDur + 0.006);
      stopNodes.push(ripSrc);
      trackEnd(ripSrc, tCrack + ap.airRipDur + 0.006);
    }

    // Layer 2c: Muzzle Uncorking Shock Transient (fires on BOTH Supersonic & Subsonic!)
    if (ap.muzzleSnapPeak > 0 && this.whiteNoiseBuf) {
      const snapSrc = ctx.createBufferSource();
      snapSrc.buffer = this.whiteNoiseBuf;

      const snapHp = ctx.createBiquadFilter();
      snapHp.type = 'highpass';
      snapHp.frequency.value = 320 * ap.pitchFactor;
      snapHp.Q.value = 0.7;

      const snapLp = ctx.createBiquadFilter();
      snapLp.type = 'lowpass';
      snapLp.Q.value = 0.85;
      snapLp.frequency.setValueAtTime(ap.muzzleSnapStartHz * jitter(0.06), tFire);
      snapLp.frequency.exponentialRampToValueAtTime(
        Math.max(120, ap.muzzleSnapEndHz * jitter(0.05)),
        tFire + ap.muzzleSnapDur
      );

      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.0001, tFire);
      snapGain.gain.linearRampToValueAtTime(ap.muzzleSnapPeak * jitter(0.05), tFire + 0.0005);
      snapGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.muzzleSnapDur);
      snapGain.gain.linearRampToValueAtTime(0, tFire + ap.muzzleSnapDur + 0.004);

      snapSrc.connect(snapHp);
      snapHp.connect(snapLp);
      snapLp.connect(snapGain);
      snapGain.connect(voiceGain);
      snapSrc.start(tFire, Math.random() * 1.4, ap.muzzleSnapDur + 0.008);
      snapSrc.stop(tFire + ap.muzzleSnapDur + 0.006);
      stopNodes.push(snapSrc);
      trackEnd(snapSrc, tFire + ap.muzzleSnapDur + 0.006);
    }

    // Layer 2a: Chamber Blast Thump (pitch-swept oscillator, attenuated proportionally when suppressed)
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = weapon.isRotary ? 'sawtooth' : 'triangle';
    const startHz = weapon.thumpBaseHz * ap.pitchFactor * jitter(0.06);
    const endHz =
      (weapon.isShotgun ? 32 : weapon.isBlackPowder ? 28 : 42) * ap.pitchFactor * jitter(0.05);
    thumpOsc.frequency.setValueAtTime(startHz, tFire);
    thumpOsc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), tFire + ap.thumpDur);

    let thumpNode: AudioNode = thumpOsc;
    if (weapon.isRotary || ap.supp.mode !== 'none') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = ap.supp.mode !== 'none' ? 230 : 280;
      lp.Q.value = 0.8;
      thumpOsc.connect(lp);
      thumpNode = lp;
    }

    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, tFire);
    thumpGain.gain.linearRampToValueAtTime(ap.thumpPeak * jitter(0.05), tFire + 0.0022);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.thumpDur);
    thumpGain.gain.linearRampToValueAtTime(0, tFire + ap.thumpDur + 0.004);

    thumpNode.connect(thumpGain);
    thumpGain.connect(voiceGain);
    thumpOsc.start(tFire);
    thumpOsc.stop(tFire + ap.thumpDur + 0.006);
    stopNodes.push(thumpOsc);
    trackEnd(thumpOsc, tFire + ap.thumpDur + 0.006);

    // Layer 2b: Muzzle Blast Body & Outdoor Tail
    if (this.pinkNoiseBuf) {
      const tailSrc = ctx.createBufferSource();
      tailSrc.buffer = this.pinkNoiseBuf;

      const tailFilter = ctx.createBiquadFilter();
      tailFilter.type = 'lowpass';
      tailFilter.Q.value = 0.7;
      tailFilter.frequency.setValueAtTime(ap.tailStartHz * jitter(0.06), tFire);
      tailFilter.frequency.exponentialRampToValueAtTime(
        Math.max(80, ap.tailEndHz * jitter(0.05)),
        tFire + ap.tailDur
      );

      const tailGain = ctx.createGain();
      tailGain.gain.setValueAtTime(0.0001, tFire);
      tailGain.gain.linearRampToValueAtTime(ap.tailPeak * jitter(0.05), tFire + 0.0025);
      tailGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.tailDur);
      tailGain.gain.linearRampToValueAtTime(0, tFire + ap.tailDur + 0.004);

      tailSrc.connect(tailFilter);
      tailFilter.connect(tailGain);
      tailGain.connect(voiceGain);
      tailSrc.start(tFire, Math.random() * 1.4, ap.tailDur + 0.008);
      tailSrc.stop(tFire + ap.tailDur + 0.006);
      stopNodes.push(tailSrc);
      trackEnd(tailSrc, tFire + ap.tailDur + 0.006);
    }

    // Layer 3: Suppressor Baffle Gas Bleed (airy high-passed puff)
    if (ap.bleedPeak > 0 && this.pinkNoiseBuf) {
      const bleedSrc = ctx.createBufferSource();
      bleedSrc.buffer = this.pinkNoiseBuf;

      const bleedHp = ctx.createBiquadFilter();
      bleedHp.type = 'highpass';
      bleedHp.frequency.value = 1200 * ap.pitchFactor;
      bleedHp.Q.value = 0.7;

      const bleedBp = ctx.createBiquadFilter();
      bleedBp.type = 'bandpass';
      bleedBp.frequency.value = (1950 + 350 * (ap.supp.gasEscape / 0.28)) * ap.pitchFactor;
      bleedBp.Q.value = 1.05;

      const bleedGain = ctx.createGain();
      bleedGain.gain.setValueAtTime(0.0001, tFire + 0.002);
      bleedGain.gain.linearRampToValueAtTime(ap.bleedPeak * jitter(0.06), tFire + 0.005);
      bleedGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.bleedDur);
      bleedGain.gain.linearRampToValueAtTime(0, tFire + ap.bleedDur + 0.004);

      bleedSrc.connect(bleedHp);
      bleedHp.connect(bleedBp);
      bleedBp.connect(bleedGain);
      bleedGain.connect(voiceGain);
      bleedSrc.start(tFire + 0.002, Math.random() * 1.4, ap.bleedDur + 0.008);
      bleedSrc.stop(tFire + ap.bleedDur + 0.006);
      stopNodes.push(bleedSrc);
      trackEnd(bleedSrc, tFire + ap.bleedDur + 0.006);
    }

    // Layer 3b: Wet Wipe Ablative Vapor Steam Hiss
    if (ap.wetSteamPeak > 0 && this.whiteNoiseBuf) {
      const stmSrc = ctx.createBufferSource();
      stmSrc.buffer = this.whiteNoiseBuf;

      const stmBp = ctx.createBiquadFilter();
      stmBp.type = 'bandpass';
      stmBp.frequency.setValueAtTime(5200 * ap.pitchFactor, tFire);
      stmBp.frequency.exponentialRampToValueAtTime(
        2600 * ap.pitchFactor,
        tFire + ap.wetSteamDur
      );
      stmBp.Q.value = 0.85;

      const stmGain = ctx.createGain();
      stmGain.gain.setValueAtTime(0.0001, tFire + 0.003);
      stmGain.gain.linearRampToValueAtTime(ap.wetSteamPeak * jitter(0.05), tFire + 0.008);
      stmGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.wetSteamDur);
      stmGain.gain.linearRampToValueAtTime(0, tFire + ap.wetSteamDur + 0.004);

      stmSrc.connect(stmBp);
      stmBp.connect(stmGain);
      stmGain.connect(voiceGain);
      stmSrc.start(tFire + 0.003, Math.random() * 1.4, ap.wetSteamDur + 0.008);
      stmSrc.stop(tFire + ap.wetSteamDur + 0.006);
      stopNodes.push(stmSrc);
      trackEnd(stmSrc, tFire + ap.wetSteamDur + 0.006);
    }

    // Layer 4: Two-Phase Metallic Steel Bolt / Slide Cycle
    if (ap.mechRearPeak > 0) {
      if (weapon.isBoltAction) {
        this._triggerMetallicClack(
          ctx,
          tFire,
          ap.mechRearPeak * jitter(0.05),
          4900 * ap.pitchFactor * jitter(0.03),
          8200 * ap.pitchFactor * jitter(0.03),
          0.004,
          voiceGain,
          stopNodes,
          trackEnd
        );
        if (ap.boltCyclePeak > 0) {
          const cycleDt =
            Number.isFinite(params.cycleDurReal) && params.cycleDurReal > 0
              ? params.cycleDurReal
              : 60 / Math.max(0.1, Number(params.effectiveRpm) || 60);
          const tLift = tFire + Math.min(0.22, cycleDt * 0.28);
          const tLock = tFire + Math.min(0.46, cycleDt * 0.62);
          this._triggerMetallicClack(
            ctx,
            tLift,
            ap.boltCyclePeak * jitter(0.05),
            2950 * ap.pitchFactor * jitter(0.04),
            5800 * ap.pitchFactor * jitter(0.04),
            0.011,
            voiceGain,
            stopNodes,
            trackEnd
          );
          this._triggerMetallicClack(
            ctx,
            tLock,
            ap.boltCyclePeak * 0.85 * jitter(0.05),
            3500 * ap.pitchFactor * jitter(0.04),
            6700 * ap.pitchFactor * jitter(0.04),
            0.01,
            voiceGain,
            stopNodes,
            trackEnd
          );
        }
      } else {
        const isHyper = Boolean(params.isHyperburst);
        const isFinalHyper =
          isHyper &&
          (params.burstTotal || 0) > 1 &&
          (params.burstStep || 0) >= (params.burstTotal || 0);
        const mechDt =
          Number.isFinite(params.cycleDurReal) && params.cycleDurReal > 0
            ? params.cycleDurReal
            : 60 / Math.max(0.1, Number(params.effectiveRpm) || 800);
        const baseA =
          (weapon.actionType === 'rotary_caseless'
            ? 3300
            : weapon.actionType === 'pulley_hyperburst'
              ? 2850
              : weapon.canStyle === 'pistol'
                ? 3150
                : weapon.isShotgun
                  ? 1980
                  : 2650) * ap.pitchFactor;
        const baseB =
          (weapon.actionType === 'rotary_caseless'
            ? 6400
            : weapon.actionType === 'pulley_hyperburst'
              ? 5650
              : weapon.canStyle === 'pistol'
                ? 6200
                : weapon.isShotgun
                  ? 3850
                  : 5180) * ap.pitchFactor;
        const rearCap = isFinalHyper
          ? weapon.actionType === 'rotary_caseless'
            ? 0.024
            : 0.022
          : 0.015;
        const rearDelay = Math.min(rearCap, mechDt * 0.24);
        this._triggerMetallicClack(
          ctx,
          tFire + rearDelay,
          ap.mechRearPeak * jitter(0.06),
          baseA * jitter(0.04),
          baseB * jitter(0.04),
          isFinalHyper ? 0.011 : 0.009,
          voiceGain,
          stopNodes,
          trackEnd
        );

        if (ap.mechFwdPeak > 0) {
          const fwdCap = isFinalHyper
            ? weapon.actionType === 'rotary_caseless'
              ? 0.074
              : 0.064
            : 0.042;
          const fwdDelay = Math.min(fwdCap, mechDt * (isFinalHyper ? 0.6 : 0.58));
          this._triggerMetallicClack(
            ctx,
            tFire + fwdDelay,
            ap.mechFwdPeak * jitter(0.06),
            baseA * 1.22 * jitter(0.04),
            baseB * 1.22 * jitter(0.04),
            isFinalHyper ? 0.01 : 0.008,
            voiceGain,
            stopNodes,
            trackEnd
          );
        }
      }
    }

    // Layer 4b (M1 Garand): Signature 8th-shot en-bloc clip metallic PING!
    if (weapon.hasGarandPing) {
      this.garandShotCounter = (this.garandShotCounter || 0) + 1;
      if (this.garandShotCounter % 8 === 0 && ap.garandPingPeak > 0) {
        const tPing = tFire + 0.032;
        const pingPartials = [
          { freq: 3920 * ap.pitchFactor * jitter(0.015), amp: ap.garandPingPeak },
          { freq: 7380 * ap.pitchFactor * jitter(0.015), amp: ap.garandPingPeak * 0.45 }
        ];
        for (let gp = 0; gp < pingPartials.length; gp++) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = pingPartials[gp].freq;
          const pGain = ctx.createGain();
          pGain.gain.setValueAtTime(0.0001, tPing);
          pGain.gain.linearRampToValueAtTime(pingPartials[gp].amp, tPing + 0.002);
          pGain.gain.exponentialRampToValueAtTime(0.0001, tPing + 0.42);
          pGain.gain.linearRampToValueAtTime(0, tPing + 0.425);
          osc.connect(pGain);
          pGain.connect(voiceGain);
          osc.start(tPing);
          osc.stop(tPing + 0.428);
          stopNodes.push(osc);
          trackEnd(osc, tPing + 0.428);
        }
      }
    }

    if (longestSource !== null) {
      const doneSrc: AudioScheduledSourceNode = longestSource;
      doneSrc.onended = () => {
        for (let i = 0; i < nodesToDisconnect.length; i++) {
          try {
            nodesToDisconnect[i].disconnect();
          } catch {
            // already disconnected
          }
        }
      };
    }

    this.activeVoices.push({
      voiceGain,
      stopNodes,
      endTime: voiceEndTime
    });
  }

  _triggerMetallicClack(
    ctx: AudioContext,
    tStart: number,
    peak: number,
    freqA: number,
    freqB: number,
    durSec: number,
    voiceGain: GainNode,
    stopNodes: AudioScheduledSourceNode[],
    trackEnd: (src: AudioScheduledSourceNode, endTime: number) => void
  ): void {
    if (!this.whiteNoiseBuf) return;

    // 1. High-passed steel impact snap (>= 2400 Hz)
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = this.whiteNoiseBuf;

    const snapHp = ctx.createBiquadFilter();
    snapHp.type = 'highpass';
    snapHp.frequency.value = 2400;
    snapHp.Q.value = 0.7;

    const snapPeak = ctx.createBiquadFilter();
    snapPeak.type = 'peaking';
    snapPeak.frequency.value = freqB;
    snapPeak.Q.value = 2.2;
    snapPeak.gain.value = 5.0;

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.0001, tStart);
    snapGain.gain.linearRampToValueAtTime(peak, tStart + 0.0007);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, tStart + durSec);
    snapGain.gain.linearRampToValueAtTime(0, tStart + durSec + 0.003);

    snapSrc.connect(snapHp);
    snapHp.connect(snapPeak);
    snapPeak.connect(snapGain);
    snapGain.connect(voiceGain);
    snapSrc.start(tStart, Math.random() * 1.4, durSec + 0.005);
    snapSrc.stop(tStart + durSec + 0.004);
    stopNodes.push(snapSrc);
    trackEnd(snapSrc, tStart + durSec + 0.004);

    // 2. Dual inharmonic steel ring modes (triangle partials)
    const modes = [freqA, freqB];
    const ringEnd = tStart + durSec * 1.1;
    for (let i = 0; i < modes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = modes[i];

      const oGain = ctx.createGain();
      oGain.gain.setValueAtTime(0.0001, tStart);
      oGain.gain.linearRampToValueAtTime(peak * (i === 0 ? 0.36 : 0.24), tStart + 0.0006);
      oGain.gain.exponentialRampToValueAtTime(0.0001, ringEnd);
      oGain.gain.linearRampToValueAtTime(0, ringEnd + 0.003);

      osc.connect(oGain);
      oGain.connect(voiceGain);
      osc.start(tStart);
      osc.stop(ringEnd + 0.004);
      stopNodes.push(osc);
      trackEnd(osc, ringEnd + 0.004);
    }
  }

  playRechamberSound(weapon: { canStyle: string; isShotgun: boolean; isFlintlock: boolean; isRevolver: boolean }): void {
    if (!weapon || this.muted) return;
    const ctx = this.ensureStarted();
    if (!ctx || !this.voiceMixBus || !this.whiteNoiseBuf) return;

    const t0 = ctx.currentTime + 0.01;
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0.26;
    voiceGain.connect(this.voiceMixBus);
    const stopNodes: AudioScheduledSourceNode[] = [];
    let voiceEnd = t0 + 0.35;
    let longestSrc: AudioScheduledSourceNode | null = null;
    const trackEnd = (src: AudioScheduledSourceNode, endTime: number): void => {
      if (!longestSrc || endTime > voiceEnd) {
        voiceEnd = endTime;
        longestSrc = src;
      }
    };

    if (weapon.isFlintlock) {
      this._triggerMetallicClack(ctx, t0 + 0.08, 0.14, 1800, 3100, 0.012, voiceGain, stopNodes, trackEnd);
      this._triggerMetallicClack(ctx, t0 + 0.24, 0.18, 2100, 3500, 0.014, voiceGain, stopNodes, trackEnd);
    } else if (weapon.isRevolver) {
      this._triggerMetallicClack(ctx, t0 + 0.03, 0.18, 3600, 6800, 0.008, voiceGain, stopNodes, trackEnd);
      this._triggerMetallicClack(ctx, t0 + 0.15, 0.22, 3100, 5900, 0.01, voiceGain, stopNodes, trackEnd);
      this._triggerMetallicClack(ctx, t0 + 0.29, 0.2, 3900, 7200, 0.009, voiceGain, stopNodes, trackEnd);
    } else {
      const baseA = weapon.canStyle === 'pistol' ? 3200 : weapon.isShotgun ? 2100 : 2750;
      const baseB = weapon.canStyle === 'pistol' ? 6300 : weapon.isShotgun ? 4100 : 5400;
      this._triggerMetallicClack(ctx, t0 + 0.03, 0.24, baseA, baseB, 0.011, voiceGain, stopNodes, trackEnd);
      this._triggerMetallicClack(
        ctx,
        t0 + 0.24,
        0.21,
        baseA * 1.18,
        baseB * 1.15,
        0.01,
        voiceGain,
        stopNodes,
        trackEnd
      );
    }

    if (longestSrc !== null) {
      const doneSrc: AudioScheduledSourceNode = longestSrc;
      doneSrc.onended = () => {
        try {
          voiceGain.disconnect();
        } catch {
          // ignore
        }
      };
    }
    this.activeVoices.push({
      voiceGain,
      stopNodes,
      endTime: voiceEnd
    });
  }

  sampleOutputMonitor(dt: number): OutputMonitorSample {
    if (!this.analyser || !this.timeDomainData) {
      return { waveform: null, peakLinear: 0, peakDb: -Infinity, clipped: false };
    }
    this.analyser.getFloatTimeDomainData(this.timeDomainData);
    let peak = 0;
    for (let i = 0; i < this.timeDomainData.length; i++) {
      const a = Math.abs(this.timeDomainData[i]);
      if (a > peak) peak = a;
    }

    if (peak >= this.lastPeakLinear) {
      this.lastPeakLinear = peak;
    } else {
      this.lastPeakLinear = Math.max(peak, this.lastPeakLinear * Math.exp(-dt * 8.5));
    }

    const db = this.lastPeakLinear > 0.00003 ? 20 * Math.log10(this.lastPeakLinear) : -Infinity;
    this.lastPeakDb = db;

    if (peak >= 0.995) {
      this.clipHoldTimer = 1.2;
    } else if (this.clipHoldTimer > 0) {
      this.clipHoldTimer = Math.max(0, this.clipHoldTimer - dt);
    }

    return {
      waveform: this.timeDomainData,
      peakLinear: this.lastPeakLinear,
      peakDb: db,
      clipped: this.clipHoldTimer > 0
    };
  }
}
