import type { BallisticsAudioEngine } from '$lib/audio/audioEngine.js';
import type {
  ActiveCycleKinematics,
  BallisticsSolution,
  Point2D,
  SuppressionMetrics,
  SuppressorMode,
  WeaponId,
  WeaponSpec
} from '$lib/generated/index.js';
import type { ThemePalette } from '$lib/theme/palette.js';
import { getThemePalette } from '$lib/theme/palette.js';
import type {
  BarrelPose,
  BlastWave,
  BulletVisual,
  CasingVisual,
  GasParticle,
  MuzzleJet,
  OutputMonitorSample,
  QueuedShotEvent,
  SimStateSnapshot,
  SuppressorChamberState,
  VisualizerGeometry,
  WadVisual
} from '$lib/render/types.js';
import {
  clampWipeIntegrity,
  computeBallistics,
  computeFloatingCarriageFrac,
  computeSuppressionMetrics,
  getGunScaleForRange,
  getSimConstants,
  getWeaponById,
  resolveActiveCycle,
  resolveSuppressorMode,
  transformMuzzlePoint
} from '$lib/wasm/engine.js';

export class BallisticsVisualizer {
  canvas: HTMLCanvasElement;
  ctx2d: CanvasRenderingContext2D | null;
  audio: BallisticsAudioEngine;
  getState: () => SimStateSnapshot;
  palette: ThemePalette;

  width = 760;
  height = 360;
  dpr = 1;

  bullets: BulletVisual[] = [];
  wads: WadVisual[] = [];
  casings: CasingVisual[] = [];
  gasParticles: GasParticle[] = [];
  blastWaves: BlastWave[] = [];
  muzzleJets: MuzzleJet[] = [];

  chambers: SuppressorChamberState[] = [];
  wipeFlex = 0;
  wipeFlexVel = 0;

  recoilX = 0;
  recoilVelX = 0;
  climbAngle = 0;
  climbVel = 0;
  boltOffset = 0;
  cycleProg = 0;
  carriageFrac = 0;
  activeCycle: ActiveCycleKinematics | null = null;
  hammerCock = 0;
  barrelHeat = 0;
  canHeat = 0;
  barrelSpinAngle = 0;
  barrelSpinSpeed = 0;
  beltJitter = 0;

  lastAudioTime = 0;
  lastRafMs = performance.now();
  pendingShots: QueuedShotEvent[] = [];
  shotsFired = 0;

  private _resizeObserver: ResizeObserver | null = null;
  private _resizeHandler: (() => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    audioEngine: BallisticsAudioEngine,
    getState: () => SimStateSnapshot
  ) {
    this.canvas = canvas;
    this.ctx2d = canvas.getContext('2d');
    this.audio = audioEngine;
    this.getState = getState;
    this.palette = getThemePalette();
    this.dpr = (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;
    for (let i = 0; i < 6; i++) {
      this.chambers.push({ pressure: 0, temp: 0, swirl: 0 });
    }
    this._setupResize();
  }

  destroy(): void {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._resizeHandler && typeof window !== 'undefined') {
      window.removeEventListener('resize', this._resizeHandler);
      this._resizeHandler = null;
    }
  }

    _setupResize(): void {
      const measure = (): void => {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        this.width = rect.width;
        this.height = rect.height;
        this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
        this.canvas.width = Math.round(this.width * this.dpr);
        this.canvas.height = Math.round(this.height * this.dpr);
        this.draw(0);
      };

      if (typeof ResizeObserver === 'function') {
        this._resizeObserver = new ResizeObserver(measure);
        this._resizeObserver.observe(this.canvas);
      }
      this._resizeHandler = measure;
      window.addEventListener('resize', measure);
      measure();
    }

  refreshTheme(): void {
      this.palette = getThemePalette();
    }

  enqueueShot(ev: QueuedShotEvent): void {
      this.pendingShots.push(ev);
    }

  triggerRechamberEffect(weapon: WeaponSpec, prevBall: BallisticsSolution | null, st: SimStateSnapshot | null): void {
      if (!weapon || weapon.ejectStyle === 'none' || weapon.isRevolver || weapon.isFlintlock || weapon.isCaseless) {
        return;
      }
      const suppMode = resolveSuppressorMode(weapon.id, st ? st.suppressorMode : 'none', st ? st.ammoTypeId : null);
      const rangeMeters = (st && st.rangeMeters) || 50;
      const geom = this._getGeometry(weapon, suppMode, rangeMeters);
      const s = geom.s;
      const pivot = this._getPivot(weapon, geom);
      const ejectRawX = weapon.ejectDown ? (geom.barrelTipX - 66 * s) : (geom.barrelTipX - (weapon.canStyle === 'pistol' ? 42 : 76) * s);
      const ejectRawY = weapon.ejectDown ? (geom.boreY + 26 * s) : (geom.boreY - 2 * s);
      const ejectPos = transformMuzzlePoint(ejectRawX, ejectRawY, pivot.x, pivot.y, this.recoilX, this.climbAngle);
      if (this.casings.length >= 70) this.casings.shift();
      this.casings.push({
        x: ejectPos.x,
        y: ejectPos.y,
        vx: weapon.ejectDown ? (-14 + (Math.random() - 0.5) * 14) : (-32 - Math.random() * 24),
        vy: weapon.ejectDown ? (78 + Math.random() * 25) : (-105 - Math.random() * 35),
        angle: (Math.random() - 0.5) * 0.4,
        spin: (Math.random() > 0.5 ? 1 : -1) * (8 + Math.random() * 8),
        style: weapon.ejectStyle,
        ammoVis: prevBall && prevBall.visual ? prevBall.visual : null,
        isLiveEject: true,
        life: 1.0,
        maxLife: 0.95
      });
    }

  clearPending(): void {
      this.pendingShots.length = 0;
    }

  resetRecoil(): void {
      this.recoilX = 0;
      this.recoilVelX = 0;
      this.climbAngle = 0;
      this.climbVel = 0;
      this.boltOffset = 0;
      this.cycleProg = 0;
      this.carriageFrac = 0;
      this.activeCycle = null;
      this.hammerCock = 0;
      this.beltJitter = 0;
    }

  resetStats(): void {
      this.shotsFired = 0;
      this.bullets.length = 0;
      this.wads.length = 0;
      this.casings.length = 0;
      this.gasParticles.length = 0;
      this.blastWaves.length = 0;
      this.muzzleJets.length = 0;
      this.barrelHeat = 0;
      this.canHeat = 0;
      this.resetRecoil();
      for (let i = 0; i < this.chambers.length; i++) {
        this.chambers[i].pressure = 0;
        this.chambers[i].temp = 0;
        this.chambers[i].swirl = 0;
      }
    }

  _getPivot(weapon: WeaponSpec, geom: VisualizerGeometry): Point2D {
      const offset = (weapon.canStyle === 'pistol' || weapon.canStyle === 'welrod' || weapon.isRevolver)
        ? 60
        : (weapon.id === 'famas' || weapon.id === 'g11' || weapon.id === 'p90' || weapon.id === 'uzi')
          ? 102
          : 132;
      return {
        x: geom.barrelTipX - offset * geom.s,
        y: geom.centerY + 6 * geom.s
      };
    }

  _getBarrelPose(weapon: WeaponSpec, geom: VisualizerGeometry): BarrelPose {
      const prog = this.cycleProg || 0;
      const act = weapon.actionType;
      const s = geom.s;
      const unlock = prog <= 0 ? 0 : prog < 0.14 ? (prog / 0.14) : prog < 0.56 ? 1 : Math.max(0, 1 - (prog - 0.56) / 0.44);
      if (act === 'short_recoil_tilt') {
        const ps = s * 1.16;
        const shiftX = -unlock * 3.8 * ps;
        return {
          shiftX: shiftX,
          tiltRad: -unlock * 0.088,
          pivotX: geom.barrelTipX - 12 * ps + shiftX,
          pivotY: geom.boreY,
          hasNielsen: true
        };
      }
      if (act === 'toggle_lock') {
        const ps = s * 1.16;
        return {
          shiftX: -unlock * 5.0 * ps,
          tiltRad: 0,
          pivotX: geom.barrelTipX,
          pivotY: geom.boreY,
          hasNielsen: false
        };
      }
      if (
        act === 'browning_short_recoil' ||
        act === 'short_recoil_rotary_mag' ||
        act === 'short_recoil_rotary_mg' ||
        act === 'roller_locked_recoil' ||
        act === 'maxim_toggle_recoil'
      ) {
        return {
          shiftX: -unlock * 7.0 * s,
          tiltRad: 0,
          pivotX: geom.barrelTipX,
          pivotY: geom.boreY,
          hasNielsen: false
        };
      }
      if (act === 'rotary_caseless' || act === 'pulley_hyperburst') {
        const cf = Number.isFinite(this.carriageFrac) ? this.carriageFrac : (this.boltOffset || 0);
        const rawShift = -cf * 12.5 * s;
        return {
          shiftX: Math.abs(rawShift) < 1e-9 ? 0 : rawShift,
          tiltRad: 0,
          pivotX: geom.barrelTipX,
          pivotY: geom.boreY,
          hasNielsen: false
        };
      }
      if (act === 'long_recoil_shotgun' || act === 'long_recoil_rifle') {
        const longBbl = prog <= 0.10 ? 0 : prog < 0.46 ? (prog - 0.10) / 0.36 : prog < 0.66 ? 1 - (prog - 0.46) / 0.20 : 0;
        return {
          shiftX: -longBbl * 20 * s,
          tiltRad: 0,
          pivotX: geom.barrelTipX,
          pivotY: geom.boreY,
          hasNielsen: false
        };
      }
      return {
        shiftX: 0,
        tiltRad: 0,
        pivotX: geom.barrelTipX,
        pivotY: geom.boreY,
        hasNielsen: false
      };
    }

  _getGeometry(weapon: WeaponSpec, suppMode: SuppressorMode, rangeMeters: number): VisualizerGeometry {
      const w = this.width;
      const h = this.height;
      const rm = getSimConstants().rangeScales.indexOf(rangeMeters) >= 0 ? rangeMeters : 50;
      const s = getGunScaleForRange(rm, w);
      const minBarrelTipX = Math.ceil(196 * s + 10);
      const targetFraction = rm === 5 ? 0.27 : (rm === 300 ? 0.14 : 0.19);
      const barrelTipX = Math.round(Math.max(minBarrelTipX, Math.min(280, w * targetFraction)));
      const centerY = Math.round(h * (w < 480 ? 0.62 : 0.54));
      const boreY = centerY - 12 * s;

      let canLen = 0;
      let canRad = 9 * s;
      if (suppMode !== 'none' && weapon.canSuppress) {
        if (weapon.canStyle === 'welrod') {
          canLen = 96 * s;
          canRad = 7.8 * s;
        } else if (weapon.canStyle === 'heavy50') {
          canLen = 104 * s;
          canRad = 12.2 * s;
        } else if (weapon.canStyle === 'pistol') {
          canLen = 78 * s;
          canRad = 8.5 * s;
        } else if (weapon.canStyle === 'shotgun') {
          canLen = 96 * s;
          canRad = 13.5 * s;
        } else if (weapon.canStyle === 'pbs1') {
          canLen = 88 * s;
          canRad = 11 * s;
        } else {
          canLen = 84 * s;
          canRad = 9.5 * s;
        }
      }

      const canExitX = barrelTipX + canLen;
      const chamberWidth = canLen > 0 ? canLen / 6 : 0;
      const chamberXs = [];
      for (let k = 0; k < 6; k++) {
        chamberXs.push(barrelTipX + (k + 0.5) * chamberWidth);
      }

      const pxPerMeter = Math.max(1.2, (w - canExitX - 24) / rm);
      const vertPxPerMeter = rm === 300 ? pxPerMeter * 5 : pxPerMeter;
      const canPxPerMeter = canLen > 0 ? canLen / 0.20 : pxPerMeter;

      return {
        s: s,
        barrelTipX: barrelTipX,
        canLen: canLen,
        canRad: canRad,
        canExitX: canExitX,
        centerY: centerY,
        boreY: boreY,
        chamberWidth: chamberWidth,
        chamberXs: chamberXs,
        rangeMeters: rm,
        pxPerMeter: pxPerMeter,
        vertPxPerMeter: vertPxPerMeter,
        canPxPerMeter: canPxPerMeter
      };
    }

  _emitMuzzleExitEffects(weapon: WeaponSpec, supp: SuppressionMetrics, ball: BallisticsSolution, exitX: number, exitY: number, geom: VisualizerGeometry, simAge: number, timeScale: number, boreAngle: number, canOxygen: number): void {
      const s = geom.s;
      const bAng = Number.isFinite(boreAngle) ? boreAngle : 0;
      const ts = Math.max(0.002, Number(timeScale) || 1);
      const tsPower = Math.pow(ts, 0.75);
      const tsBoost = 1 / tsPower;
      const subChargeFactor = ball.isSupersonic
        ? 1.0
        : (weapon.canStyle === 'pistol' || weapon.canStyle === 'smg' || weapon.canStyle === 'welrod' ? 0.88 : weapon.isShotgun ? 0.84 : 0.74);
      const o2 = Math.min(1, Math.max(0, Number(canOxygen) || 0));
      const wetFrac = supp.wetFrac || 0;
      const frpVisualBoost = supp.mode !== 'none' ? (1.0 + 0.9 * o2 * (1 - 0.85 * wetFrac)) : 1.0;
      const jetStrength = weapon.gasPressure * subChargeFactor * supp.gasEscape * frpVisualBoost * (1 - 0.55 * wetFrac);

      // 1. Precursor bore air puff
      if (this.gasParticles.length < 180) {
        const pSpeed = 240 * (0.5 + 0.5 * supp.gasEscape) * tsBoost;
        const pCos = Math.cos(bAng);
        const pSin = Math.sin(bAng);
        this.gasParticles.push({
          x: exitX + pCos * (10 + pSpeed * simAge * 0.25),
          y: exitY + pSin * (10 + pSpeed * simAge * 0.25),
          vx: pCos * pSpeed,
          vy: pSin * pSpeed + (Math.random() - 0.5) * 20 * tsBoost,
          r: 5 * s,
          grow: 32 * s * tsBoost,
          heat: 0.15,
          alpha: 0.25,
          life: 1.0,
          maxLife: Math.max(0.003, 0.24 * tsPower),
          dragRate: 3.4 * tsBoost,
          precursor: true
        });
      }

      // 2. Mach-1 Expanding Blast Wave (exact 343 m/s on the range ruler)
      if (this.blastWaves.length >= 24) this.blastWaves.shift();
      const cVisual = getSimConstants().speedOfSound * geom.pxPerMeter;
      const maxRadius = this.width * 0.78;
      const startRadius = Math.max(2, cVisual * simAge);
      this.blastWaves.push({
        x: exitX,
        y: exitY,
        r: startRadius,
        speed: cVisual,
        maxRadius: maxRadius,
        intensity: Math.min(1, 0.2 + 0.8 * jetStrength),
        life: Math.max(0, 1 - startRadius / maxRadius)
      });

      // 3. Underexpanded Supersonic Muzzle Jet & Shock Diamonds (also captures Subsonic flash & FRP flash)
      const jetMaxLife = Math.max(0.0025, 0.036 * tsPower);
      if (simAge < jetMaxLife * 1.4 && jetStrength > 0.04) {
        if (this.muzzleJets.length >= 10) this.muzzleJets.shift();
        this.muzzleJets.push({
          x: exitX,
          y: exitY,
          strength: jetStrength,
          hasBrake: weapon.hasBrake && supp.mode === 'none',
          rot: bAng + (Math.random() - 0.5) * 0.1,
          life: 1.0,
          maxLife: jetMaxLife
        });
      }

      // 4. Turbulent Propellant Gas Plume (jet + vortex mushroom + black-powder smoke + wet ablative steam)
      const isBlackPowder = Boolean(weapon.isBlackPowder);
      const isWet = wetFrac > 0.05;
      const puffCount = isBlackPowder ? 18 : isWet ? 7 : (supp.mode === 'none' ? 8 : supp.mode === 'baffles' ? 4 : 2);
      for (let i = 0; i < puffCount; i++) {
        if (this.gasParticles.length >= 180) this.gasParticles.shift();
        const isBrakeVent = weapon.hasBrake && supp.mode === 'none' && i < 2;
        const steamPuff = isWet && i >= 1;
        const angle = bAng + (isBrakeVent
          ? (i === 0 ? -1.15 : 1.15) + (Math.random() - 0.5) * 0.25
          : (Math.random() - 0.5) * (isBlackPowder ? 0.72 : steamPuff ? 0.45 : supp.mode === 'none' ? 0.55 : 0.28));
        const speed = isBlackPowder
          ? (95 + Math.random() * 210) * tsBoost
          : steamPuff
            ? (55 + Math.random() * 115) * tsBoost
            : (160 + Math.random() * 280) * (0.45 + 0.75 * jetStrength) * tsBoost;
        const baseLife = isBlackPowder
          ? (0.62 + Math.random() * 0.55)
          : steamPuff
            ? (0.46 + Math.random() * 0.35)
            : (0.28 + Math.random() * 0.32) * (0.65 + 0.35 * supp.gasEscape);
        this.gasParticles.push({
          x: exitX + (isBrakeVent ? -5 * s * Math.cos(bAng) : 2 * Math.cos(bAng)) + Math.cos(angle) * speed * simAge * 0.35,
          y: exitY + (isBrakeVent ? -5 * s * Math.sin(bAng) : 2 * Math.sin(bAng)) + Math.sin(angle) * speed * simAge * 0.35,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (isBlackPowder || steamPuff ? 16 : 8) * tsBoost,
          r: (isBlackPowder ? 7.5 + Math.random() * 7 : steamPuff ? (3.5 + Math.random() * 4.2) : (4 + Math.random() * 5) * (0.55 + 0.45 * supp.gasEscape)) * s,
          grow: (isBlackPowder ? 40 + Math.random() * 28 : steamPuff ? (22 + Math.random() * 18) : (26 + Math.random() * 24) * (0.6 + 0.4 * supp.gasEscape)) * s * tsBoost,
          heat: isBlackPowder ? (i < 4 ? 0.55 : 0.08) : steamPuff ? 0 : (supp.mode === 'none' ? 0.95 : 0.45),
          alpha: isBlackPowder ? 0.85 : steamPuff ? (0.42 + 0.25 * wetFrac) : (supp.mode === 'none' ? 0.72 : 0.48),
          isSmoke: isBlackPowder && i >= 3,
          isSteam: steamPuff,
          life: 1.0,
          maxLife: Math.max(0.004, baseLife * tsPower),
          dragRate: (isBlackPowder || steamPuff ? 2.6 : 3.4) * tsBoost,
          precursor: false
        });
      }
    }

  _spawnVisualShot(ev: QueuedShotEvent, ageSec: number): void {
      const weapon = getWeaponById(ev.weaponId ?? 'm4a1');
      const supp = computeSuppressionMetrics(weapon.id, ev.suppressorMode, ev.wipeIntegrity, ev.wipeWetMode, ev.wetFluid, ev.ammoTypeId || ev.shotgunPayload);
      const rangeMeters = ev.rangeMeters || this.getState().rangeMeters || 50;
      const ball = computeBallistics(weapon.id, ev.ammoMode, ev.ammoTypeId || ev.shotgunPayload, rangeMeters);
      const geom = this._getGeometry(weapon, supp.mode, rangeMeters);
      const s = geom.s;
      const timeScale = ev.timeScale || 1;
      const simAge = ageSec * timeScale;

      this.shotsFired++;

      // Capture pre-shot barrel pose BEFORE applying this shot's recoil impulse
      const launchClimb = this.climbAngle;
      const launchRecoilX = this.recoilX;
      const pivot = this._getPivot(weapon, geom);
      const crown = transformMuzzlePoint(geom.barrelTipX, geom.boreY, pivot.x, pivot.y, launchRecoilX, launchClimb);
      const canExit = transformMuzzlePoint(geom.canExitX, geom.boreY, pivot.x, pivot.y, launchRecoilX, launchClimb);
      const boreAngle = -launchClimb;

      // Recoil & mechanical action kinematics
      const suppRecoilScale = (supp.mode !== 'none' ? 0.88 : 1.0) * (ball.recoilMult || 1.0);
      if (ev.isHyperburst && ev.burstTotal > 1) {
        if (ev.burstStep < ev.burstTotal) {
          this.recoilVelX -= weapon.recoilImpulse * 28 * 0.22 * suppRecoilScale;
          this.climbVel += weapon.climbImpulse * 16 * 0.08 * suppRecoilScale;
        } else {
          const pulseScale = ev.burstTotal >= 3 ? 1.75 : 1.50;
          this.recoilVelX -= weapon.recoilImpulse * 28 * pulseScale * suppRecoilScale;
          this.climbVel += weapon.climbImpulse * 16 * pulseScale * suppRecoilScale;
        }
      } else {
        const rpmDamp = ev.effectiveRpm > 1200 ? Math.max(0.28, 1200 / ev.effectiveRpm) : 1.0;
        this.recoilVelX -= weapon.recoilImpulse * 28 * rpmDamp * suppRecoilScale;
        this.climbVel += weapon.climbImpulse * 16 * rpmDamp * suppRecoilScale;
      }
      this.boltOffset = weapon.isFlintlock ? 0 : 0.05;
      if (weapon.id === 'm1911' || weapon.isFlintlock || weapon.id === 'sharps' || weapon.id === 'win1894') {
        this.hammerCock = 1.0;
      }
      if (weapon.id === 'mg42' || weapon.isBeltFed) this.beltJitter = 1.0;

      this.barrelHeat = Math.min(1.0, this.barrelHeat + 0.042 * weapon.gasPressure);
      if (supp.mode !== 'none') {
        this.canHeat = Math.min(1.0, this.canHeat + 0.055 * weapon.gasPressure);
      }
      if (weapon.isRotary) {
        this.barrelSpinSpeed = Math.max(this.barrelSpinSpeed, Math.min(55, (ev.rpm / 60) * 1.1));
      }

      const tsPower = Math.pow(Math.max(0.002, timeScale), 0.75);
      const tsBoost = 1 / tsPower;
      if (weapon.hasWaterJacket && this.barrelHeat > 0.22 && ageSec < 0.06) {
        const condPt = transformMuzzlePoint(geom.barrelTipX - 38 * s, geom.boreY - 12 * s, pivot.x, pivot.y, launchRecoilX, launchClimb);
        for (let stIdx = 0; stIdx < 2; stIdx++) {
          if (this.gasParticles.length >= 180) this.gasParticles.shift();
          this.gasParticles.push({
            x: condPt.x + (Math.random() - 0.5) * 4 * s,
            y: condPt.y - 2 * s,
            vx: (-12 + (Math.random() - 0.5) * 18) * tsBoost,
            vy: (-38 - Math.random() * 34) * tsBoost,
            r: (3.2 + Math.random() * 2.5) * s,
            grow: 18 * s * tsBoost,
            heat: 0,
            alpha: 0.45 * this.barrelHeat,
            isSteam: true,
            life: 1.0,
            maxLife: Math.max(0.004, 0.58 * tsPower),
            dragRate: 2.2 * tsBoost,
            precursor: false
          });
        }
      }

      // Ejection-port brass/hull & backpressure puff (transformed by gun recoil pose)
      const ejectRawX = weapon.ejectDown ? (geom.barrelTipX - 66 * s) : (geom.barrelTipX - (weapon.canStyle === 'pistol' ? 42 : weapon.isFlintlock ? 96 : 76) * s);
      const ejectRawY = weapon.ejectDown ? (geom.boreY + 26 * s) : (geom.boreY + (weapon.isFlintlock ? 2 : -2) * s);
      const ejectPos = transformMuzzlePoint(ejectRawX, ejectRawY, pivot.x, pivot.y, launchRecoilX, launchClimb);
      if (ageSec < 0.06) {
        if (weapon.hasCylinderGap) {
          const gapPos = transformMuzzlePoint(geom.barrelTipX - 42 * s, geom.boreY, pivot.x, pivot.y, launchRecoilX, launchClimb);
          for (let gp = 0; gp < 4; gp++) {
            if (this.gasParticles.length >= 180) this.gasParticles.shift();
            const signY = gp % 2 === 0 ? -1 : 1;
            this.gasParticles.push({
              x: gapPos.x + (Math.random() - 0.5) * 3 * s,
              y: gapPos.y + signY * 3 * s,
              vx: (-14 + (Math.random() - 0.5) * 28) * tsBoost,
              vy: signY * (75 + Math.random() * 55) * tsBoost,
              r: 3.0 * s,
              grow: 20 * s * tsBoost,
              heat: 0.78,
              alpha: 0.72,
              life: 1.0,
              maxLife: Math.max(0.003, 0.18 * tsPower),
              dragRate: 4.5 * tsBoost,
              precursor: false
            });
          }
        }
        if (weapon.ejectStyle !== 'none') {
          if (this.casings.length >= 70) this.casings.shift();
          const cVx = weapon.ejectDown ? (-18 + (Math.random() - 0.5) * 26) : (-52 - Math.random() * 58);
          const cVy = weapon.ejectDown ? (95 + Math.random() * 45) : (-145 - Math.random() * 65);
          this.casings.push({
            x: ejectPos.x + cVx * simAge,
            y: ejectPos.y + cVy * simAge,
            vx: cVx,
            vy: cVy,
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() > 0.5 ? 1 : -1) * (12 + Math.random() * 14),
            style: weapon.ejectStyle,
            ammoVis: ball.visual,
            isLiveEject: false,
            life: 1.0,
            maxLife: 0.95
          });
        }

        // Ejection-port blowback gas (or flintlock priming-pan puff)
        const blowbackCount = weapon.isFlintlock ? 4 : (supp.mode !== 'none' ? 3 : 1);
        for (let i = 0; i < blowbackCount; i++) {
          if (this.gasParticles.length >= 180) this.gasParticles.shift();
          this.gasParticles.push({
            x: ejectPos.x + (Math.random() - 0.5) * 4,
            y: ejectPos.y,
            vx: (-25 - Math.random() * 45) * tsBoost,
            vy: (-35 - Math.random() * 45) * tsBoost,
            r: 2.8 * s,
            grow: 18 * s * tsBoost,
            heat: 0.2,
            alpha: supp.mode !== 'none' ? 0.5 : 0.25,
            life: 1.0,
            maxLife: Math.max(0.004, 0.32 * tsPower),
            dragRate: 3.4 * tsBoost,
            precursor: false
          });
        }
      }

      // Spawn projectiles from transformed barrel crown aligned along boreAngle
      const isSuppressed = supp.mode !== 'none';
      const pk = ball.payloadKind;
      const isShotSwarm = weapon.isShotgun && (pk === 'buckshot' || pk === 'birdshot' || pk === 'flechette');

      if (isShotSwarm) {
        const count = pk === 'birdshot' ? 16 : pk === 'flechette' ? 10 : 9;
        const spreadHalf = pk === 'birdshot'
          ? (isSuppressed ? 0.038 : 0.052)
          : pk === 'flechette'
            ? (isSuppressed ? 0.011 : 0.015)
            : (isSuppressed ? 0.021 : 0.028);
        for (let p = 0; p < count; p++) {
          if (this.bullets.length >= 220) this.bullets.shift();
          const ang = boreAngle + ((p - (count - 1) * 0.5) / Math.max(1, (count - 1) * 0.5)) * spreadHalf + (Math.random() - 0.5) * 0.008;
          const vInit = ball.velMs * (0.97 + Math.random() * 0.06);
          const b = {
            x: crown.x,
            y: crown.y,
            canOriginX: crown.x,
            canOriginY: crown.y,
            canDistPx: 0,
            canLenPx: geom.canLen,
            launchX: canExit.x,
            launchY: canExit.y,
            boreAngle: boreAngle,
            velMs: Math.cos(ang) * vInit,
            vyMs: Math.sin(ang) * vInit,
            vx: Math.cos(ang) * vInit * geom.pxPerMeter,
            vy: Math.sin(ang) * vInit * geom.vertPxPerMeter,
            distM: 0,
            dropM: 0,
            kDrag: ball.kDrag,
            mach: ball.mach,
            isSupersonic: ball.isSupersonic,
            machAngleRad: ball.machAngleRad ?? null,
            yaw: (Math.random() - 0.5) * 0.02,
            yawVel: 0,
            spinPhase: Math.random() * Math.PI * 2,
            isPellet: pk !== 'flechette',
            isBirdshot: pk === 'birdshot',
            isFlechette: pk === 'flechette',
            isSlug: false,
            heavy: false,
            len: pk === 'flechette' ? 18 : 10,
            frameTrailPx: 0,
            nextChamberIdx: isSuppressed ? 0 : 6,
            passedWipes: false,
            exitedCan: !isSuppressed,
            weapon: weapon,
            supp: supp,
            ball: ball,
            canOxygen: Number.isFinite(ev.canOxygen) ? ev.canOxygen : 0,
            timeScale: timeScale
          };
          this._stepBulletKinematics(b, geom, simAge, isSuppressed, p === 0);
          this.bullets.push(b);
        }

        // Plastic shot wad separating right behind swarm
        if (this.wads.length >= 30) this.wads.shift();
        const wadVelMs = ball.velMs * 0.92;
        const wd = {
          x: crown.x,
          y: crown.y,
          canOriginX: crown.x,
          canOriginY: crown.y,
          canDistPx: 0,
          canLenPx: geom.canLen,
          launchX: canExit.x,
          launchY: canExit.y,
          boreAngle: boreAngle,
          velMs: Math.cos(boreAngle) * wadVelMs,
          vyMs: Math.sin(boreAngle) * wadVelMs + (Math.random() - 0.5) * 4,
          distM: 0,
          dropM: 0,
          kDrag: 0.14,
          openFrac: 0,
          angle: boreAngle + (Math.random() - 0.5) * 0.25,
          spin: (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 5),
          life: 1.0,
          maxLife: 1.8
        };
        this._stepWadKinematics(wd, geom, simAge);
        this.wads.push(wd);
      } else {
        if (this.bullets.length >= 220) this.bullets.shift();
        const yawInit = (Math.random() > 0.5 ? 1 : -1) * (0.015 + supp.wipeYawBoost);
        const spreadAng = (Math.random() - 0.5) * (ev.effectiveRpm > 1500 ? 0.01 : 0.004);
        const totalAng = boreAngle + spreadAng;
        const b = {
          x: crown.x,
          y: crown.y,
          canOriginX: crown.x,
          canOriginY: crown.y,
          canDistPx: 0,
          canLenPx: geom.canLen,
          launchX: canExit.x,
          launchY: canExit.y,
          boreAngle: boreAngle,
          velMs: Math.cos(totalAng) * ball.velMs,
          vyMs: Math.sin(totalAng) * ball.velMs,
          vx: Math.cos(totalAng) * ball.velMs * geom.pxPerMeter,
          vy: Math.sin(totalAng) * ball.velMs * geom.vertPxPerMeter,
          distM: 0,
          dropM: 0,
          kDrag: ball.kDrag,
          mach: ball.mach,
          isSupersonic: ball.isSupersonic,
          machAngleRad: ball.machAngleRad ?? null,
          yaw: yawInit,
          yawVel: -yawInit * 18,
          spinPhase: Math.random() * Math.PI * 2,
          isPellet: false,
          isSlug: pk === 'slug',
          isBall: pk === 'ball' || pk === 'buck_and_ball',
          isTracer: ball.isTracer,
          heavy: weapon.id === 'ak47' || weapon.id === 'mg42' || weapon.id === 'm134',
          len: ball.isTracer ? 64 : (ball.isSupersonic ? 48 : 28),
          frameTrailPx: 0,
          nextChamberIdx: isSuppressed ? 0 : 6,
          passedWipes: false,
          exitedCan: !isSuppressed,
          weapon: weapon,
          supp: supp,
          ball: ball,
          canOxygen: Number.isFinite(ev.canOxygen) ? ev.canOxygen : 0,
          timeScale: timeScale
        };
        this._stepBulletKinematics(b, geom, simAge, isSuppressed, true);
        this.bullets.push(b);

        // Muskets loaded with Buck & Ball launch 3 extra buckshot pellets alongside the primary .69 ball
        if (pk === 'buck_and_ball') {
          for (let bk = 0; bk < 3; bk++) {
            if (this.bullets.length >= 220) this.bullets.shift();
            const bkAng = boreAngle + (bk - 1) * 0.022 + (Math.random() - 0.5) * 0.01;
            const bkVel = ball.velMs * (0.94 + Math.random() * 0.05);
            const pb = {
              x: crown.x, y: crown.y, canOriginX: crown.x, canOriginY: crown.y,
              canDistPx: 0, canLenPx: geom.canLen, launchX: canExit.x, launchY: canExit.y,
              boreAngle: boreAngle, velMs: Math.cos(bkAng) * bkVel, vyMs: Math.sin(bkAng) * bkVel,
              vx: Math.cos(bkAng) * bkVel * geom.pxPerMeter, vy: Math.sin(bkAng) * bkVel * geom.vertPxPerMeter,
              distM: 0, dropM: 0, kDrag: 0.0085, mach: ball.mach, isSupersonic: ball.isSupersonic,
              machAngleRad: ball.machAngleRad ?? null, yaw: 0, yawVel: 0, spinPhase: 0,
              isPellet: true, isSlug: false, heavy: false, len: 10, frameTrailPx: 0,
              nextChamberIdx: 6, passedWipes: false, exitedCan: true,
              weapon: weapon, supp: supp, ball: ball, canOxygen: 0, timeScale: timeScale
            };
            this._stepBulletKinematics(pb, geom, simAge, false, false);
            this.bullets.push(pb);
          }
        }
      }

      if (!isSuppressed) {
        this._emitMuzzleExitEffects(weapon, supp, ball, crown.x, crown.y, geom, simAge, timeScale, boreAngle, ev.canOxygen);
      }
    }

  _stepBulletKinematics(b: BulletVisual, geom: VisualizerGeometry, dt: number, isSuppressed: boolean, emitEffects: boolean): void {
      if (dt > 0) {
        const startX = b.x;
        const startY = b.y;
        let dtDown = 0;

        if (b.canDistPx < b.canLenPx) {
          const totalSpeedMs = Math.hypot(b.velMs, b.vyMs);
          const dxCanPx = totalSpeedMs * geom.canPxPerMeter * dt;
          const nextCanPx = b.canDistPx + dxCanPx;
          if (nextCanPx <= b.canLenPx) {
            b.canDistPx = nextCanPx;
            b.x = b.canOriginX + b.canDistPx * Math.cos(b.boreAngle);
            b.y = b.canOriginY + b.canDistPx * Math.sin(b.boreAngle);
          } else {
            b.canDistPx = b.canLenPx;
            dtDown = dt * ((nextCanPx - b.canLenPx) / Math.max(1e-6, dxCanPx));
          }
        } else {
          dtDown = dt;
        }

        if (dtDown > 0) {
          const approxDist = b.velMs * dtDown;
          const subSteps = Math.max(1, Math.min(32, Math.ceil(approxDist / 8)));
          const subDt = dtDown / subSteps;
          for (let step = 0; step < subSteps; step++) {
            const dDistM = b.velMs * subDt;
            const vNext = Math.max(20, b.velMs * Math.exp(-b.kDrag * dDistM));
            const vAvg = 0.5 * (b.velMs + vNext);
            const dtPhys = dDistM / vAvg;
            b.dropM += (b.vyMs + 0.5 * getSimConstants().gravityMs2 * dtPhys) * dtPhys;
            b.vyMs += getSimConstants().gravityMs2 * dtPhys;
            b.velMs = vNext;
            b.distM += dDistM;
          }
          b.x = b.launchX + b.distM * geom.pxPerMeter;
          b.y = b.launchY + b.dropM * geom.vertPxPerMeter;
        }

        b.frameTrailPx = Math.min(260, Math.hypot(b.x - startX, b.y - startY));
        b.vx = b.velMs * geom.pxPerMeter;
        b.vy = b.vyMs * geom.vertPxPerMeter;

        const totalVelMs = Math.hypot(b.velMs, b.vyMs);
        b.mach = totalVelMs / getSimConstants().speedOfSound;
        b.isSupersonic = b.mach > 1.0;
        b.machAngleRad = b.isSupersonic ? Math.asin(1 / b.mach) : null;

        const yawAcc = -480 * b.yaw - 14 * b.yawVel;
        b.yawVel += yawAcc * dt;
        b.yaw += b.yawVel * dt;
        b.spinPhase += dt * (b.isPellet ? 6 : 45);
      }

      if (isSuppressed && !b.exitedCan) {
        this._processBulletSuppressorTraversal(b, geom, true, emitEffects);
      }
    }

  _stepWadKinematics(wd: WadVisual, geom: VisualizerGeometry, dt: number): void {
      if (dt <= 0) return;
      let dtDown = 0;
      if (wd.canDistPx < wd.canLenPx) {
        const totalSpeedMs = Math.hypot(wd.velMs, wd.vyMs);
        const dxCanPx = totalSpeedMs * geom.canPxPerMeter * dt;
        const nextCanPx = wd.canDistPx + dxCanPx;
        if (nextCanPx <= wd.canLenPx) {
          wd.canDistPx = nextCanPx;
          wd.x = wd.canOriginX + wd.canDistPx * Math.cos(wd.boreAngle);
          wd.y = wd.canOriginY + wd.canDistPx * Math.sin(wd.boreAngle);
        } else {
          wd.canDistPx = wd.canLenPx;
          dtDown = dt * ((nextCanPx - wd.canLenPx) / Math.max(1e-6, dxCanPx));
        }
      } else {
        dtDown = dt;
      }

      if (dtDown > 0) {
        const approxDist = wd.velMs * dtDown;
        const subSteps = Math.max(1, Math.min(16, Math.ceil(approxDist / 4)));
        const subDt = dtDown / subSteps;
        for (let step = 0; step < subSteps; step++) {
          const dDistM = wd.velMs * subDt;
          const vNext = Math.max(8, wd.velMs * Math.exp(-wd.kDrag * dDistM));
          const vAvg = 0.5 * (wd.velMs + vNext);
          const dtPhys = dDistM / vAvg;
          wd.dropM += (wd.vyMs + 0.5 * getSimConstants().gravityMs2 * dtPhys) * dtPhys;
          wd.vyMs += getSimConstants().gravityMs2 * dtPhys;
          wd.velMs = vNext;
          wd.distM += dDistM;
        }
        wd.x = wd.launchX + wd.distM * geom.pxPerMeter;
        wd.y = wd.launchY + wd.dropM * geom.vertPxPerMeter;
        wd.openFrac = Math.min(1, wd.openFrac + dtDown * 28);
      }

      wd.angle += wd.spin * dt;
      wd.life -= dt / wd.maxLife;
    }

  _processBulletSuppressorTraversal(b: BulletVisual, geom: VisualizerGeometry, isSuppressed: boolean, emitEffects: boolean): void {
      if (!isSuppressed) return;
      const supp = b.supp;
      const gp = b.weapon.gasPressure;

      while (b.nextChamberIdx < 6 && b.canDistPx >= (b.nextChamberIdx + 0.5) * geom.chamberWidth) {
        const idx = b.nextChamberIdx;
        const c = this.chambers[idx];
        if (emitEffects) {
          const decay = idx === 0 ? 1.0 : Math.pow(0.76, idx);
          const wipeDamp = supp.mode === 'baffles_wipes' && idx >= 4 ? (0.35 + 0.65 * (1 - (supp.wipeYawBoost / 0.025))) : 1.0;
          const coolFactor = 1 - 0.65 * (supp.wetFrac || 0);
          c.pressure = Math.min(1.4, c.pressure + 0.85 * gp * decay * wipeDamp);
          c.temp = Math.min(1.2, c.temp + 0.9 * gp * decay * wipeDamp * coolFactor);
          c.swirl = (c.swirl + (idx % 2 === 0 ? 1 : -1) * 1.8) % (Math.PI * 2);
        }
        if (supp.mode === 'baffles_wipes' && !b.passedWipes && (b.weapon.canStyle === 'welrod' ? (idx === 2 || idx >= 4) : idx >= 4)) {
          b.passedWipes = true;
          if (emitEffects) this.wipeFlex = 1.0;
        }
        b.nextChamberIdx++;
      }

      if (!b.exitedCan && b.canDistPx >= b.canLenPx) {
        b.exitedCan = true;
        if (emitEffects) {
          const ts = b.timeScale || this.getState().timeScale || 1;
          this._emitMuzzleExitEffects(b.weapon, supp, b.ball, b.launchX, b.launchY, geom, 0, ts, b.boreAngle, b.canOxygen);
        }
      }
    }

  step(nowMs: number): void {
      const rafDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastRafMs) / 1000));
      this.lastRafMs = nowMs;

      const state = this.getState();
      const timeScale = state.timeScale || 1;
      const audioCtx = this.audio.ctx;
      let stepDt = rafDt;

      if (audioCtx && audioCtx.state === 'running') {
        const audioTime = audioCtx.currentTime;
        if (this.lastAudioTime > 0 && audioTime >= this.lastAudioTime) {
          const aDt = audioTime - this.lastAudioTime;
          if (aDt < 0.12) stepDt = aDt;
        }
        this.lastAudioTime = audioTime;

        this._advancePhysics(stepDt * timeScale, stepDt, state);

        while (this.pendingShots.length > 0 && this.pendingShots[0].time <= audioTime) {
          const ev = this.pendingShots.shift();
          if (!ev) continue;
          const age = Math.max(0, audioTime - ev.time);
          this._spawnVisualShot(ev, age);
        }
      } else {
        this._advancePhysics(stepDt * timeScale, stepDt, state);
      }

      this.audio.updateRotaryDrive(state.weapon.isRotary, this.barrelSpinSpeed, timeScale);
      this.draw(stepDt);
    }

  _advancePhysics(simDt: number, _realDt: number, state: SimStateSnapshot): void {
      const weapon = state.weapon;
      const supp = computeSuppressionMetrics(weapon.id, state.suppressorMode, state.wipeIntegrity, state.wipeWetMode, state.wetFluid, state.ammoTypeId || state.shotgunPayload);
      const geom = this._getGeometry(weapon, supp.mode, state.rangeMeters);

      // Spring-damper recoil & climb
      const ax = -240 * this.recoilX - 24 * this.recoilVelX;
      this.recoilVelX += ax * simDt;
      this.recoilX = Math.max(-16, Math.min(4, this.recoilX + this.recoilVelX * simDt));

      const aClimb = -210 * this.climbAngle - 22 * this.climbVel;
      this.climbVel += aClimb * simDt;
      this.climbAngle = Math.max(-0.02, Math.min(0.13, this.climbAngle + this.climbVel * simDt));

      const cyc = resolveActiveCycle(
        state.simClockSec,
        state.cycleEvents,
        state.lastShotSimSec,
        state.cycleDurSim,
        state.nextReadySimSec
      );
      this.activeCycle = cyc;
      if (cyc.active) {
        const prog = cyc.prog;
        this.cycleProg = prog;
        this.boltOffset = prog < 0.32 ? (prog / 0.32) : Math.max(0, 1 - (prog - 0.32) / 0.68);
        const stroke = prog < 0.12
          ? 0
          : prog < 0.48
            ? Math.sin(((prog - 0.12) / 0.36) * (Math.PI * 0.5))
            : prog < 0.92
              ? Math.cos(((prog - 0.48) / 0.44) * (Math.PI * 0.5))
              : 0;
        this.carriageFrac = computeFloatingCarriageFrac({
          active: cyc.active,
          prog,
          durSim: cyc.durSim,
          stroke,
          burstStep: cyc.burstStep,
          burstTotal: cyc.burstTotal,
          isHyperburst: cyc.isHyperburst,
          isRechamber: cyc.isRechamber,
          rechamberLabel: cyc.rechamberLabel,
          activeRpm: cyc.activeRpm
        });
      } else {
        this.cycleProg = 0;
        this.boltOffset = 0;
        this.carriageFrac = 0;
      }
      if (this.hammerCock > 0) this.hammerCock = Math.max(0, this.hammerCock - simDt * 10);
      if (this.beltJitter > 0) this.beltJitter = Math.max(0, this.beltJitter - simDt * 12);

      // Wipe rubber flex recovery
      const aWipe = -320 * this.wipeFlex - 22 * this.wipeFlexVel;
      this.wipeFlexVel += aWipe * simDt;
      this.wipeFlex = Math.max(-0.2, Math.min(1.2, this.wipeFlex + this.wipeFlexVel * simDt));

      // Barrel & suppressor cool-down
      this.barrelHeat = Math.max(0, this.barrelHeat - simDt * 0.14);
      this.canHeat = Math.max(0, this.canHeat - simDt * 0.10);

      // Suppressor baffle chamber diffusion & vortex swirl (calibrated to stay visible across all time scales)
      const ts = Math.max(0.002, Number(state.timeScale) || 1);
      const chamberDecay = 6 / Math.pow(ts, 0.78);
      for (let i = 0; i < 6; i++) {
        const c = this.chambers[i];
        if (c.pressure > 0.001) {
          if (i < 5) {
            const transfer = c.pressure * Math.min(0.45, simDt * chamberDecay * 1.4);
            this.chambers[i + 1].pressure = Math.min(1.4, this.chambers[i + 1].pressure + transfer * 0.72);
            c.pressure -= transfer;
          }
          c.pressure = Math.max(0, c.pressure * Math.exp(-simDt * chamberDecay));
          c.temp = Math.max(0, c.temp * Math.exp(-simDt * chamberDecay * 0.88));
          c.swirl += simDt * chamberDecay * 3.0;
        }
      }

      // Rotary barrel spin
      if (weapon.isRotary) {
        if (!state.isFiring) {
          this.barrelSpinSpeed = Math.max(0, this.barrelSpinSpeed - simDt * 18);
        }
        this.barrelSpinAngle = (this.barrelSpinAngle + this.barrelSpinSpeed * simDt) % (Math.PI * 2);
      } else {
        this.barrelSpinSpeed = 0;
      }

      // Bullets & pellets (distance-based Newtonian drag + gravity + yaw nutation + spin)
      const isSuppressed = supp.mode !== 'none';
      for (let i = this.bullets.length - 1; i >= 0; i--) {
        const b = this.bullets[i];
        this._stepBulletKinematics(b, geom, simDt, isSuppressed, !b.isPellet);

        if (b.x - 140 > this.width || b.y > this.height + 40) {
          this.bullets.splice(i, 1);
        }
      }

      // Plastic shotgun wads (petals open + high physical drag + rapid drop)
      for (let i = this.wads.length - 1; i >= 0; i--) {
        const wd = this.wads[i];
        this._stepWadKinematics(wd, geom, simDt);
        if (wd.life <= 0 || wd.x > this.width + 40 || wd.y > this.height + 30) {
          this.wads.splice(i, 1);
        }
      }

      // Blast waves (fade by physical radius so they stay visible at every time scale)
      for (let i = this.blastWaves.length - 1; i >= 0; i--) {
        const bw = this.blastWaves[i];
        bw.r += bw.speed * simDt;
        bw.life = Math.max(0, 1 - bw.r / bw.maxRadius);
        if (bw.life <= 0) this.blastWaves.splice(i, 1);
      }

      // Muzzle jets (shock diamonds)
      for (let i = this.muzzleJets.length - 1; i >= 0; i--) {
        const mj = this.muzzleJets[i];
        mj.life -= simDt / mj.maxLife;
        if (mj.life <= 0) this.muzzleJets.splice(i, 1);
      }

      // Propellant gas & smoke puffs
      for (let i = this.gasParticles.length - 1; i >= 0; i--) {
        const gp = this.gasParticles[i];
        const dRate = gp.dragRate || 3.4;
        gp.x += gp.vx * simDt;
        gp.y += gp.vy * simDt;
        gp.vx *= Math.exp(-dRate * simDt);
        gp.vy *= Math.exp(-dRate * 0.9 * simDt);
        gp.vy -= (18 / Math.pow(ts, 0.75)) * simDt; // thermal buoyancy
        gp.r += gp.grow * simDt;
        gp.heat = Math.max(0, gp.heat - simDt / Math.max(0.002, gp.maxLife * 0.45));
        gp.life -= simDt / gp.maxLife;
        if (gp.life <= 0) this.gasParticles.splice(i, 1);
      }

      // Ejected brass / 12ga hulls
      for (let i = this.casings.length - 1; i >= 0; i--) {
        const c = this.casings[i];
        c.x += c.vx * simDt;
        c.y += c.vy * simDt;
        c.vy += 680 * simDt;
        c.angle += c.spin * simDt;
        c.life -= simDt / c.maxLife;
        if (c.life <= 0 || c.y > this.height + 24) this.casings.splice(i, 1);
      }
    }

  draw(dt?: number): void {
      const ctx = this.ctx2d;
      if (!ctx) return;
      const w = this.width;
      const h = this.height;
      const p = this.palette;
      const state = this.getState();
      const weapon = state.weapon;
      const supp = computeSuppressionMetrics(weapon.id, state.suppressorMode, state.wipeIntegrity, state.wipeWetMode, state.wetFluid, state.ammoTypeId || state.shotgunPayload);
      const geom = this._getGeometry(weapon, supp.mode, state.rangeMeters);
      const schlieren = state.schlierenEnabled;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // 1. Background (normal theme card vs Schlieren optical shadowgraph)
      ctx.fillStyle = schlieren ? '#0b1017' : p.bg;
      ctx.fillRect(0, 0, w, h);

      // Grid lines
      ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.08)' : p.gridLine;
      ctx.lineWidth = 1;
      const gridStep = 40;
      ctx.beginPath();
      for (let gx = geom.canExitX % gridStep; gx < w; gx += gridStep) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h - 22);
      }
      for (let gy = geom.boreY % gridStep; gy < h - 22; gy += gridStep) {
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
      }
      ctx.stroke();

      // Bore axis reference line
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.22)' : p.rulerLine;
      ctx.beginPath();
      ctx.moveTo(geom.canExitX, geom.boreY);
      ctx.lineTo(w, geom.boreY);
      ctx.stroke();
      ctx.restore();

      // 2. Range Distance Scale Ruler & Drop Guides
      this._drawDistanceRuler(ctx, w, h, geom, p, schlieren);

      // 3. Expanding Blast Waves (Mach 1 sphere)
      this._drawBlastWaves(ctx, schlieren);

      // 4. Propellant Gas & Smoke Plume
      this._drawGasPlume(ctx, p, schlieren);

      // 5. Bullets, Mach Cones, Subsonic Wakes & Shotgun Wads
      this._drawBulletsAndWads(ctx, p, schlieren);

      // 6. Accurate Weapon Silhouette (with recoil & climb around shoulder/wrist pivot)
      const pivot = this._getPivot(weapon, geom);
      ctx.save();
      ctx.translate(pivot.x + this.recoilX, pivot.y);
      ctx.rotate(-this.climbAngle);
      ctx.translate(-pivot.x, -pivot.y);

      this._drawWeaponModel(ctx, weapon, geom, p, schlieren);

      // 7. Cutaway Suppressor Assembly (Baffles, Wipes & Live Gas Chambers)
      if (supp.mode !== 'none' && weapon.canSuppress) {
        this._drawSuppressor(ctx, weapon, supp, geom, state, p, schlieren);
      }
      ctx.restore();

      // 8. Muzzle Shock Diamonds & Brake Jets (at effective muzzle exit)
      this._drawMuzzleJets(ctx, geom, schlieren);

      // 9. Ejected Brass Casings / Red 12-Gauge Hulls
      this._drawCasings(ctx);

      // 10. Live HUD (Top-left Telemetry + Top-right Audio Headroom Monitor)
      const monitor = this.audio.sampleOutputMonitor(dt || 0.016);
      this._drawHud(ctx, w, state, supp, monitor, p, schlieren);

      ctx.restore();
    }

  _drawDistanceRuler(ctx: CanvasRenderingContext2D, w: number, h: number, geom: VisualizerGeometry, p: ThemePalette, schlieren: boolean): void {
      const y = h - 22;
      const startX = geom.canExitX;
      const rm = geom.rangeMeters;
      const pxPerMeter = geom.pxPerMeter;

      ctx.strokeStyle = schlieren ? 'rgba(203, 213, 225, 0.28)' : p.rulerLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();

      // Scale-break vertical divider at 0m separating scaled gun bay from world range (50m/300m)
      if (rm >= 50) {
        ctx.save();
        ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.28)' : p.gridLine;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(startX, 14);
        ctx.lineTo(startX, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = schlieren ? '#94a3b8' : p.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('0m Scale', startX + 5, 16);
        ctx.restore();
      }

      // Horizontal drop guides in 300m (5x V) mode
      if (rm === 300) {
        const dropMarks = [1, 3, 5, 10];
        ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'right';
        ctx.fillStyle = schlieren ? '#94a3b8' : p.muted;

        ctx.save();
        ctx.setLineDash([2, 4]);
        for (let i = 0; i < dropMarks.length; i++) {
          const dm = dropMarks[i];
          const dy = geom.boreY + dm * geom.vertPxPerMeter;
          if (dy >= y - 14) break;
          ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.14)' : p.gridLine;
          ctx.beginPath();
          ctx.moveTo(startX, dy);
          ctx.lineTo(w - 34, dy);
          ctx.stroke();
          ctx.fillText('-' + dm + 'm', w - 6, dy);
        }
        ctx.restore();
      }

      const stepMeters = rm === 300 ? (w < 480 ? 100 : 50) : rm === 5 ? 1 : (w < 480 ? 10 : 5);
      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = schlieren ? '#94a3b8' : p.muted;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'center';

      for (let m = 0; m <= rm; m += stepMeters) {
        const x = startX + m * pxPerMeter;
        if (x > w - 18) break;
        ctx.beginPath();
        ctx.moveTo(x, y - 4);
        ctx.lineTo(x, y + 3);
        ctx.stroke();
        ctx.fillText(m + 'm', x, y + 4);
      }

      if (rm === 300) {
        ctx.textAlign = 'right';
        ctx.fillText('5x V-Scale', w - 6, y - 15);
      }
    }

  _drawBlastWaves(ctx: CanvasRenderingContext2D, schlieren: boolean): void {
      for (let i = 0; i < this.blastWaves.length; i++) {
        const bw = this.blastWaves[i];
        const alpha = bw.life * bw.intensity * (schlieren ? 0.85 : 0.42);
        if (alpha <= 0.01) continue;

        if (schlieren) {
          // Dual bright/dark Schlieren refractive ring
          ctx.strokeStyle = 'rgba(241, 245, 249, ' + alpha.toFixed(3) + ')';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(bw.x, bw.y, bw.r, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(15, 23, 42, ' + (alpha * 0.9).toFixed(3) + ')';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(bw.x, bw.y, Math.max(1, bw.r - 2.2), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(226, 232, 240, ' + alpha.toFixed(3) + ')';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(bw.x, bw.y, bw.r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

  _drawGasPlume(ctx: CanvasRenderingContext2D, p: ThemePalette, schlieren: boolean): void {
      for (let i = 0; i < this.gasParticles.length; i++) {
        const gp = this.gasParticles[i];
        const a = gp.life * gp.alpha;
        if (a <= 0.01) continue;

        if (schlieren) {
          const g = ctx.createRadialGradient(gp.x - gp.r * 0.2, gp.y - gp.r * 0.2, 0, gp.x, gp.y, gp.r);
          g.addColorStop(0, 'rgba(226, 232, 240, ' + (a * 0.65).toFixed(3) + ')');
          g.addColorStop(0.65, 'rgba(148, 163, 184, ' + (a * 0.28).toFixed(3) + ')');
          g.addColorStop(0.88, 'rgba(15, 23, 42, ' + (a * 0.55).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(15, 23, 42, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, gp.r, 0, Math.PI * 2);
          ctx.fill();
        } else if (gp.precursor) {
          ctx.strokeStyle = 'rgba(203, 213, 225, ' + (a * 0.65).toFixed(3) + ')';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.ellipse(gp.x, gp.y, gp.r * 0.45, gp.r, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (gp.isSmoke) {
          ctx.fillStyle = 'rgba(218, 224, 232, ' + (a * (p.isLight ? 0.56 : 0.44)).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, Math.max(0.5, gp.r), 0, Math.PI * 2);
          ctx.fill();
        } else if (gp.isSteam) {
          ctx.fillStyle = 'rgba(186, 230, 253, ' + (a * (p.isLight ? 0.52 : 0.36)).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, Math.max(0.5, gp.r), 0, Math.PI * 2);
          ctx.fill();
        } else {
          const hot = gp.heat;
          const r = Math.round(140 + hot * 115);
          const g = Math.round(150 + hot * 40);
          const b = Math.round(165 - hot * 135);
          ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (a * (p.isLight ? 0.42 : 0.34)).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, gp.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

  _drawMuzzleJets(ctx: CanvasRenderingContext2D, geom: VisualizerGeometry, schlieren: boolean): void {
      const s = geom.s;
      for (let i = 0; i < this.muzzleJets.length; i++) {
        const mj = this.muzzleJets[i];
        const alpha = Math.min(1, mj.life * 1.15);
        const len = (24 + 54 * mj.strength) * s * (0.65 + 0.35 * mj.life);
        const rad = (7 + 10 * mj.strength) * s * mj.life;

        ctx.save();
        ctx.translate(mj.x, mj.y);
        ctx.rotate(mj.rot);

        // Muzzle-brake angled side gas jets (when unsuppressed with brake)
        if (mj.hasBrake) {
          const bLen = len * 0.55;
          const stop0 = schlieren ? 'rgba(248, 250, 252, ' + alpha.toFixed(3) + ')' : 'rgba(253, 224, 71, ' + alpha.toFixed(3) + ')';
          const bGradUp = ctx.createLinearGradient(0, 0, -bLen * 0.25, -bLen);
          bGradUp.addColorStop(0, stop0);
          bGradUp.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = bGradUp;
          ctx.beginPath();
          ctx.moveTo(-4 * s, -2 * s);
          ctx.lineTo(-14 * s, -bLen);
          ctx.lineTo(3 * s, -bLen * 0.85);
          ctx.closePath();
          ctx.fill();

          const bGradDown = ctx.createLinearGradient(0, 0, -bLen * 0.25, bLen);
          bGradDown.addColorStop(0, stop0);
          bGradDown.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = bGradDown;
          ctx.beginPath();
          ctx.moveTo(-4 * s, 2 * s);
          ctx.lineTo(-14 * s, bLen);
          ctx.lineTo(3 * s, bLen * 0.85);
          ctx.closePath();
          ctx.fill();
        }

        // Primary axial underexpanded plume
        const grad = ctx.createRadialGradient(2, 0, 1, len * 0.35, 0, len);
        if (schlieren) {
          grad.addColorStop(0, 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')');
          grad.addColorStop(0.5, 'rgba(203, 213, 225, ' + (alpha * 0.6).toFixed(3) + ')');
          grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        } else {
          grad.addColorStop(0, 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')');
          grad.addColorStop(0.32, 'rgba(251, 191, 36, ' + (alpha * 0.92).toFixed(3) + ')');
          grad.addColorStop(0.72, 'rgba(249, 115, 22, ' + (alpha * 0.52).toFixed(3) + ')');
          grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, -rad * 0.35);
        ctx.quadraticCurveTo(len * 0.45, -rad, len, 0);
        ctx.quadraticCurveTo(len * 0.45, rad, 0, rad * 0.35);
        ctx.closePath();
        ctx.fill();

        // Repeating Mach shock diamonds inside supersonic jet
        const diamonds = mj.strength > 0.65 ? 3 : mj.strength > 0.3 ? 2 : 1;
        for (let d = 0; d < diamonds; d++) {
          const cx = (0.16 + d * 0.24) * len;
          const dw = len * (0.13 - d * 0.02);
          const dh = Math.max(2, rad * (0.42 - d * 0.09));
          ctx.fillStyle = schlieren
            ? 'rgba(248, 250, 252, ' + (alpha * 0.92).toFixed(3) + ')'
            : 'rgba(255, 251, 235, ' + (alpha * (0.95 - d * 0.2)).toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(cx - dw, 0);
          ctx.lineTo(cx, -dh);
          ctx.lineTo(cx + dw, 0);
          ctx.lineTo(cx, dh);
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      }
    }

  _drawBulletsAndWads(ctx: CanvasRenderingContext2D, p: ThemePalette, schlieren: boolean): void {
      // 1. Bullets & Buckshot Pellets
      for (let i = 0; i < this.bullets.length; i++) {
        const b = this.bullets[i];
        const flightAngle = Math.atan2(b.vy, b.vx);

        // Supersonic Mach Shock Cones (Bow + Tail shock at exact asin(1 / M))
        if (b.isSupersonic && b.machAngleRad && b.exitedCan) {
          const coneLen = b.isPellet ? 34 : 78;
          const dx = Math.cos(b.machAngleRad) * coneLen;
          const dy = Math.sin(b.machAngleRad) * coneLen;
          const bowColor = schlieren
            ? 'rgba(248, 250, 252, ' + (b.isPellet ? '0.45' : '0.82') + ')'
            : (p.isLight ? 'rgba(2, 132, 199, 0.35)' : 'rgba(56, 189, 248, 0.42)');

          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(flightAngle);

          ctx.strokeStyle = bowColor;
          ctx.lineWidth = b.isPellet ? 1 : 1.3;
          ctx.beginPath();
          ctx.moveTo(-dx, -dy);
          ctx.lineTo(2, 0);
          ctx.lineTo(-dx, dy);
          ctx.stroke();

          // Fainter tail shock V-cone for single projectiles
          if (!b.isPellet) {
            ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.5)' : (p.isLight ? 'rgba(2, 132, 199, 0.16)' : 'rgba(56, 189, 248, 0.18)');
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-8 - dx * 0.65, -dy * 0.65);
            ctx.lineTo(-8, 0);
            ctx.lineTo(-8 - dx * 0.65, dy * 0.65);
            ctx.stroke();
          }
          ctx.restore();
        } else if (!b.isSupersonic && b.exitedCan && !b.isPellet) {
          // Subsonic smooth laminar slipstream wake (NO Mach cone)
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(flightAngle);
          ctx.strokeStyle = schlieren ? 'rgba(203, 213, 225, 0.45)' : 'rgba(148, 163, 184, 0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-4, -2);
          ctx.quadraticCurveTo(-18, -3.5, -36, -1.5);
          ctx.moveTo(-4, 2);
          ctx.quadraticCurveTo(-18, 3.5, -36, 1.5);
          ctx.stroke();
          ctx.restore();
        }

        // Tracer trail & projectile body
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(flightAngle + b.yaw);

        if (b.isFlechette) {
          ctx.strokeStyle = schlieren ? '#ffffff' : 'rgba(203, 213, 225, 0.72)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(-14, 0);
          ctx.lineTo(3, 0);
          ctx.stroke();
          ctx.fillStyle = schlieren ? '#ffffff' : '#cbd5e1';
          ctx.beginPath();
          ctx.moveTo(-7, -1.5);
          ctx.lineTo(6, 0);
          ctx.lineTo(-7, 1.5);
          ctx.lineTo(-9, -2.5);
          ctx.lineTo(-9, 2.5);
          ctx.closePath();
          ctx.fill();
        } else if (b.isPellet) {
          ctx.fillStyle = schlieren ? '#e2e8f0' : '#cbd5e1';
          ctx.beginPath();
          ctx.arc(0, 0, b.isBirdshot ? 1.45 : 2.0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const tailLen = Math.max(b.len, (b.frameTrailPx || 0) * 0.92);
          const grad = ctx.createLinearGradient(-tailLen, 0, 0, 0);
          if (schlieren) {
            grad.addColorStop(0, 'rgba(226, 232, 240, 0)');
            grad.addColorStop(1, 'rgba(255, 255, 255, 0.85)');
          } else if (b.isTracer) {
            grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
            grad.addColorStop(0.55, 'rgba(239, 68, 68, 0.88)');
            grad.addColorStop(1, 'rgba(254, 240, 138, 1.0)');
          } else if (!b.isSupersonic) {
            grad.addColorStop(0, 'rgba(148, 163, 184, 0)');
            grad.addColorStop(1, 'rgba(251, 191, 36, 0.65)');
          } else {
            grad.addColorStop(0, 'rgba(249, 115, 22, 0)');
            grad.addColorStop(0.55, 'rgba(251, 191, 36, 0.65)');
            grad.addColorStop(1, 'rgba(254, 249, 195, 0.98)');
          }

          ctx.strokeStyle = grad;
          ctx.lineWidth = b.isTracer ? 3.2 : (b.isSlug || b.heavy ? 2.8 : 2.1);
          ctx.beginPath();
          ctx.moveTo(-tailLen, 0);
          ctx.lineTo(-4, 0);
          ctx.stroke();

          // Projectile body + rifling spin glint
          const glint = 0.72 + 0.28 * Math.sin(b.spinPhase);
          ctx.fillStyle = schlieren
            ? '#ffffff'
            : (b.isTracer ? '#ef4444' : 'rgba(253, 224, 71, ' + glint.toFixed(3) + ')');
          if (b.isBall) {
            ctx.beginPath();
            ctx.arc(0, 0, 3.1, 0, Math.PI * 2);
            ctx.fill();
          } else if (b.isSlug) {
            this._traceRoundRect(ctx, -8, -2.6, 10, 5.2, 2);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.moveTo(-6, -1.7);
            ctx.lineTo(1, -1.5);
            ctx.lineTo(5, 0);
            ctx.lineTo(1, 1.5);
            ctx.lineTo(-6, 1.7);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 2. Separating Shotgun Plastic Shot Wads
      for (let i = 0; i < this.wads.length; i++) {
        const wd = this.wads[i];
        const alpha = Math.min(1, wd.life * 1.6);
        const petalAngle = 0.15 + wd.openFrac * 0.95;

        ctx.save();
        ctx.translate(wd.x, wd.y);
        ctx.rotate(wd.angle);
        ctx.strokeStyle = schlieren
          ? 'rgba(226, 232, 240, ' + alpha.toFixed(3) + ')'
          : 'rgba(248, 250, 252, ' + alpha.toFixed(3) + ')';
        ctx.fillStyle = 'rgba(226, 232, 240, ' + (alpha * 0.85).toFixed(3) + ')';
        ctx.lineWidth = 1.6;

        // Wad base cup
        ctx.fillRect(-5, -2.5, 4, 5);
        // Opening petals
        ctx.beginPath();
        ctx.moveTo(-1, -2.5);
        ctx.lineTo(-1 - Math.cos(petalAngle) * 7, -2.5 - Math.sin(petalAngle) * 7);
        ctx.moveTo(-1, 2.5);
        ctx.lineTo(-1 - Math.cos(petalAngle) * 7, 2.5 + Math.sin(petalAngle) * 7);
        ctx.stroke();
        ctx.restore();
      }
    }

  _cylGrad(ctx: CanvasRenderingContext2D, y0: number, y1: number, topC: string, midC: string, botC: string): CanvasGradient {
      const endY = Math.abs(y1 - y0) < 0.5 ? y0 + 0.5 : y1;
      const g = ctx.createLinearGradient(0, y0, 0, endY);
      g.addColorStop(0, midC);
      g.addColorStop(0.24, topC);
      g.addColorStop(0.58, midC);
      g.addColorStop(1, botC);
      return g;
    }

  _drawBarrelTube(ctx: CanvasRenderingContext2D, x: number, my: number, len: number, halfH: number, p: ThemePalette, heat: number): void {
      const hh = Math.max(1.2, halfH);
      ctx.fillStyle = this._cylGrad(ctx, my - hh, my + hh, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(x, my - hh, len, hh * 2);
      ctx.fillStyle = p.gunRim;
      ctx.fillRect(x, my - hh + 0.6, len, Math.max(0.7, hh * 0.28));
      if (heat > 0.03) {
        ctx.fillStyle = 'rgba(251, 146, 60, ' + (heat * 0.62).toFixed(3) + ')';
        ctx.fillRect(x, my - hh, len, hh * 2);
      }
    }

  _drawWoodStock(ctx: CanvasRenderingContext2D, pts: [number, number][], p: ThemePalette, s: number): void {
      let minX = pts[0][0]; let maxX = pts[0][0]; let minY = pts[0][1]; let maxY = pts[0][1];
      for (let i = 1; i < pts.length; i++) {
        if (pts[i][0] < minX) minX = pts[i][0];
        if (pts[i][0] > maxX) maxX = pts[i][0];
        if (pts[i][1] < minY) minY = pts[i][1];
        if (pts[i][1] > maxY) maxY = pts[i][1];
      }
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = this._cylGrad(ctx, minY, maxY, p.woodLight, p.wood, p.woodDark);
      ctx.fill();
      ctx.clip();
      // Subtle longitudinal wood-grain lines
      ctx.strokeStyle = p.woodDark;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = Math.max(0.7, 1.0 * s);
      const spanY = Math.max(4, maxY - minY);
      for (let g = 1; g <= 3; g++) {
        const gy = minY + (g / 4) * spanY;
        ctx.beginPath();
        ctx.moveTo(minX, gy);
        ctx.quadraticCurveTo(0.5 * (minX + maxX), gy - 2 * s, maxX, gy + 1.5 * s);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      ctx.strokeStyle = p.woodDark;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.stroke();
    }

  _drawPicatinnyRail(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, h: number, s: number, p: ThemePalette): void {
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(x, y, len, h);
      const step = Math.max(2.2, 3.8 * s);
      const toothW = step * 0.52;
      ctx.fillStyle = p.gunLight;
      for (let rx = x + 1; rx < x + len - toothW; rx += step) {
        ctx.fillRect(rx, y, toothW, h * 0.65);
      }
    }

  _drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, p: ThemePalette): void {
      const rad = Math.max(0.7, r);
      ctx.fillStyle = p.gunDark;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.steelSilver;
      ctx.beginPath();
      ctx.arc(x - rad * 0.15, y - rad * 0.15, Math.max(0.4, rad * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }

  _drawSerrations(ctx: CanvasRenderingContext2D, x: number, y: number, count: number, step: number, h: number, col: string): void {
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(0.8, Math.abs(step) * 0.35);
      for (let i = 0; i < count; i++) {
        const sx = x + i * step;
        ctx.beginPath();
        ctx.moveTo(sx, y);
        ctx.lineTo(sx - 1, y + h);
        ctx.stroke();
      }
    }

  _drawOptic(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number, p: ThemePalette): void {
      if (kind === 'eotech') {
        ctx.fillStyle = p.gunDark;
        this._fillRoundRect(ctx, x, y, 22 * s, 9 * s, Math.max(1, 2 * s));
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(x + 2 * s, y + 6.5 * s, 18 * s, 2.5 * s);
        ctx.fillStyle = '#09111c';
        ctx.fillRect(x + 4 * s, y + 1.4 * s, 14 * s, 4.8 * s);
        ctx.strokeStyle = p.cyanGlow;
        ctx.lineWidth = Math.max(0.8, 1.1 * s);
        ctx.beginPath();
        ctx.moveTo(x + 5 * s, y + 5.4 * s);
        ctx.lineTo(x + 11 * s, y + 1.8 * s);
        ctx.stroke();
        ctx.fillStyle = p.primary;
        ctx.fillRect(x + 10.5 * s, y + 3.2 * s, Math.max(1.2, 1.6 * s), Math.max(1.2, 1.6 * s));
      } else {
        ctx.fillStyle = p.gunDark;
        this._fillRoundRect(ctx, x, y, 18 * s, 7 * s, Math.max(1, 1.6 * s));
        ctx.fillStyle = '#09111c';
        ctx.fillRect(x + 3 * s, y + 1 * s, 12 * s, 4.2 * s);
        ctx.fillStyle = p.primary;
        ctx.fillRect(x + 11 * s, y + 2.4 * s, Math.max(1.2, 1.5 * s), Math.max(1.2, 1.5 * s));
      }
    }

  _drawTriggerGuard(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, s: number, p: ThemePalette, strokeC: string): void {
      ctx.fillStyle = p.steelSilver;
      ctx.beginPath();
      ctx.moveTo(x0 + w * 0.44, y0);
      ctx.quadraticCurveTo(x0 + w * 0.25, y0 + h * 0.55, x0 + w * 0.52, y0 + h * 0.72);
      ctx.lineTo(x0 + w * 0.62, y0 + h * 0.68);
      ctx.quadraticCurveTo(x0 + w * 0.42, y0 + h * 0.45, x0 + w * 0.54, y0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = strokeC;
      ctx.lineWidth = Math.max(1.3, 1.8 * s);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + w * 0.1, y0 + h, x0 + w * 0.45, y0 + h);
      ctx.lineTo(x0 + w * 0.85, y0 + h);
      ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w, y0);
      ctx.stroke();
    }

  _drawWeaponModel(ctx: CanvasRenderingContext2D, weapon: WeaponSpec, geom: VisualizerGeometry, p: ThemePalette, _schlieren: boolean): void {
      const mx = geom.barrelTipX;
      const my = geom.boreY;
      const s = geom.s;
      const id = weapon.id;
      const pose = this._getBarrelPose(weapon, geom);

      if (id === 'flintlock') {
        this._drawFlintlock(ctx, mx, my, s, p);
      } else if (id === 'sharps') {
        this._drawSharps(ctx, mx, my, s, p);
      } else if (id === 'win1894') {
        this._drawWin1894(ctx, mx, my, s, p);
      } else if (id === 'kar98k') {
        this._drawKar98k(ctx, mx, my, s, p);
      } else if (id === 'lee_enfield') {
        this._drawLeeEnfield(ctx, mx, my, s, p);
      } else if (id === 'k31') {
        this._drawK31(ctx, mx, my, s, p);
      } else if (id === 'welrod') {
        this._drawWelrod(ctx, mx, my, s * 1.12, p);
      } else if (id === 'ppk') {
        this._drawPpk(ctx, mx, my, s * 1.16, p);
      } else if (id === 'ruger_mk4') {
        this._drawRugerMk4(ctx, mx, my, s * 1.16, p);
      } else if (id === 'sw_m29') {
        this._drawSwM29(ctx, mx, my, s * 1.16, p);
      } else if (id === 'nagant_m1895') {
        this._drawNagantM1895(ctx, mx, my, s * 1.16, p);
      } else if (id === 'luger') {
        this._drawLuger(ctx, mx, my, s * 1.16, p, pose);
      } else if (id === 'g19' || id === 'm1911') {
        this._drawPistol(ctx, id, mx, my, s * 1.16, p, pose);
      } else if (id === 'thompson_m1a1') {
        this._drawThompsonM1a1(ctx, mx, my, s, p);
      } else if (id === 'mp40') {
        this._drawMp40(ctx, mx, my, s, p);
      } else if (id === 'uzi') {
        this._drawUzi(ctx, mx, my, s, p);
      } else if (id === 'p90') {
        this._drawP90(ctx, mx, my, s, p);
      } else if (id === 'mp5') {
        this._drawMp5(ctx, mx, my, s, p);
      } else if (id === 'g3') {
        this._drawG3(ctx, mx, my, s, p, geom.canLen > 0);
      } else if (id === 'famas') {
        this._drawFamas(ctx, mx, my, s, p, geom.canLen > 0);
      } else if (id === 'rem_model8') {
        this._drawRemModel8(ctx, mx, my, s, p, pose);
      } else if (id === 'johnson_m1941') {
        this._drawJohnsonM1941(ctx, mx, my, s, p, geom.canLen > 0, pose);
      } else if (id === 'm1_garand') {
        this._drawM1Garand(ctx, mx, my, s, p, geom.canLen > 0);
      } else if (id === 'vector') {
        this._drawVector(ctx, mx, my, s, p);
      } else if (id === 'm4a1') {
        this._drawM4a1(ctx, mx, my, s, p, geom.canLen > 0);
      } else if (id === 'ak47') {
        this._drawAk47(ctx, mx, my, s, p, geom.canLen > 0);
      } else if (id === 'g11') {
        this._drawG11(ctx, mx, my, s, p, geom.canLen > 0, pose);
      } else if (id === 'an94') {
        this._drawAn94(ctx, mx, my, s, p, geom.canLen > 0, pose);
      } else if (id === 'auto5') {
        this._drawAuto5(ctx, mx, my, s, p, pose);
      } else if (id === 'benelli_m4') {
        this._drawBenelliM4(ctx, mx, my, s, p);
      } else if (id === 'aa12') {
        this._drawAa12(ctx, mx, my, s, p);
      } else if (id === 'chauchat') {
        this._drawChauchat(ctx, mx, my, s, p, pose);
      } else if (id === 'maxim') {
        this._drawMaxim(ctx, mx, my, s, p, pose);
      } else if (id === 'mg34') {
        this._drawMg34(ctx, mx, my, s, p, pose);
      } else if (id === 'browning_m2') {
        this._drawBrowningM2(ctx, mx, my, s, p, geom.canLen > 0, pose);
      } else if (id === 'mg42') {
        this._drawMg42(ctx, mx, my, s, p, pose);
      } else if (id === 'm249') {
        this._drawM249(ctx, mx, my, s, p, geom.canLen > 0);
      } else if (id === 'pkm') {
        this._drawPkm(ctx, mx, my, s, p, geom.canLen > 0);
      } else if (id === 'm134') {
        this._drawM134(ctx, mx, my, s, p);
      }
    }

  _drawWelrod(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recLeft = mx - 58 * s;

      // Textured vertical ebonite grip-magazine with grip-safety strap & steel baseplate
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 10 * s, my + 6.5 * s);
      ctx.lineTo(recLeft + 2 * s, my + 40 * s);
      ctx.lineTo(recLeft + 19 * s, my + 42 * s);
      ctx.lineTo(recLeft + 27 * s, my + 6.5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recLeft + 1 * s, my + 40 * s, 18 * s, 3.2 * s);
      // Backstrap grip-safety strip
      ctx.fillStyle = p.gunLight;
      ctx.fillRect(recLeft + 6 * s, my + 9 * s, 3 * s, 21 * s);
      this._drawSerrations(ctx, recLeft + 6 * s, my + 12 * s, 5, 2.4 * s, 14 * s, p.gunDark);

      // Oval trigger guard & curved trigger shoe
      this._drawTriggerGuard(ctx, recLeft + 25 * s, my + 6.5 * s, 16 * s, 10.5 * s, s, p, p.gunDark);

      // Tubular cylindrical receiver flush with integral sleeve collar
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 7.5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 7.5 * s, 58 * s, 15 * s);
      ctx.fillStyle = p.gunRim;
      ctx.fillRect(recLeft + 1 * s, my - 6.8 * s, 56 * s, 1.5 * s);

      // Top ejection port & recessed bolt body
      ctx.fillStyle = '#090d12';
      ctx.fillRect(recLeft + 22 * s, my - 7.5 * s, 16 * s, 4.5 * s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recLeft + 23 * s - this.boltOffset * 8 * s, my - 6.5 * s, 12 * s, 3 * s);

      // Knurled rotary bolt knob at rear (twists slightly + retracts)
      const knobBack = recLeft - 8 * s - this.boltOffset * 10 * s;
      ctx.fillStyle = this._cylGrad(ctx, my - 6.5 * s, my + 6.5 * s, p.steelBright, p.steelSilver, p.steelDark);
      this._fillRoundRect(ctx, knobBack, my - 6.5 * s, 9 * s, 13 * s, 2 * s);
      this._drawSerrations(ctx, knobBack + 1.5 * s, my - 5.5 * s, 3, 2.2 * s, 11 * s, p.gunDark);
      this._drawPin(ctx, recLeft + 18 * s, my + 2 * s, 1.3 * s, p);

      // Luminous/notch iron rear & front sights
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 6 * s, my - 10 * s, 5 * s, 2.5 * s);
      ctx.fillRect(mx - 6 * s, my - 10 * s, 4 * s, 2.5 * s);
    }

  _drawPistol(ctx: CanvasRenderingContext2D, id: WeaponId, mx: number, my: number, s: number, p: ThemePalette, pose?: BarrelPose): void {
      const is1911 = id === 'm1911';
      const slideTravel = this.boltOffset * 14 * s;
      const slideBack = mx - 68 * s;
      const bShift = pose ? pose.shiftX : 0;
      const bTilt = pose ? pose.tiltRad : (-this.boltOffset * 0.085);

      // Tilting & slightly reciprocating barrel (hinged at rear hood pivot, synchronized to suppressor!)
      ctx.save();
      ctx.translate(mx - 12 * s + bShift, my);
      ctx.rotate(bTilt);
      ctx.fillStyle = this._cylGrad(ctx, -2.8 * s, 2.8 * s, p.steelBright, p.steelSilver, p.steelDark);
      ctx.fillRect(-35 * s, -2.8 * s, 47 * s, 5.6 * s);
      ctx.restore();

      // Frame & dust cover rail
      ctx.fillStyle = is1911
        ? this._cylGrad(ctx, my + 4 * s, my + 10.5 * s, p.gunLight, p.gunMid, p.gunDark)
        : p.polymer;
      ctx.fillRect(slideBack + 2 * s, my + 4.5 * s, 58 * s, 5.8 * s);
      ctx.fillRect(mx - 22 * s, my + 5 * s, 18 * s, 5.2 * s);
      if (!is1911) {
        ctx.fillStyle = p.gunDark;
        ctx.fillRect(mx - 16 * s, my + 7 * s, 3 * s, 2.5 * s);
      }

      // Ergonomic grip + magazine floorplate
      ctx.fillStyle = is1911 ? p.gunMid : p.polymer;
      ctx.beginPath();
      ctx.moveTo(slideBack + 4 * s, my + 9 * s);
      ctx.lineTo(slideBack - 8 * s, my + 42 * s);
      ctx.lineTo(slideBack + 12 * s, my + 44 * s);
      ctx.lineTo(slideBack + 22 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(slideBack - 9 * s, my + 41 * s, 21 * s, 3.5 * s);

      if (is1911) {
        // Checkered wood grip panel + grip screws
        this._drawWoodStock(ctx, [
          [slideBack + 5 * s, my + 14 * s],
          [slideBack + 17 * s, my + 14 * s],
          [slideBack + 10 * s, my + 39 * s],
          [slideBack - 4 * s, my + 38 * s]
        ], p, s);
        this._drawPin(ctx, slideBack + 10 * s, my + 18 * s, 1.4 * s, p);
        this._drawPin(ctx, slideBack + 3 * s, my + 34 * s, 1.4 * s, p);

        // Beavertail grip safety, thumb safety & spurred hammer
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(slideBack - 5.5 * s, my + 4.5 * s, 9.5 * s, 4.2 * s);
        ctx.save();
        ctx.translate(slideBack + 1 * s, my + 4 * s);
        ctx.rotate(-0.15 - this.hammerCock * 0.95);
        ctx.fillStyle = p.steelBright;
        ctx.fillRect(-6.5 * s, -4.2 * s, 6.5 * s, 3.6 * s);
        ctx.restore();
      } else {
        this._drawSerrations(ctx, slideBack + 4 * s, my + 16 * s, 5, 2.2 * s, 20 * s, p.gunDark);
      }

      // Slide stop pin & trigger assembly
      this._drawPin(ctx, slideBack + 22 * s, my + 7.2 * s, 1.4 * s, p);
      this._drawTriggerGuard(ctx, slideBack + 21 * s, my + 9.5 * s, 17 * s, 9 * s, s, p, is1911 ? p.gunMid : p.polymer);

      // Reciprocating Slide (beveled cylindrical gradient + serrations + port + extractor)
      const sx = slideBack - slideTravel;
      ctx.fillStyle = is1911
        ? this._cylGrad(ctx, my - 5.8 * s, my + 5 * s, p.gunMid, p.gunDark, '#0f172a')
        : this._cylGrad(ctx, my - 5.8 * s, my + 5 * s, p.gunLight, p.gunMid, p.gunDark);
      this._fillRoundRect(ctx, sx, my - 5.8 * s, 64 * s, 10.8 * s, 1.6 * s);
      ctx.fillStyle = p.gunRim;
      ctx.fillRect(sx + 1 * s, my - 5.3 * s, 62 * s, 1.3 * s);

      // Front & rear slide serrations
      this._drawSerrations(ctx, sx + 5 * s, my - 4.2 * s, 5, 2.4 * s, 7.5 * s, '#0b1017');
      if (!is1911) this._drawSerrations(ctx, sx + 45 * s, my - 4.2 * s, 4, 2.4 * s, 7.5 * s, '#0b1017');

      // Ejection port showing chamber hood + Glock 18C selector dot
      ctx.fillStyle = '#090d12';
      ctx.fillRect(sx + 24 * s, my - 5.8 * s, 14 * s, 4.2 * s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(sx + 25 * s + this.boltOffset * 2 * s, my - 5.3 * s, 10 * s, 2.8 * s);
      if (!is1911) this._drawPin(ctx, sx + 6 * s, my + 2 * s, 1.2 * s, p);

      // Rear & front combat iron sights with bright bead
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(sx + 3 * s, my - 8.5 * s, 5.5 * s, 2.7 * s);
      ctx.fillRect(sx + 57 * s, my - 8.5 * s, 4 * s, 2.7 * s);
      ctx.fillStyle = p.primary;
      ctx.fillRect(sx + 58.2 * s, my - 7.8 * s, 2 * s, 1.8 * s);
    }

  _drawMp5(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 38 * s;
      const recLeft = recRight - 70 * s;

      // Collapsible A3 dual steel rods + rubber buttpad
      ctx.fillStyle = this._cylGrad(ctx, my - 1.5 * s, my + 2 * s, p.steelBright, p.steelSilver, p.steelDark);
      ctx.fillRect(recLeft - 44 * s, my - 1.5 * s, 44 * s, 3.2 * s);
      ctx.fillStyle = p.polymer;
      this._fillRoundRect(ctx, recLeft - 51 * s, my - 5 * s, 8 * s, 25 * s, 2 * s);
      this._drawSerrations(ctx, recLeft - 49 * s, my - 3 * s, 2, 2.5 * s, 20 * s, p.gunDark);

      // Contoured Navy trigger housing, safety selector & pistol grip
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 8 * s, my + 8 * s);
      ctx.lineTo(recLeft + 2 * s, my + 31 * s);
      ctx.lineTo(recLeft + 15 * s, my + 32 * s);
      ctx.lineTo(recLeft + 22 * s, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 22 * s, my + 8.5 * s, 16 * s, 9 * s, s, p, p.polymer);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recLeft + 14 * s, my + 4.5 * s, 7 * s, 2.2 * s);

      // Curved 30rd 9mm magazine with rib spine & paddle mag release
      ctx.fillStyle = p.gunDark;
      ctx.beginPath();
      ctx.moveTo(recRight - 15 * s, my + 8 * s);
      ctx.quadraticCurveTo(recRight - 11 * s, my + 29 * s, recRight - 1 * s, my + 41 * s);
      ctx.lineTo(recRight + 8 * s, my + 38 * s);
      ctx.quadraticCurveTo(recRight - 1 * s, my + 24 * s, recRight - 3 * s, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = p.gunLight;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(recRight - 9 * s, my + 12 * s);
      ctx.quadraticCurveTo(recRight - 6 * s, my + 26 * s, recRight + 2 * s, my + 37 * s);
      ctx.stroke();

      // Cylindrical stamped upper receiver + cocking tube + charging handle
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 8.5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 7.5 * s, recRight - recLeft + 4 * s, 16 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 9.5 * s, my - 3.5 * s, p.gunMid, p.gunDark, '#090d12');
      ctx.fillRect(recRight, my - 9.5 * s, 28 * s, 5.5 * s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recRight + 20 * s, my - 11.5 * s, 4 * s, 3 * s);
      // Reciprocating bolt & pins
      ctx.fillStyle = '#090d12';
      ctx.fillRect(recRight - 30 * s, my - 4.5 * s, 18 * s, 5 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 28 * s - this.boltOffset * 10 * s, my - 4 * s, 13 * s, 4 * s);
      this._drawPin(ctx, recLeft + 4 * s, my + 3 * s, 1.5 * s, p);
      this._drawPin(ctx, recRight - 3 * s, my + 4 * s, 1.4 * s, p);

      // Tropical angled polymer handguard with grip contour
      ctx.fillStyle = p.polymerLight;
      ctx.beginPath();
      ctx.moveTo(recRight, my - 2.5 * s);
      ctx.lineTo(mx - 12 * s, my - 1 * s);
      ctx.lineTo(mx - 12 * s, my + 8.5 * s);
      ctx.lineTo(recRight, my + 10.5 * s);
      ctx.closePath();
      ctx.fill();

      // Shaded cylindrical 3-lug barrel + hooded front sight & diopter drum
      this._drawBarrelTube(ctx, mx - 13 * s, my, 13 * s, 2.3 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(mx - 13 * s, my - 11.5 * s, 6 * s, 9.5 * s);
      ctx.fillRect(recLeft + 10 * s, my - 11.5 * s, 7.5 * s, 4.2 * s);
      ctx.fillStyle = p.primary;
      ctx.fillRect(mx - 10.5 * s, my - 10 * s, 1.8 * s, 2.5 * s);
    }

  _drawVector(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 18 * s;
      const recLeft = recRight - 80 * s;

      // Skeletonized folding stock with steel hinge block & rubber pad
      ctx.fillStyle = p.polymerLight;
      ctx.fillRect(recLeft - 42 * s, my - 4.5 * s, 42 * s, 5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 6 * s, my - 5.5 * s, 6 * s, 11 * s);
      this._drawPin(ctx, recLeft - 3 * s, my, 1.4 * s, p);
      ctx.fillStyle = p.polymer;
      this._fillRoundRect(ctx, recLeft - 47 * s, my - 5.5 * s, 7.5 * s, 26 * s, 2 * s);
      ctx.beginPath();
      ctx.moveTo(recLeft - 40 * s, my + 16 * s);
      ctx.lineTo(recLeft - 2 * s, my + 4 * s);
      ctx.lineTo(recLeft - 2 * s, my + 8.5 * s);
      ctx.lineTo(recLeft - 40 * s, my + 20.5 * s);
      ctx.closePath();
      ctx.fill();

      // Geometric upper receiver + full Picatinny top rail + compact reflex optic
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 9 * s, p.polymerLight, p.polymer, p.gunDark);
      this._fillRoundRect(ctx, recLeft, my - 7 * s, recRight - recLeft + 6 * s, 16 * s, 1.5 * s);
      this._drawPicatinnyRail(ctx, recLeft + 2 * s, my - 10 * s, recRight - recLeft + 2 * s, 3 * s, s, p);
      this._drawOptic(ctx, 'reflex', recLeft + 24 * s, my - 17 * s, s, p);
      this._drawPin(ctx, recLeft + 18 * s, my + 3 * s, 1.4 * s, p);
      this._drawPin(ctx, recRight - 6 * s, my + 3 * s, 1.4 * s, p);

      // Stepped Super-V downward recoil housing with side vents & angled magwell
      ctx.fillStyle = this._cylGrad(ctx, my + 8 * s, my + 30 * s, p.polymerLight, p.polymer, p.gunDark);
      ctx.beginPath();
      ctx.moveTo(recLeft + 26 * s, my + 8 * s);
      ctx.lineTo(recLeft + 46 * s, my + 30 * s);
      ctx.lineTo(recRight + 4 * s, my + 26.5 * s);
      ctx.lineTo(recRight + 6 * s, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 46 * s, my + 14 * s, 12 * s, 5 * s); // recessed vent slot

      // Extended Glock .45 stick magazine with brass witness holes
      ctx.fillStyle = this._cylGrad(ctx, my + 26 * s, my + 46 * s, p.gunMid, p.gunDark, '#090d12');
      ctx.beginPath();
      ctx.moveTo(recRight - 14 * s, my + 26 * s);
      ctx.lineTo(recRight - 6 * s, my + 47 * s);
      ctx.lineTo(recRight + 4 * s, my + 44.5 * s);
      ctx.lineTo(recRight - 3 * s, my + 26 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.brass;
      ctx.fillRect(recRight - 7 * s, my + 34 * s, 2 * s, 2 * s);
      ctx.fillRect(recRight - 5.5 * s, my + 39 * s, 2 * s, 2 * s);

      // Pistol grip + trigger guard + safety
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 2 * s, my + 8 * s);
      ctx.lineTo(recLeft - 5 * s, my + 31 * s);
      ctx.lineTo(recLeft + 7 * s, my + 32 * s);
      ctx.lineTo(recLeft + 14 * s, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 14 * s, my + 8.5 * s, 15 * s, 8.5 * s, s, p, p.polymer);

      // Low-bore shaded barrel + reciprocating bolt/charging handle
      this._drawBarrelTube(ctx, recRight + 6 * s, my, 12 * s, 2.4 * s, p, this.barrelHeat);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 22 * s - this.boltOffset * 8 * s, my - 3.5 * s, 12 * s, 3.8 * s);
    }

  _drawM4a1(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, hasCan: boolean): void {
      const barrelLen = 54 * s;
      const recRight = mx - barrelLen;
      const recLeft = recRight - 66 * s;

      // Collapsible SOPMOD stock on shaded cylindrical buffer tube + castle nut
      this._drawBarrelTube(ctx, recLeft - 42 * s, my - 1 * s, 42 * s, 3.2 * s, p, 0);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 5 * s, my - 5 * s, 4 * s, 8 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 4.5 * s, my + 20 * s, p.polymerLight, p.polymer, p.gunDark);
      ctx.beginPath();
      ctx.moveTo(recLeft - 14 * s, my - 4.5 * s);
      ctx.lineTo(recLeft - 52 * s, my - 3.5 * s);
      ctx.lineTo(recLeft - 55 * s, my + 21 * s);
      ctx.lineTo(recLeft - 38 * s, my + 21 * s);
      ctx.lineTo(recLeft - 14 * s, my + 7.5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 56 * s, my - 3.5 * s, 3 * s, 24.5 * s);

      // Textured A2 pistol grip, trigger guard & curved ribbed STANAG magazine
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 8 * s, my + 9 * s);
      ctx.lineTo(recLeft + 1 * s, my + 32 * s);
      ctx.lineTo(recLeft + 13 * s, my + 33 * s);
      ctx.lineTo(recLeft + 20 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 20 * s, my + 9.5 * s, 16 * s, 8.5 * s, s, p, p.gunDark);

      ctx.fillStyle = this._cylGrad(ctx, my + 9 * s, my + 38 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.beginPath();
      ctx.moveTo(recRight - 22 * s, my + 9 * s);
      ctx.lineTo(recRight - 17 * s, my + 38 * s);
      ctx.lineTo(recRight - 5 * s, my + 36 * s);
      ctx.lineTo(recRight - 8 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      this._drawSerrations(ctx, recRight - 18 * s, my + 14 * s, 2, 4.5 * s, 19 * s, p.gunDark);

      // Upper + Lower Forged Receiver with shell deflector, pins & reciprocating BCG
      ctx.fillStyle = this._cylGrad(ctx, my - 7.2 * s, my + 2 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 7.2 * s, recRight - recLeft, 9.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft, my + 2 * s, recRight - recLeft, 8 * s);
      this._drawPin(ctx, recLeft + 8 * s, my + 5 * s, 1.4 * s, p);
      this._drawPin(ctx, recRight - 6 * s, my + 5 * s, 1.4 * s, p);
      ctx.fillStyle = p.gunLight;
      ctx.fillRect(recLeft + 20 * s, my - 4.5 * s, 4 * s, 5 * s); // brass deflector / forward assist stub

      const portX = recRight - 34 * s;
      ctx.fillStyle = '#090d12';
      ctx.fillRect(portX, my - 4.8 * s, 18 * s, 5.5 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 4.5 * s, my + 0.5 * s, p.steelBright, p.steelSilver, p.steelDark);
      ctx.fillRect(portX + 2 * s - this.boltOffset * 10 * s, my - 4.2 * s, 12.5 * s, 4.5 * s);

      // Picatinny top rail & EOTech holographic optic with glass glint
      this._drawPicatinnyRail(ctx, recLeft + 4 * s, my - 9.5 * s, recRight - recLeft + 26 * s, 2.5 * s, s, p);
      this._drawOptic(ctx, 'eotech', recLeft + 20 * s, my - 18.5 * s, s, p);

      // Vented quad-rail handguard
      const hgLen = 32 * s;
      ctx.fillStyle = this._cylGrad(ctx, my - 6.8 * s, my + 6.8 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recRight, my - 6.8 * s, hgLen, 13.6 * s);
      this._drawSerrations(ctx, recRight + 3 * s, my - 3.5 * s, 6, 4.5 * s, 7 * s, p.gunDark);

      // Triangular A2 front sight tower / gas block + bayonet lug
      const fsX = recRight + hgLen;
      ctx.fillStyle = p.gunDark;
      ctx.beginPath();
      ctx.moveTo(fsX, my - 2 * s);
      ctx.lineTo(fsX + 3 * s, my - 14.5 * s);
      ctx.lineTo(fsX + 7 * s, my - 14.5 * s);
      ctx.lineTo(fsX + 10 * s, my - 2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(fsX + 3 * s, my + 2 * s, 5 * s, 4 * s);

      // Shaded step-cut barrel + heat glow + A2 birdcage
      const bStart = recRight + hgLen;
      const bEnd = hasCan ? mx : mx - 8 * s;
      this._drawBarrelTube(ctx, bStart, my, bEnd - bStart, 2.4 * s, p, this.barrelHeat);
      if (!hasCan) {
        ctx.fillStyle = this._cylGrad(ctx, my - 3.5 * s, my + 3.5 * s, p.gunLight, p.gunMid, p.gunDark);
        ctx.fillRect(mx - 8 * s, my - 3.4 * s, 8 * s, 6.8 * s);
        this._drawSerrations(ctx, mx - 5.5 * s, my - 2.6 * s, 2, 2.5 * s, 5.2 * s, '#090d12');
      }
    }

  _drawAk47(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, hasCan: boolean): void {
      const recRight = mx - 68 * s;
      const recLeft = recRight - 66 * s;

      // Laminated walnut buttstock + steel buttplate + sling swivel
      this._drawWoodStock(ctx, [
        [recLeft, my - 3 * s],
        [recLeft - 52 * s, my + 4 * s],
        [recLeft - 54 * s, my + 23 * s],
        [recLeft - 40 * s, my + 22 * s],
        [recLeft, my + 9.5 * s]
      ], p, s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 55 * s, my + 4 * s, 2.5 * s, 19 * s);

      // Checkered Bakelite/wood grip & trigger guard
      this._drawWoodStock(ctx, [
        [recLeft + 10 * s, my + 9 * s],
        [recLeft + 22 * s, my + 9 * s],
        [recLeft + 14 * s, my + 33 * s],
        [recLeft + 2 * s, my + 32 * s]
      ], p, s);
      this._drawTriggerGuard(ctx, recLeft + 22 * s, my + 9 * s, 15 * s, 8 * s, s, p, p.gunDark);

      // Iconic curved stamped 7.62 banana magazine with vertical ribs
      ctx.fillStyle = this._cylGrad(ctx, my + 9 * s, my + 43 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.beginPath();
      ctx.moveTo(recRight - 22 * s, my + 9 * s);
      ctx.quadraticCurveTo(recRight - 16 * s, my + 30 * s, recRight - 2 * s, my + 43 * s);
      ctx.lineTo(recRight + 10 * s, my + 37 * s);
      ctx.quadraticCurveTo(recRight - 4 * s, my + 24 * s, recRight - 8 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = p.gunDark;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(recRight - 14 * s, my + 12 * s);
      ctx.quadraticCurveTo(recRight - 9 * s, my + 27 * s, recRight + 3 * s, my + 39 * s);
      ctx.stroke();

      // Riveted stamped receiver, selector dimple, ribbed top cover & tangent rear sight
      ctx.fillStyle = this._cylGrad(ctx, my - 6.5 * s, my + 9.5 * s, p.gunMid, p.gunDark, '#0f172a');
      ctx.fillRect(recLeft, my - 6.5 * s, recRight - recLeft, 16 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 9.5 * s, my - 5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft + 2 * s, my - 9.2 * s, recRight - recLeft - 8 * s, 3.6 * s);
      this._drawPin(ctx, recLeft + 5 * s, my + 5 * s, 1.3 * s, p);
      this._drawPin(ctx, recRight - 6 * s, my + 5 * s, 1.4 * s, p);
      ctx.fillStyle = p.gunLight;
      ctx.fillRect(recRight - 10 * s, my - 11.2 * s, 9 * s, 2.5 * s); // tangent rear sight

      // Hooked reciprocating steel charging handle
      const chX = recRight - 24 * s - this.boltOffset * 13 * s;
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(chX, my - 3.5 * s, 15 * s, 4 * s);
      ctx.fillRect(chX, my - 6.2 * s, 3.5 * s, 6.7 * s);

      // Split walnut handguard + elevated shaded gas tube + 45° gas block + cleaning rod
      this._drawWoodStock(ctx, [
        [recRight, my - 7.5 * s],
        [recRight + 34 * s, my - 7.5 * s],
        [recRight + 34 * s, my + 6.5 * s],
        [recRight, my + 6.5 * s]
      ], p, s);
      ctx.fillStyle = p.gunMid;
      ctx.beginPath();
      ctx.moveTo(recRight + 34 * s, my - 6.5 * s);
      ctx.lineTo(recRight + 45 * s, my - 6.5 * s);
      ctx.lineTo(recRight + 41 * s, my - 1 * s);
      ctx.lineTo(recRight + 34 * s, my - 1 * s);
      ctx.closePath();
      ctx.fill();

      // Shaded cylindrical barrel + under-barrel cleaning rod + hooded front sight + slant brake
      this._drawBarrelTube(ctx, recRight + 34 * s, my, 34 * s, 2.4 * s, p, this.barrelHeat);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recRight + 34 * s, my + 3.8 * s, 24 * s, 1.4 * s);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(mx - 12 * s, my - 11.5 * s, 4.2 * s, 9.5 * s);
      if (!hasCan) {
        ctx.beginPath();
        ctx.moveTo(mx - 7 * s, my - 3 * s);
        ctx.lineTo(mx, my - 1 * s);
        ctx.lineTo(mx - 2 * s, my + 3.5 * s);
        ctx.lineTo(mx - 7 * s, my + 3.5 * s);
        ctx.closePath();
        ctx.fill();
      }
    }

  _drawBenelliM4(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 74 * s;
      const recLeft = recRight - 60 * s;

      // Tactical pistol-grip stock with cheek weld + thick rubber recoil pad + sling slot
      ctx.fillStyle = this._cylGrad(ctx, my - 2.5 * s, my + 24 * s, p.polymerLight, p.polymer, p.gunDark);
      ctx.beginPath();
      ctx.moveTo(recLeft, my - 2 * s);
      ctx.lineTo(recLeft - 52 * s, my + 2 * s);
      ctx.lineTo(recLeft - 54 * s, my + 23.5 * s);
      ctx.lineTo(recLeft - 40 * s, my + 23.5 * s);
      ctx.lineTo(recLeft - 14 * s, my + 12 * s);
      ctx.lineTo(recLeft, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 55 * s, my + 2 * s, 3.5 * s, 21.5 * s);

      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 2 * s, my + 8 * s);
      ctx.lineTo(recLeft - 7 * s, my + 29 * s);
      ctx.lineTo(recLeft + 4 * s, my + 30.5 * s);
      ctx.lineTo(recLeft + 12 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 12 * s, my + 9 * s, 16 * s, 8.5 * s, s, p, p.gunDark);

      // Heavy 12ga contoured receiver + top Picatinny rail + ghost ring sight + pins + knurled handle
      ctx.fillStyle = this._cylGrad(ctx, my - 7 * s, my + 9.5 * s, p.gunLight, p.gunMid, p.gunDark);
      this._fillRoundRect(ctx, recLeft, my - 6.8 * s, recRight - recLeft, 16.3 * s, 1.5 * s);
      this._drawPicatinnyRail(ctx, recLeft + 16 * s, my - 9 * s, recRight - recLeft - 18 * s, 2.2 * s, s, p);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recLeft + 5 * s, my - 10.5 * s, 8 * s, 3.8 * s);
      ctx.fillStyle = '#090d12';
      ctx.fillRect(recRight - 28 * s, my - 3.5 * s, 22 * s, 5.2 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 24 * s - this.boltOffset * 13 * s, my - 3 * s, 16 * s, 4.4 * s);
      this._drawPin(ctx, recLeft + 14 * s, my + 5.5 * s, 1.4 * s, p);
      this._drawPin(ctx, recLeft + 34 * s, my + 5.5 * s, 1.4 * s, p);

      // Ribbed tactical split forend + shaded long 7rd mag tube + barrel clamp
      ctx.fillStyle = this._cylGrad(ctx, my - 1 * s, my + 10.5 * s, p.polymerLight, p.polymer, p.gunDark);
      this._fillRoundRect(ctx, recRight, my - 1 * s, 34 * s, 11.5 * s, 2 * s);
      this._drawSerrations(ctx, recRight + 5 * s, my + 1 * s, 5, 4.5 * s, 8 * s, p.gunDark);
      this._drawBarrelTube(ctx, recRight + 34 * s, my + 6 * s, 34 * s, 2.4 * s, p, 0);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 12 * s, my - 4.2 * s, 4.5 * s, 13.5 * s);

      // Shaded heavy 18.5" 12ga barrel + winged front post
      this._drawBarrelTube(ctx, recRight, my, 74 * s, 3.3 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(mx - 6 * s, my - 8.5 * s, 4 * s, 5.5 * s);
      ctx.fillStyle = p.primary;
      ctx.fillRect(mx - 5 * s, my - 7.8 * s, 1.8 * s, 2 * s);
    }

  _drawAa12(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 30 * s;
      const recLeft = recRight - 110 * s;

      // Monolithic split-shell polymer body with buttpad & molded grip flutes
      ctx.fillStyle = this._cylGrad(ctx, my - 5 * s, my + 14.5 * s, p.polymerLight, p.polymer, p.gunDark);
      ctx.beginPath();
      ctx.moveTo(recLeft - 38 * s, my - 4 * s);
      ctx.lineTo(recRight + 6 * s, my - 5 * s);
      ctx.lineTo(recRight + 6 * s, my + 14 * s);
      ctx.lineTo(recLeft - 14 * s, my + 14 * s);
      ctx.lineTo(recLeft - 42 * s, my + 24.5 * s);
      ctx.lineTo(recLeft - 44 * s, my - 2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 45 * s, my - 2 * s, 3 * s, 26.5 * s);
      ctx.strokeStyle = p.gunLight;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(recLeft - 12 * s, my + 4 * s);
      ctx.lineTo(recRight + 4 * s, my + 4 * s);
      ctx.stroke();

      // Raised sight channel + rear peep & front blade + molded handguard ribs
      ctx.fillStyle = p.gunLight;
      ctx.fillRect(recLeft + 26 * s, my - 10.5 * s, 68 * s, 5.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 27 * s, my - 13 * s, 5 * s, 2.5 * s);
      ctx.fillRect(recRight - 18 * s, my - 13 * s, 4 * s, 2.5 * s);
      this._drawSerrations(ctx, recRight - 22 * s, my + 6 * s, 5, 4.2 * s, 6.5 * s, p.gunDark);

      // Pistol grip + trigger guard
      ctx.fillStyle = p.gunDark;
      ctx.beginPath();
      ctx.moveTo(recLeft + 26 * s, my + 13 * s);
      ctx.lineTo(recLeft + 18 * s, my + 35.5 * s);
      ctx.lineTo(recLeft + 30 * s, my + 35.5 * s);
      ctx.lineTo(recLeft + 38 * s, my + 13 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 38 * s, my + 13.5 * s, 14 * s, 7.5 * s, s, p, p.gunDark);

      // Detailed 20rd circular drum magazine with radial ribs, rivets & winding key
      const drumX = recRight - 22 * s;
      const drumY = my + 26 * s;
      const drumR = Math.max(4, 19 * s);
      ctx.fillStyle = this._cylGrad(ctx, drumY - drumR, drumY + drumR, p.gunMid, p.gunDark, '#090d12');
      ctx.beginPath();
      ctx.arc(drumX, drumY, drumR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.gunLight;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(drumX, drumY, Math.max(2, drumR * 0.65), 0, Math.PI * 2);
      ctx.stroke();
      this._drawPin(ctx, drumX, drumY, 3 * s, p);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(drumX - 6 * s, drumY - 1.5 * s, 12 * s, 3 * s);

      // Exposed stainless bolt handle & heavy shaded 12ga barrel
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 36 * s - this.boltOffset * 12 * s, my - 2.5 * s, 15 * s, 4 * s);
      this._drawBarrelTube(ctx, recRight + 6 * s, my, 24 * s, 3.5 * s, p, this.barrelHeat);
    }

  _drawMg42(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 76 * s;
      const recLeft = recRight - 66 * s;

      // Contoured wooden buttstock with buffer collar + sling eyelet
      this._drawWoodStock(ctx, [
        [recLeft, my - 3 * s],
        [recLeft - 46 * s, my + 1 * s],
        [recLeft - 48 * s, my + 20 * s],
        [recLeft - 32 * s, my + 19 * s],
        [recLeft, my + 10 * s]
      ], p, s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 49 * s, my + 1 * s, 2.5 * s, 19 * s);

      // Bakelite grip & trigger housing
      ctx.fillStyle = p.gunDark;
      ctx.beginPath();
      ctx.moveTo(recLeft + 10 * s, my + 9 * s);
      ctx.lineTo(recLeft + 2 * s, my + 30.5 * s);
      ctx.lineTo(recLeft + 13 * s, my + 31.5 * s);
      ctx.lineTo(recLeft + 21 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 21 * s, my + 9.5 * s, 15 * s, 8 * s, s, p, p.gunDark);

      // Dangling metallic-linked 7.92mm brass belt with copper bullets
      const jY = this.beltJitter * 2.5 * Math.sin(this.shotsFired * 1.9);
      for (let b = 0; b < 5; b++) {
        const bx = recRight - 15 * s + b * 1.2 * s;
        const by = my + 9 * s + b * 5.2 * s + jY;
        ctx.fillStyle = p.brass;
        ctx.fillRect(bx, by, 7 * s, 3.2 * s);
        ctx.fillStyle = p.copper;
        ctx.fillRect(bx + 7 * s, by + 0.5 * s, 3 * s, 2.2 * s);
      }

      // Stamped rectangular receiver, top feed cover, AA flip sight & charging handle
      ctx.fillStyle = this._cylGrad(ctx, my - 6.2 * s, my + 10 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 6.2 * s, recRight - recLeft, 16.2 * s);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recLeft + 18 * s, my - 9.5 * s, recRight - recLeft - 20 * s, 3.6 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight - 14 * s, my - 13 * s, 2 * s, 4 * s); // AA sight
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 22 * s - this.boltOffset * 12 * s, my - 3 * s, 14 * s, 4 * s);

      // Shaded perforated square barrel shroud + cooling slots + inner thermal barrel glow
      ctx.fillStyle = this._cylGrad(ctx, my - 5.8 * s, my + 5.8 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recRight, my - 5.8 * s, 64 * s, 11.6 * s);
      ctx.fillStyle = p.bg;
      for (let slot = 0; slot < 6; slot++) {
        ctx.fillRect(recRight + (6 + slot * 9.5) * s, my - 2.3 * s, 5.5 * s, 4.6 * s);
      }
      if (this.barrelHeat > 0.04) {
        ctx.fillStyle = 'rgba(251, 146, 60, ' + (this.barrelHeat * 0.52).toFixed(3) + ')';
        ctx.fillRect(recRight, my - 4 * s, 64 * s, 8 * s);
      }

      // Folded twin bipod legs + hinge
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 10 * s, my + 6.5 * s, 42 * s, 3.2 * s);
      this._drawPin(ctx, recRight + 52 * s, my + 8 * s, 1.8 * s, p);

      // Shaded conical recoil-booster muzzle reciprocating slightly inside flash cone
      ctx.fillStyle = this._cylGrad(ctx, my - 5 * s, my + 5 * s, p.gunLight, p.gunDark, '#090d12');
      ctx.beginPath();
      ctx.moveTo(mx - 12 * s + bShift * 0.4, my - 5.2 * s);
      ctx.lineTo(mx + bShift * 0.4, my - 3.2 * s);
      ctx.lineTo(mx + bShift * 0.4, my + 3.2 * s);
      ctx.lineTo(mx - 12 * s + bShift * 0.4, my + 5.2 * s);
      ctx.closePath();
      ctx.fill();
      if (bShift !== 0) {
        this._drawBarrelTube(ctx, recRight + 64 * s, my, Math.max(0.5, 4 * s + bShift * 0.4), 2.5 * s, p, this.barrelHeat);
      }
    }

  _drawM134(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const clusterLen = 84 * s;
      const housingRight = mx - clusterLen;
      const housingLeft = housingRight - 68 * s;
      const clusterRadius = 8.5 * s;
      const centerY = my + clusterRadius;

      // Ribbed feeder-delinker housing + cylindrical electric motor atop + mounting bolts
      ctx.fillStyle = this._cylGrad(ctx, centerY - 13 * s, centerY + 13 * s, p.gunMid, p.gunDark, '#090d12');
      this._fillRoundRect(ctx, housingLeft, centerY - 13 * s, 68 * s, 26 * s, 2 * s);
      ctx.fillStyle = this._cylGrad(ctx, centerY - 19 * s, centerY - 11 * s, p.gunLight, p.gunMid, p.gunDark);
      this._fillRoundRect(ctx, housingLeft + 8 * s, centerY - 19 * s, 48 * s, 8 * s, 2 * s);
      this._drawSerrations(ctx, housingLeft + 16 * s, centerY - 18 * s, 5, 4 * s, 6 * s, p.gunDark);
      this._drawPin(ctx, housingLeft + 6 * s, centerY + 8 * s, 1.5 * s, p);
      this._drawPin(ctx, housingRight - 6 * s, centerY + 8 * s, 1.5 * s, p);

      // Twin spade handles with crossbar trigger bar
      ctx.strokeStyle = p.gunLight;
      ctx.lineWidth = Math.max(2, 2.6 * s);
      ctx.beginPath();
      ctx.moveTo(housingLeft, centerY - 8 * s);
      ctx.lineTo(housingLeft - 15 * s, centerY - 8 * s);
      ctx.lineTo(housingLeft - 15 * s, centerY + 10 * s);
      ctx.lineTo(housingLeft, centerY + 10 * s);
      ctx.stroke();
      ctx.fillStyle = p.amber;
      ctx.fillRect(housingLeft - 16 * s, centerY - 3 * s, 3 * s, 6 * s);

      // Armored belt feed chute
      ctx.fillStyle = this._cylGrad(ctx, centerY + 12 * s, centerY + 26 * s, p.gunMid, p.gunDark, '#090d12');
      ctx.fillRect(housingLeft + 26 * s, centerY + 12 * s, 18 * s, 14 * s);

      // 6 depth-sorted cylindrical shaded steel barrels rotating smoothly
      const barrels: { depth: number; yOff: number }[] = [];
      for (let k = 0; k < 6; k++) {
        const ang = this.barrelSpinAngle + (k * Math.PI) / 3;
        barrels.push({ depth: Math.cos(ang), yOff: Math.sin(ang) * clusterRadius });
      }
      barrels.sort((a, b) => {
        return a.depth - b.depth;
      });

      for (let i = 0; i < barrels.length; i++) {
        const br = barrels[i];
        const by = centerY + br.yOff;
        const hh = Math.max(1.1, 1.9 * s);
        ctx.fillStyle = br.depth > 0
          ? this._cylGrad(ctx, by - hh, by + hh, p.steelBright, p.gunLight, p.gunDark)
          : this._cylGrad(ctx, by - hh, by + hh, p.gunMid, p.gunDark, '#090d12');
        ctx.fillRect(housingRight, by - hh, clusterLen, hh * 2);
        if (this.barrelHeat > 0.04) {
          ctx.fillStyle = 'rgba(249, 115, 22, ' + (this.barrelHeat * 0.55).toFixed(3) + ')';
          ctx.fillRect(housingRight, by - hh, clusterLen, hh * 2);
        }
      }

      // Bolted mid-clamp & vented muzzle flash-suppressor clamp
      ctx.fillStyle = this._cylGrad(ctx, centerY - clusterRadius - 3 * s, centerY + clusterRadius + 3 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(housingRight + 26 * s, centerY - clusterRadius - 3 * s, 6.5 * s, (clusterRadius + 3 * s) * 2);
      ctx.fillRect(mx - 10 * s, centerY - clusterRadius - 3 * s, 7.5 * s, (clusterRadius + 3 * s) * 2);
      this._drawPin(ctx, housingRight + 29 * s, centerY, 1.3 * s, p);
      this._drawPin(ctx, mx - 6.5 * s, centerY, 1.3 * s, p);
    }

  _drawFlintlock(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const breechX = mx - 118 * s;
      const wristX = breechX - 20 * s;

      // Contoured walnut full-stock + cheekpiece with grain shading
      this._drawWoodStock(ctx, [
        [mx - 10 * s, my + 1.5 * s],
        [mx - 10 * s, my + 6.5 * s],
        [breechX, my + 8.5 * s],
        [wristX, my + 12.5 * s],
        [wristX - 48 * s, my + 27 * s],
        [wristX - 50 * s, my + 5.5 * s],
        [wristX - 24 * s, my + 2.5 * s],
        [wristX, my + 2 * s],
        [breechX, my - 1 * s]
      ], p, s);

      // Brass buttplate, nosecap, 3 contoured barrel bands & ramrod pipes
      ctx.fillStyle = this._cylGrad(ctx, my + 5 * s, my + 27 * s, p.brassLight, p.brass, p.brassDark);
      ctx.fillRect(wristX - 51.5 * s, my + 5 * s, 3.6 * s, 22 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 3.6 * s, my + 7.5 * s, p.brassLight, p.brass, p.brassDark);
      ctx.fillRect(mx - 12 * s, my - 3.0 * s, 4.2 * s, 9.8 * s);
      ctx.fillRect(mx - 36 * s, my - 3.2 * s, 3.6 * s, 10.2 * s);
      ctx.fillRect(mx - 72 * s, my - 3.4 * s, 3.6 * s, 10.6 * s);
      ctx.fillRect(mx - 104 * s, my - 3.6 * s, 3.6 * s, 11 * s);

      // Wooden ramrod & brass tip tucked beneath forestock
      ctx.fillStyle = p.woodDark;
      ctx.fillRect(mx - 106 * s, my + 6.2 * s, 94 * s, 2.2 * s);
      ctx.fillStyle = p.brass;
      ctx.fillRect(mx - 12 * s, my + 6.2 * s, 4 * s, 2.4 * s);

      // Shaded tapered octagonal iron barrel
      ctx.fillStyle = this._cylGrad(ctx, my - 4 * s, my + 4 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.beginPath();
      ctx.moveTo(breechX - 4 * s, my - 3.9 * s);
      ctx.lineTo(mx, my - 2.3 * s);
      ctx.lineTo(mx, my + 2.3 * s);
      ctx.lineTo(breechX - 4 * s, my + 3.9 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.gunRim;
      ctx.fillRect(breechX - 2 * s, my - 2.8 * s, 114 * s, Math.max(0.8, 1.1 * s));

      // Ornate brass trigger guard & steel trigger
      this._drawTriggerGuard(ctx, breechX - 23 * s, my + 9.5 * s, 21 * s, 10.5 * s, s, p, p.brass);

      // S-curved steel side lockplate with lock screws, brass flashpan, frizzen & flint cock
      ctx.fillStyle = this._cylGrad(ctx, my + 0.5 * s, my + 7.5 * s, p.steelBright, p.steelSilver, p.steelDark);
      this._fillRoundRect(ctx, breechX - 13 * s, my + 0.8 * s, 27 * s, 6.8 * s, 2.5 * s);
      this._drawPin(ctx, breechX - 8 * s, my + 4 * s, 1.1 * s, p);
      this._drawPin(ctx, breechX + 10 * s, my + 4 * s, 1.1 * s, p);
      ctx.fillStyle = p.brass;
      ctx.fillRect(breechX + 3 * s, my + 1 * s, 7 * s, 2.5 * s);

      const frizzenOpen = this.hammerCock * 0.48;
      ctx.save();
      ctx.translate(breechX + 10 * s, my + 2 * s);
      ctx.rotate(frizzenOpen);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(-1.5 * s, -9.5 * s, 3.2 * s, 9.5 * s);
      ctx.restore();

      ctx.save();
      ctx.translate(breechX - 3 * s, my + 3 * s);
      ctx.rotate(-0.1 - this.hammerCock * 0.72);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(-3 * s, -12.5 * s, 4.2 * s, 12.5 * s);
      ctx.fillStyle = p.amber;
      ctx.fillRect(0, -12 * s, 5.2 * s, 3.4 * s);
      ctx.restore();
    }

  _drawSharps(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 80 * s;
      const recLeft = recRight - 36 * s;

      // Contoured walnut buttstock + curved steel shotgun buttplate + tang peep sight
      this._drawWoodStock(ctx, [
        [recLeft, my - 2 * s],
        [recLeft - 52 * s, my + 3 * s],
        [recLeft - 55 * s, my + 25 * s],
        [recLeft - 42 * s, my + 24 * s],
        [recLeft, my + 10 * s]
      ], p, s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recLeft - 55.5 * s, my + 3 * s, 3 * s, 22 * s);
      ctx.fillRect(recLeft - 10 * s, my - 9 * s, 2 * s, 7 * s);

      // Walnut forearm with pewter nosecap + barrel band
      this._drawWoodStock(ctx, [
        [recRight, my + 2 * s],
        [recRight + 38 * s, my + 2 * s],
        [recRight + 38 * s, my + 9.5 * s],
        [recRight, my + 9.5 * s]
      ], p, s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight + 36 * s, my + 2 * s, 5 * s, 7.6 * s);

      // Heavy shaded octagonal barrel + buckhorn rear + globe front sight
      this._drawBarrelTube(ctx, recRight, my, mx - recRight, 3.8 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 22 * s, my - 6.8 * s, 6 * s, 3.2 * s);
      ctx.fillRect(mx - 7 * s, my - 6.8 * s, 4 * s, 3.2 * s);

      // Beveled case-hardened receiver + sliding steel breechblock + receiver pins
      ctx.fillStyle = this._cylGrad(ctx, my - 5.5 * s, my + 11.5 * s, p.steelSilver, p.gunMid, p.gunDark);
      this._fillRoundRect(ctx, recLeft, my - 5.5 * s, recRight - recLeft, 17 * s, 1.5 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 4.5 * s, my + 6 * s, p.steelBright, p.steelSilver, p.steelDark);
      ctx.fillRect(recRight - 14 * s, my - 4.5 * s + this.boltOffset * 7 * s, 10.5 * s, 10.5 * s);
      this._drawPin(ctx, recRight - 5 * s, my + 7 * s, 1.4 * s, p);
      this._drawPin(ctx, recLeft + 11 * s, my + 6.5 * s, 1.3 * s, p);

      // Sculpted underlever + set triggers
      ctx.save();
      ctx.translate(recRight - 8 * s, my + 11 * s);
      ctx.rotate(this.boltOffset * 0.55);
      ctx.strokeStyle = p.gunMid;
      ctx.lineWidth = Math.max(1.5, 2.3 * s);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-22 * s, 10.5 * s);
      ctx.lineTo(-29 * s, 4 * s);
      ctx.lineTo(-10 * s, 0);
      ctx.stroke();
      ctx.restore();

      // External curved hammer
      ctx.save();
      ctx.translate(recLeft + 7 * s, my + 1 * s);
      ctx.rotate(-0.15 - this.hammerCock * 0.78);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(-3.2 * s, -8.8 * s, 4.2 * s, 8.8 * s);
      ctx.restore();
    }

  _drawWin1894(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 76 * s;
      const recLeft = recRight - 42 * s;

      // Straight-grip walnut buttstock + curved steel crescent buttplate
      this._drawWoodStock(ctx, [
        [recLeft, my - 1 * s],
        [recLeft - 50 * s, my + 4 * s],
        [recLeft - 52 * s, my + 24 * s],
        [recLeft - 40 * s, my + 22 * s],
        [recLeft, my + 9.5 * s]
      ], p, s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recLeft - 52.5 * s, my + 4 * s, 2.8 * s, 20 * s);

      // Shaded cylindrical barrel & full-length underbarrel tube magazine + barrel band + wood forend
      this._drawBarrelTube(ctx, recRight, my, mx - recRight, 2.9 * s, p, this.barrelHeat);
      this._drawBarrelTube(ctx, recRight, my + 4.8 * s, mx - recRight - 3 * s, 2.1 * s, p, 0);
      this._drawWoodStock(ctx, [
        [recRight, my + 1.5 * s],
        [recRight + 38 * s, my + 1.5 * s],
        [recRight + 38 * s, my + 8.5 * s],
        [recRight, my + 8.5 * s]
      ], p, s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 36 * s, my - 3.5 * s, 4.2 * s, 12.2 * s);
      ctx.fillRect(mx - 6 * s, my - 5.5 * s, 3 * s, 3 * s);

      // Contoured blued receiver with pins, saddle ring, brass loading gate & reciprocating top bolt
      ctx.fillStyle = this._cylGrad(ctx, my - 5 * s, my + 10.5 * s, p.gunLight, p.gunMid, p.gunDark);
      this._fillRoundRect(ctx, recLeft, my - 5 * s, recRight - recLeft, 15.5 * s, 1.5 * s);
      ctx.fillStyle = p.brass;
      this._fillRoundRect(ctx, recRight - 18 * s, my + 0.8 * s, 10 * s, 5.2 * s, 1 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 7 * s, my - 3 * s, p.steelBright, p.steelSilver, p.steelDark);
      ctx.fillRect(recRight - 22 * s - this.boltOffset * 10 * s, my - 6.8 * s, 14 * s, 3.4 * s);
      this._drawPin(ctx, recLeft + 8 * s, my + 4 * s, 1.3 * s, p);
      this._drawPin(ctx, recRight - 6 * s, my + 7.2 * s, 1.3 * s, p);

      // Articulated finger lever + trigger
      ctx.save();
      ctx.translate(recRight - 10 * s, my + 10.5 * s);
      ctx.rotate(this.boltOffset * 0.68);
      ctx.strokeStyle = p.gunDark;
      ctx.lineWidth = Math.max(1.5, 2.2 * s);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-28 * s, 8.5 * s);
      ctx.lineTo(-33.5 * s, 2 * s);
      ctx.lineTo(-10 * s, 0);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(recLeft + 5 * s, my - 1 * s);
      ctx.rotate(-0.15 - this.hammerCock * 0.72);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(-3 * s, -7.8 * s, 3.6 * s, 7.8 * s);
      ctx.restore();
    }

  _drawLuger(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, pose?: BarrelPose): void {
      const slideBack = mx - 64 * s;
      const bShift = pose ? -pose.shiftX : (this.boltOffset * 5 * s);

      // Tapered shaded pencil barrel & front sight base
      ctx.fillStyle = this._cylGrad(ctx, my - 3.8 * s, my + 3.8 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.beginPath();
      ctx.moveTo(mx - 36 * s - bShift, my - 3.7 * s);
      ctx.lineTo(mx - bShift, my - 2.1 * s);
      ctx.lineTo(mx - bShift, my + 2.1 * s);
      ctx.lineTo(mx - 36 * s - bShift, my + 3.7 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.gunRim;
      ctx.fillRect(mx - 35 * s - bShift, my - 2.4 * s, 33 * s, Math.max(0.7, 1 * s));
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 6.5 * s - bShift, my - 6.2 * s, 4 * s, 3.4 * s);

      // Sculpted frame + steep Luger grip + checkered walnut grips + aluminum baseplate
      ctx.fillStyle = this._cylGrad(ctx, my + 2.5 * s, my + 9.5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(slideBack + 4 * s, my + 3 * s, 38 * s, 6.5 * s);
      ctx.beginPath();
      ctx.moveTo(slideBack + 2 * s, my + 8 * s);
      ctx.lineTo(slideBack - 16 * s, my + 41 * s);
      ctx.lineTo(slideBack + 3 * s, my + 43 * s);
      ctx.lineTo(slideBack + 20 * s, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(slideBack - 16 * s, my + 40.5 * s, 19 * s, 3 * s);

      this._drawWoodStock(ctx, [
        [slideBack + 3 * s, my + 12 * s],
        [slideBack + 14 * s, my + 12 * s],
        [slideBack + 1 * s, my + 38 * s],
        [slideBack - 11 * s, my + 37 * s]
      ], p, s);
      this._drawPin(ctx, slideBack + 4 * s, my + 24 * s, 1.3 * s, p);
      this._drawPin(ctx, slideBack + 10 * s, my + 6.5 * s, 1.5 * s, p); // takedown lever
      this._drawTriggerGuard(ctx, slideBack + 18 * s, my + 9 * s, 14 * s, 7.5 * s, s, p, p.gunMid);

      // Upper receiver fork
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(slideBack + 2 * s - bShift, my - 4 * s, 30 * s, 7.5 * s);

      // Articulated Toggle-Lock Knee folding upward on cycle with machined circular knobs & pins
      const liftY = this.boltOffset * 14 * s;
      const breechFrontX = mx - 30 * s - bShift;
      const kneeX = breechFrontX - 14 * s - this.boltOffset * 4 * s;
      const rearX = breechFrontX - 30 * s - bShift;

      ctx.strokeStyle = p.steelBright;
      ctx.lineWidth = Math.max(2.2, 3.8 * s);
      ctx.beginPath();
      ctx.moveTo(breechFrontX, my - 3.2 * s);
      ctx.lineTo(kneeX, my - 4.2 * s - liftY);
      ctx.lineTo(rearX, my - 3.2 * s);
      ctx.stroke();

      ctx.fillStyle = p.gunMid;
      ctx.beginPath();
      ctx.arc(kneeX, my - 4.2 * s - liftY, Math.max(1, 3.8 * s), 0, Math.PI * 2);
      ctx.fill();
      this._drawPin(ctx, kneeX, my - 4.2 * s - liftY, 1.4 * s, p);
    }

  _drawG3(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, hasCan: boolean): void {
      const recRight = mx - 64 * s;
      const recLeft = recRight - 64 * s;

      // Classic olive-drab fixed buttstock with twin receiver pins & rubber buttpad
      ctx.fillStyle = p.oliveDrab;
      ctx.beginPath();
      ctx.moveTo(recLeft, my - 5 * s);
      ctx.lineTo(recLeft - 48 * s, my - 2 * s);
      ctx.lineTo(recLeft - 50 * s, my + 21 * s);
      ctx.lineTo(recLeft - 38 * s, my + 20 * s);
      ctx.lineTo(recLeft, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.polymer;
      ctx.fillRect(recLeft - 51 * s, my - 2 * s, 4 * s, 23 * s);
      this._drawPin(ctx, recLeft - 5 * s, my + 1 * s, 1.3 * s, p);
      this._drawPin(ctx, recLeft - 5 * s, my + 6 * s, 1.3 * s, p);

      // Pistol grip, selector, trigger guard & straight ribbed 20rd 7.62 steel mag
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 10 * s, my + 9 * s);
      ctx.lineTo(recLeft + 2 * s, my + 31 * s);
      ctx.lineTo(recLeft + 14 * s, my + 32 * s);
      ctx.lineTo(recLeft + 22 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 21 * s, my + 9 * s, 16 * s, 8.5 * s, s, p, p.polymer);

      ctx.fillStyle = this._cylGrad(ctx, my + 9 * s, my + 35 * s, p.gunMid, p.gunDark, '#090d12');
      ctx.fillRect(recRight - 22 * s, my + 9 * s, 14 * s, 26 * s);
      this._drawSerrations(ctx, recRight - 19 * s, my + 11 * s, 2, 5 * s, 22 * s, p.gunLight);

      // Stamped cylindrical steel receiver, top recoil ribs, charging tube & port
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 9 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 7.5 * s, recRight - recLeft + 4 * s, 16.5 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 9.5 * s, my - 4 * s, p.gunMid, p.gunDark, '#090d12');
      ctx.fillRect(recRight, my - 9.5 * s, 40 * s, 5.2 * s);
      ctx.fillStyle = '#090d12';
      ctx.fillRect(recRight - 32 * s, my - 5 * s, 19 * s, 5.5 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 30 * s - this.boltOffset * 11 * s, my - 4.5 * s, 14 * s, 4.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 8 * s, my - 11.5 * s, 7 * s, 4 * s); // diopter rear sight

      // Slim olive ventilated handguard with cooling slots
      ctx.fillStyle = p.oliveDrab;
      ctx.fillRect(recRight, my - 4 * s, 42 * s, 11.5 * s);
      ctx.fillStyle = p.gunDark;
      for (let sl = 0; sl < 5; sl++) {
        ctx.fillRect(recRight + (5 + sl * 7.2) * s, my - 1.2 * s, 4 * s, 3 * s);
      }

      // Triple-frame front sight + shaded free-float barrel + prong flash hider
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 40 * s, my - 11.5 * s, 7.5 * s, 10.5 * s);
      this._drawBarrelTube(ctx, recRight + 42 * s, my, hasCan ? mx - (recRight + 42 * s) : mx - (recRight + 49 * s), 2.5 * s, p, this.barrelHeat);
      if (!hasCan) {
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(mx - 8 * s, my - 3.3 * s, 8 * s, 6.6 * s);
      }
    }

  _drawFamas(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, hasCan: boolean): void {
      const recRight = mx - 42 * s;
      const recLeft = recRight - 96 * s;

      // Bullpup polymer chassis + cheekpiece ribs + heavy rubber buttpad
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 10 * s, p.polymerLight, p.polymer, p.gunDark);
      this._fillRoundRect(ctx, recLeft - 24 * s, my - 7.5 * s, recRight - recLeft + 24 * s, 17.5 * s, 2 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 27 * s, my - 8 * s, 6 * s, 25 * s);
      this._drawSerrations(ctx, recLeft - 14 * s, my - 6 * s, 4, 4.5 * s, 12 * s, p.gunDark);

      // Rear 25rd steel magazine + pins behind forward trigger
      ctx.fillStyle = this._cylGrad(ctx, my + 10 * s, my + 36 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft + 18 * s, my + 10 * s, 13 * s, 26 * s);
      this._drawPin(ctx, recLeft + 34 * s, my + 5 * s, 1.4 * s, p);

      // Forward trigger guard & angled bullpup pistol grip
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recRight - 14 * s, my + 10 * s);
      ctx.lineTo(recRight - 22 * s, my + 32 * s);
      ctx.lineTo(recRight - 10 * s, my + 33 * s);
      ctx.lineTo(recRight - 2 * s, my + 10 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recRight - 2 * s, my + 10 * s, 15 * s, 9.5 * s, s, p, p.polymer);

      // Iconic full-length raised FAMAS carry handle + angled struts + internal charging lever
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 6 * s, my - 18.5 * s, recRight - recLeft + 18 * s, 4.6 * s);
      ctx.beginPath();
      ctx.moveTo(recLeft - 4 * s, my - 14 * s);
      ctx.lineTo(recLeft + 6 * s, my - 14 * s);
      ctx.lineTo(recLeft + 10 * s, my - 7.5 * s);
      ctx.lineTo(recLeft - 4 * s, my - 7.5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(recRight + 2 * s, my - 14 * s, 8 * s, 7 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recLeft + 46 * s - this.boltOffset * 11 * s, my - 12.5 * s, 13 * s, 4 * s);

      // Ejection port above bullpup magazine
      ctx.fillStyle = '#090d12';
      ctx.fillRect(recLeft + 16 * s, my - 5.5 * s, 18 * s, 5 * s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recLeft + 20 * s - this.boltOffset * 11 * s, my - 5 * s, 11 * s, 4 * s);

      // Shaded cylindrical barrel + folded bipod + grenade ring + birdcage
      this._drawBarrelTube(ctx, recRight, my, hasCan ? mx - recRight : mx - recRight - 8 * s, 2.4 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recRight + 2 * s, my + 4 * s, 28 * s, 3 * s);
      if (!hasCan) {
        ctx.fillRect(mx - 8 * s, my - 3.3 * s, 8 * s, 6.6 * s);
      }
    }

  _drawKar98k(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 88 * s;
      const recLeft = recRight - 46 * s;

      // Full-length laminated Mauser walnut stock + semi-pistol grip + cupped steel buttplate
      this._drawWoodStock(ctx, [
        [recLeft - 52 * s, my + 4 * s],
        [recLeft - 14 * s, my + 2.5 * s],
        [recLeft, my + 1 * s],
        [recRight + 62 * s, my + 0.5 * s],
        [recRight + 62 * s, my + 6.5 * s],
        [recRight, my + 9 * s],
        [recLeft, my + 10 * s],
        [recLeft - 12 * s, my + 12 * s],
        [recLeft - 55 * s, my + 24 * s]
      ], p, s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 56 * s, my + 4 * s, 3 * s, 20 * s);
      // Stock takedown disc & sling slot
      this._drawPin(ctx, recLeft - 32 * s, my + 13 * s, 3.2 * s, p);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 45 * s, my + 12 * s, 7 * s, 4 * s);

      // Upper walnut handguard + H-band front barrel band + bayonet lug + steel cleaning rod
      this._drawWoodStock(ctx, [
        [recRight + 4 * s, my - 4.8 * s],
        [recRight + 48 * s, my - 4 * s],
        [recRight + 48 * s, my + 1.5 * s],
        [recRight + 4 * s, my + 1.5 * s]
      ], p, s);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recRight + 24 * s, my - 4.5 * s, 3.5 * s, 12 * s);
      ctx.fillRect(recRight + 59 * s, my - 4 * s, 4.5 * s, 11 * s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recRight + 62 * s, my + 4.8 * s, 18 * s, 1.5 * s);

      // Shaded receiver + flush floorplate + trigger guard
      ctx.fillStyle = this._cylGrad(ctx, my - 4.8 * s, my + 5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 4.6 * s, recRight - recLeft, 9.5 * s);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recRight - 30 * s, my + 8.5 * s, 26 * s, 2.5 * s);
      this._drawTriggerGuard(ctx, recLeft + 4 * s, my + 8 * s, 15 * s, 8.5 * s, s, p, p.gunDark);

      // Shaded barrel + tangent rear sight + hooded front blade
      this._drawBarrelTube(ctx, recRight, my, mx - recRight, 2.7 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 8 * s, my - 6.8 * s, 12 * s, 3 * s);
      ctx.fillRect(mx - 8 * s, my - 6.5 * s, 5 * s, 3.5 * s);

      // Reciprocating Mauser bolt body & turned-down spoon handle
      const bShift = this.boltOffset * 18 * s;
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recLeft + 6 * s - bShift, my - 4 * s, 26 * s, 4.2 * s);
      ctx.beginPath();
      ctx.arc(recLeft + 10 * s - bShift, my + 6 * s - this.boltOffset * 6 * s, Math.max(1.5, 2.8 * s), 0, Math.PI * 2);
      ctx.fill();
    }

  _drawLeeEnfield(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 96 * s;
      const recLeft = recRight - 42 * s;

      // Snub-nose full walnut SMLE stock running all the way to brass nosecap + brass buttplate
      this._drawWoodStock(ctx, [
        [recLeft - 52 * s, my + 3 * s],
        [recLeft - 14 * s, my + 2.5 * s],
        [recLeft, my + 2 * s],
        [mx - 4 * s, my - 3.6 * s],
        [mx - 4 * s, my + 6 * s],
        [recRight, my + 9 * s],
        [recLeft, my + 9.5 * s],
        [recLeft - 12 * s, my + 12 * s],
        [recLeft - 54 * s, my + 23 * s]
      ], p, s);
      ctx.fillStyle = this._cylGrad(ctx, my + 3 * s, my + 23 * s, p.brassLight, p.brass, p.brassDark);
      ctx.fillRect(recLeft - 55 * s, my + 3 * s, 3.2 * s, 20 * s);
      ctx.fillRect(mx - 6 * s, my - 4.2 * s, 5 * s, 10.5 * s); // nosecap
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recRight + 44 * s, my - 4.2 * s, 3.5 * s, 11.5 * s);

      // Receiver + distinctive protruding 10-round steel box magazine
      ctx.fillStyle = this._cylGrad(ctx, my - 4.8 * s, my + 5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 4.8 * s, recRight - recLeft, 9.8 * s);
      ctx.fillStyle = this._cylGrad(ctx, my + 9 * s, my + 25 * s, p.gunMid, p.gunDark, '#090d12');
      ctx.beginPath();
      ctx.moveTo(recRight - 24 * s, my + 9 * s);
      ctx.lineTo(recRight - 21 * s, my + 25 * s);
      ctx.lineTo(recRight - 7 * s, my + 23 * s);
      ctx.lineTo(recRight - 8 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 4 * s, my + 8 * s, 14 * s, 8 * s, s, p, p.gunDark);

      // Charger bridge, winged front ears & short-throw rear bolt handle
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 4 * s, my - 7.5 * s, 10 * s, 3 * s);
      ctx.fillRect(mx - 6 * s, my - 7 * s, 4 * s, 3.5 * s);
      this._drawBarrelTube(ctx, mx - 4 * s, my, 4 * s, 2.4 * s, p, this.barrelHeat);
      const bShift = this.boltOffset * 16 * s;
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recLeft + 2 * s - bShift, my - 4 * s, 24 * s, 4 * s);
      ctx.beginPath();
      ctx.arc(recLeft + 5 * s - bShift, my + 5 * s - this.boltOffset * 5 * s, Math.max(1.5, 2.6 * s), 0, Math.PI * 2);
      ctx.fill();
    }

  _drawK31(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 82 * s;
      const recLeft = recRight - 50 * s;

      // Swiss Alpine beech/walnut stock with contoured pistol swell + steel buttplate
      this._drawWoodStock(ctx, [
        [recLeft - 50 * s, my + 3 * s],
        [recLeft - 14 * s, my + 2 * s],
        [recLeft, my + 1.5 * s],
        [recRight + 52 * s, my + 0.5 * s],
        [recRight + 52 * s, my + 6.5 * s],
        [recRight, my + 9 * s],
        [recLeft, my + 9.5 * s],
        [recLeft - 14 * s, my + 12 * s],
        [recLeft - 52 * s, my + 23.5 * s]
      ], p, s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 53 * s, my + 3 * s, 2.8 * s, 20.5 * s);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recRight + 24 * s, my - 4 * s, 3.2 * s, 11 * s);
      ctx.fillRect(recRight + 50 * s, my - 4 * s, 4 * s, 11 * s);

      // Long receiver, detachable flush 6rd mag & straight-pull aluminum beer-keg handle
      ctx.fillStyle = this._cylGrad(ctx, my - 4.8 * s, my + 5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 4.8 * s, recRight - recLeft, 9.8 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight - 22 * s, my + 8.5 * s, 16 * s, 6 * s);
      this._drawTriggerGuard(ctx, recLeft + 6 * s, my + 8 * s, 15 * s, 8 * s, s, p, p.gunDark);

      // Exposed shaded cylindrical barrel + tangent sight + front blade
      this._drawBarrelTube(ctx, recRight + 52 * s, my, mx - (recRight + 52 * s), 2.7 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 6 * s, my - 6.8 * s, 10 * s, 2.8 * s);
      ctx.fillRect(mx - 6 * s, my - 6.5 * s, 4 * s, 3.5 * s);

      // Straight-pull bolt + cocking ring + beer-keg operating knob (moves straight rearward!)
      const bShift = this.boltOffset * 20 * s;
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recLeft - 4 * s - bShift, my - 4.2 * s, 32 * s, 4.2 * s);
      this._drawPin(ctx, recLeft - 4 * s - bShift, my - 2 * s, 2.5 * s, p);
      ctx.fillStyle = p.steelSilver;
      this._fillRoundRect(ctx, recLeft + 10 * s - bShift, my + 2.5 * s, 5.5 * s, 7 * s, 1.5 * s);
    }

  _drawMaxim(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 90 * s;
      const recLeft = recRight - 64 * s;

      // Heavy riveted rectangular steel box receiver + brass/steel mounting trunnion lug
      ctx.fillStyle = this._cylGrad(ctx, my - 9 * s, my + 11 * s, p.oliveDrab, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 9 * s, recRight - recLeft, 20 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight - 22 * s, my + 10 * s, 14 * s, 10 * s);
      this._drawPin(ctx, recRight - 15 * s, my + 15 * s, 2.2 * s, p);
      this._drawPin(ctx, recLeft + 6 * s, my + 6 * s, 1.3 * s, p);
      this._drawPin(ctx, recRight - 6 * s, my + 6 * s, 1.3 * s, p);

      // Hinged top feed cover + rear sight leaf
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recRight - 30 * s, my - 12 * s, 28 * s, 3.2 * s);
      ctx.fillRect(recLeft + 10 * s, my - 13 * s, 4 * s, 4.5 * s);

      // Rear twin spade grips + thumb firing button
      ctx.strokeStyle = p.gunDark;
      ctx.lineWidth = Math.max(2, 2.6 * s);
      ctx.beginPath();
      ctx.moveTo(recLeft, my - 5 * s);
      ctx.lineTo(recLeft - 14 * s, my - 10 * s);
      ctx.lineTo(recLeft - 14 * s, my + 12 * s);
      ctx.lineTo(recLeft, my + 8 * s);
      ctx.stroke();
      ctx.fillStyle = p.wood;
      ctx.fillRect(recLeft - 16.5 * s, my - 10 * s, 4.5 * s, 22 * s);
      ctx.fillStyle = p.brass;
      ctx.fillRect(recLeft - 5 * s, my - 4 * s, 5 * s, 4 * s);

      // Dangling cloth/brass belt feed
      const jY = this.beltJitter * 2.5 * Math.sin(this.shotsFired * 1.9);
      for (let b = 0; b < 5; b++) {
        const bx = recRight - 18 * s + b * 1.1 * s;
        const by = my + 11 * s + b * 5 * s + jY;
        ctx.fillStyle = p.brass;
        ctx.fillRect(bx, by, 7.5 * s, 3.2 * s);
        ctx.fillStyle = p.copper;
        ctx.fillRect(bx + 7.5 * s, by + 0.5 * s, 3 * s, 2.2 * s);
      }

      // Side articulating roller-crank fusee handle swinging rearward on boltOffset
      const crankAng = -0.35 + this.boltOffset * 1.15;
      ctx.save();
      ctx.translate(recRight - 36 * s, my + 1 * s);
      ctx.rotate(crankAng);
      ctx.fillStyle = p.brass;
      ctx.fillRect(-3 * s, -3 * s, 24 * s, 5 * s);
      ctx.fillStyle = p.steelBright;
      ctx.beginPath();
      ctx.arc(20 * s, -0.5 * s, Math.max(1.5, 3.2 * s), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Wide corrugated cylindrical Water-Cooling Jacket + filler cap + condenser nozzle + front sight
      const jacketLen = 76 * s;
      ctx.fillStyle = this._cylGrad(ctx, my - 11.5 * s, my + 11.5 * s, p.oliveDrab, p.gunMid, p.gunDark);
      this._fillRoundRect(ctx, recRight, my - 11.5 * s, jacketLen, 23 * s, 2 * s);
      this._drawSerrations(ctx, recRight + 8 * s, my - 10.5 * s, 7, 8.5 * s, 21 * s, p.gunDark);
      if (this.barrelHeat > 0.04) {
        ctx.fillStyle = 'rgba(249, 115, 22, ' + (this.barrelHeat * 0.25).toFixed(3) + ')';
        ctx.fillRect(recRight, my - 11.5 * s, jacketLen, 23 * s);
      }
      // Brass water filler cap & top steam condenser boss
      ctx.fillStyle = p.brass;
      ctx.fillRect(recRight + 10 * s, my - 14.5 * s, 7 * s, 3.5 * s);
      ctx.fillRect(recRight + 52 * s, my - 14 * s, 6 * s, 3 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + jacketLen - 6 * s, my - 16 * s, 4 * s, 5 * s);

      // Exposed short-recoiling barrel stub & conical recoil-booster bell muzzle
      const stubLen = Math.max(1, 8 * s + bShift * 0.5);
      this._drawBarrelTube(ctx, recRight + jacketLen, my, stubLen, 3 * s, p, this.barrelHeat);
      ctx.fillStyle = this._cylGrad(ctx, my - 5.5 * s, my + 5.5 * s, p.gunLight, p.gunDark, '#090d12');
      ctx.beginPath();
      ctx.moveTo(mx - 12 * s + bShift * 0.5, my - 5.2 * s);
      ctx.lineTo(mx + bShift * 0.5, my - 3.6 * s);
      ctx.lineTo(mx + bShift * 0.5, my + 3.6 * s);
      ctx.lineTo(mx - 12 * s + bShift * 0.5, my + 5.2 * s);
      ctx.closePath();
      ctx.fill();
    }

  _drawBrowningM2(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, _hasCan: boolean, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 94 * s;
      const recLeft = recRight - 70 * s;

      // Heavy boxy riveted .50 BMG steel receiver + top feed cover
      ctx.fillStyle = this._cylGrad(ctx, my - 9.5 * s, my + 12 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 9.5 * s, recRight - recLeft, 21.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 14 * s, my - 13 * s, recRight - recLeft - 18 * s, 3.8 * s);
      this._drawPin(ctx, recLeft + 8 * s, my + 7 * s, 1.6 * s, p);
      this._drawPin(ctx, recRight - 8 * s, my + 7 * s, 1.6 * s, p);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 36 * s - this.boltOffset * 11 * s, my + 1 * s, 15 * s, 4.5 * s);

      // Twin vertical spade grips + butterfly thumb trigger
      ctx.strokeStyle = p.gunLight;
      ctx.lineWidth = Math.max(2, 2.8 * s);
      ctx.beginPath();
      ctx.moveTo(recLeft, my - 7 * s);
      ctx.lineTo(recLeft - 14 * s, my - 9 * s);
      ctx.lineTo(recLeft - 14 * s, my + 13 * s);
      ctx.lineTo(recLeft, my + 9 * s);
      ctx.stroke();
      ctx.fillStyle = p.woodDark;
      ctx.fillRect(recLeft - 17 * s, my - 10 * s, 5 * s, 23 * s);
      ctx.fillStyle = p.amber;
      ctx.fillRect(recLeft - 6 * s, my - 5 * s, 5 * s, 4 * s);

      // Heavy dangling .50 BMG brass belt
      const jY = this.beltJitter * 2.5 * Math.sin(this.shotsFired * 1.9);
      for (let b = 0; b < 5; b++) {
        const bx = recRight - 20 * s + b * 1.3 * s;
        const by = my + 12 * s + b * 6 * s + jY;
        ctx.fillStyle = p.brass;
        ctx.fillRect(bx, by, 10 * s, 4 * s);
        ctx.fillStyle = p.copper;
        ctx.fillRect(bx + 10 * s, by + 0.6 * s, 4 * s, 2.8 * s);
      }

      // Perforated cylindrical barrel support sleeve + cooling holes
      const sleeveLen = 36 * s;
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 7.5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recRight, my - 7.5 * s, sleeveLen, 15 * s);
      ctx.fillStyle = p.bg;
      for (let hIdx = 0; hIdx < 4; hIdx++) {
        ctx.beginPath();
        ctx.arc(recRight + (6 + hIdx * 8) * s, my, Math.max(1, 2.4 * s), 0, Math.PI * 2);
        ctx.fill();
      }

      // Heavy thick .50 Cal HB short-recoiling barrel + AA front sight post
      this._drawBarrelTube(ctx, recRight + sleeveLen, my, Math.max(2, mx + bShift - (recRight + sleeveLen)), 3.8 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 26 * s, my - 19 * s, 3 * s, 6 * s);
      ctx.fillRect(recRight + sleeveLen - 5 * s, my - 12 * s, 4 * s, 5 * s);
    }

  _drawM249(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, hasCan: boolean): void {
      const recRight = mx - 76 * s;
      const recLeft = recRight - 64 * s;

      // Tubular steel stock + hinged shoulder rest + hydraulic buffer cylinder
      ctx.fillStyle = this._cylGrad(ctx, my - 2 * s, my + 3 * s, p.steelBright, p.steelSilver, p.steelDark);
      ctx.fillRect(recLeft - 44 * s, my - 1.8 * s, 44 * s, 4.2 * s);
      ctx.fillStyle = p.polymer;
      this._fillRoundRect(ctx, recLeft - 49 * s, my - 4 * s, 7.5 * s, 22 * s, 2 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 44 * s, my + 6 * s, 38 * s, 2.8 * s);

      // Polymer grip + trigger guard + chunky 200-rd olive SAW ammo box & rising brass belt
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 6 * s, my + 9 * s);
      ctx.lineTo(recLeft - 1 * s, my + 31 * s);
      ctx.lineTo(recLeft + 11 * s, my + 32 * s);
      ctx.lineTo(recLeft + 18 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 18 * s, my + 9.5 * s, 15 * s, 8 * s, s, p, p.gunDark);

      ctx.fillStyle = this._cylGrad(ctx, my + 12 * s, my + 38 * s, p.oliveDrab, p.gunMid, p.gunDark);
      this._fillRoundRect(ctx, recRight - 28 * s, my + 12 * s, 26 * s, 26 * s, 2 * s);
      const jY = this.beltJitter * 2 * Math.sin(this.shotsFired * 1.9);
      for (let b = 0; b < 3; b++) {
        ctx.fillStyle = p.brass;
        ctx.fillRect(recRight - 14 * s, my + 2 * s + b * 4 * s + jY, 8 * s, 2.5 * s);
      }

      // Stamped SAW receiver + Picatinny top feed cover + reciprocating charging handle
      ctx.fillStyle = this._cylGrad(ctx, my - 7 * s, my + 11 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 7 * s, recRight - recLeft, 18 * s);
      this._drawPicatinnyRail(ctx, recLeft + 12 * s, my - 10 * s, recRight - recLeft - 14 * s, 3 * s, s, p);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 28 * s - this.boltOffset * 12 * s, my - 2 * s, 14 * s, 4 * s);

      // Perforated upper handguard/heatshield, carry handle & exposed under-barrel gas cylinder + bipod
      ctx.fillStyle = p.polymerLight;
      ctx.fillRect(recRight, my - 7 * s, 36 * s, 6 * s);
      this._drawBarrelTube(ctx, recRight, my + 5 * s, 36 * s, 2.8 * s, p, 0); // underbarrel gas cylinder
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 10 * s, my + 9 * s, 32 * s, 3 * s); // folded bipod

      // Shaded cylindrical barrel + front sight post + birdcage flash hider
      this._drawBarrelTube(ctx, recRight, my, hasCan ? mx - recRight : mx - recRight - 8 * s, 2.5 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 14 * s, my - 11 * s, 5 * s, 9 * s);
      if (!hasCan) {
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(mx - 8 * s, my - 3.3 * s, 8 * s, 6.6 * s);
      }
    }

  _drawPkm(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, hasCan: boolean): void {
      const recRight = mx - 82 * s;
      const recLeft = recRight - 58 * s;

      // Iconic PKM skeletonized cutout laminated walnut stock
      this._drawWoodStock(ctx, [
        [recLeft, my - 2 * s],
        [recLeft - 48 * s, my + 2 * s],
        [recLeft - 50 * s, my + 22 * s],
        [recLeft - 36 * s, my + 20 * s],
        [recLeft, my + 9 * s]
      ], p, s);
      ctx.fillStyle = p.bg;
      ctx.beginPath();
      ctx.moveTo(recLeft - 14 * s, my + 4 * s);
      ctx.lineTo(recLeft - 38 * s, my + 6 * s);
      ctx.lineTo(recLeft - 39 * s, my + 14 * s);
      ctx.lineTo(recLeft - 14 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();

      // Bakelite grip, trigger guard & 100-rd olive steel ammo box + rising 7.62x54R belt
      this._drawWoodStock(ctx, [
        [recLeft + 8 * s, my + 9 * s],
        [recLeft + 20 * s, my + 9 * s],
        [recLeft + 12 * s, my + 32 * s],
        [recLeft + 1 * s, my + 31 * s]
      ], p, s);
      this._drawTriggerGuard(ctx, recLeft + 20 * s, my + 9.5 * s, 14 * s, 8 * s, s, p, p.gunDark);
      ctx.fillStyle = this._cylGrad(ctx, my + 12 * s, my + 38 * s, p.oliveDrab, p.gunMid, p.gunDark);
      this._fillRoundRect(ctx, recRight - 22 * s, my + 12 * s, 26 * s, 25 * s, 2 * s);
      const jY = this.beltJitter * 2 * Math.sin(this.shotsFired * 1.9);
      for (let b = 0; b < 3; b++) {
        ctx.fillStyle = p.brass;
        ctx.fillRect(recRight - 10 * s, my + 2 * s + b * 4 * s + jY, 8 * s, 2.6 * s);
      }

      // Riveted receiver + hinged top cover + tangent sight + reciprocating handle
      ctx.fillStyle = this._cylGrad(ctx, my - 6.5 * s, my + 10 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 6.5 * s, recRight - recLeft, 16.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 14 * s, my - 9.5 * s, recRight - recLeft - 16 * s, 3.2 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 22 * s - this.boltOffset * 12 * s, my - 3 * s, 14 * s, 4 * s);

      // Under-barrel gas tube & regulator + folded bipod + fluted shaded barrel + long flash hider
      this._drawBarrelTube(ctx, recRight, my + 5.5 * s, 46 * s, 2.6 * s, p, 0);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 42 * s, my - 2 * s, 6 * s, 11 * s);
      ctx.fillRect(recRight + 10 * s, my + 9 * s, 34 * s, 3 * s);
      this._drawBarrelTube(ctx, recRight, my, hasCan ? mx - recRight : mx - recRight - 10 * s, 2.9 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 18 * s, my - 11.5 * s, 4 * s, 9.5 * s);
      if (!hasCan) {
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(mx - 10 * s, my - 3.6 * s, 10 * s, 7.2 * s);
      }
    }

  _drawPpk(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const slideBack = mx - 54 * s;
      const slideTravel = this.boltOffset * 11 * s;

      // Fixed steel barrel pinned rigidly to frame (never tilts during simple blowback cycle!)
      this._drawBarrelTube(ctx, slideBack + 14 * s, my, 40 * s, 2.3 * s, p, this.barrelHeat);

      // Compact steel frame, curved triggerguard & sloped Walther grip with finger-rest pinky extension
      ctx.fillStyle = this._cylGrad(ctx, my + 2.5 * s, my + 8.5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(slideBack + 2 * s, my + 2.8 * s, 34 * s, 5.5 * s);
      ctx.fillStyle = p.gunMid;
      ctx.beginPath();
      ctx.moveTo(slideBack + 2 * s, my + 7.5 * s);
      ctx.lineTo(slideBack - 8 * s, my + 34 * s);
      ctx.lineTo(slideBack + 9 * s, my + 35.5 * s);
      ctx.lineTo(slideBack + 18 * s, my + 7.5 * s);
      ctx.closePath();
      ctx.fill();

      this._drawWoodStock(ctx, [
        [slideBack + 3 * s, my + 10 * s],
        [slideBack + 14 * s, my + 10 * s],
        [slideBack + 7 * s, my + 32 * s],
        [slideBack - 5 * s, my + 31 * s]
      ], p, s);
      ctx.fillStyle = p.polymer;
      ctx.fillRect(slideBack - 9 * s, my + 34 * s, 18 * s, 4 * s);
      ctx.beginPath();
      ctx.arc(slideBack + 9 * s, my + 36.5 * s, Math.max(1, 2.5 * s), 0, Math.PI * 2);
      ctx.fill();

      this._drawTriggerGuard(ctx, slideBack + 16 * s, my + 7.5 * s, 14 * s, 7.5 * s, s, p, p.gunDark);

      // Spurred hammer + compact rounded blued blowback slide reciprocating over fixed barrel
      ctx.save();
      ctx.translate(slideBack + 1 * s, my + 3.5 * s);
      ctx.rotate(-0.12 - this.hammerCock * 0.85);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(-5 * s, -3 * s, 5 * s, 2.6 * s);
      ctx.restore();

      const sx = slideBack - slideTravel;
      ctx.fillStyle = this._cylGrad(ctx, my - 5.2 * s, my + 4.2 * s, p.gunLight, p.gunMid, '#090d12');
      this._fillRoundRect(ctx, sx, my - 5.2 * s, 46 * s, 9.4 * s, 1.8 * s);
      this._drawSerrations(ctx, sx + 3 * s, my - 3.8 * s, 5, 2 * s, 6.8 * s, '#070b11');
      ctx.fillStyle = '#090d12';
      ctx.fillRect(sx + 18 * s, my - 5.2 * s, 11 * s, 3.6 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(sx + 40 * s, my - 7.4 * s, 3.2 * s, 2.2 * s);
    }

  _drawRugerMk4(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recBack = mx - 66 * s;

      // Steep Luger-like grip + checkered polymer panels + silver baseplate
      ctx.fillStyle = p.gunMid;
      ctx.beginPath();
      ctx.moveTo(recBack + 10 * s, my + 5 * s);
      ctx.lineTo(recBack - 4 * s, my + 38 * s);
      ctx.lineTo(recBack + 14 * s, my + 39.5 * s);
      ctx.lineTo(recBack + 27 * s, my + 5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recBack + 11 * s, my + 9 * s);
      ctx.lineTo(recBack - 1 * s, my + 35 * s);
      ctx.lineTo(recBack + 12 * s, my + 36 * s);
      ctx.lineTo(recBack + 23 * s, my + 9 * s);
      ctx.closePath();
      ctx.fill();
      this._drawSerrations(ctx, recBack + 4 * s, my + 14 * s, 5, 2 * s, 17 * s, p.gunDark);
      this._drawTriggerGuard(ctx, recBack + 26 * s, my + 5.5 * s, 15 * s, 8.5 * s, s, p, p.gunDark);

      // Fixed cylindrical tubular upper receiver + heavy tapered .22 target barrel
      ctx.fillStyle = this._cylGrad(ctx, my - 6.2 * s, my + 5.8 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recBack + 4 * s, my - 6.2 * s, 40 * s, 12 * s);
      this._drawBarrelTube(ctx, recBack + 42 * s, my, 24 * s, 4.4 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 6 * s, my - 7.5 * s, 4 * s, 3.5 * s);
      ctx.fillRect(recBack + 10 * s, my - 8.5 * s, 6 * s, 2.5 * s);

      // Internal bolt ejection opening + signature rear knurled cylindrical bolt ears recoiling out rear
      ctx.fillStyle = '#090d12';
      ctx.fillRect(recBack + 22 * s, my - 5.5 * s, 14 * s, 4 * s);
      const boltRear = recBack - this.boltOffset * 13 * s;
      ctx.fillStyle = this._cylGrad(ctx, my - 4.5 * s, my + 4.5 * s, p.steelBright, p.steelSilver, p.steelDark);
      ctx.fillRect(boltRear - 2 * s, my - 4.5 * s, 10 * s, 9 * s);
      this._drawSerrations(ctx, boltRear - 1 * s, my - 4 * s, 3, 2 * s, 8 * s, p.gunDark);
      this._drawPin(ctx, recBack + 14 * s, my + 3 * s, 1.3 * s, p);
    }

  _drawSwM29(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const cylRight = mx - 42 * s;
      const cylLeft = cylRight - 22 * s;

      // Heavy 6.5" S&W ribbed barrel with full underlug + ramped Patridge front sight
      ctx.fillStyle = this._cylGrad(ctx, my - 4.5 * s, my + 7.5 * s, p.steelBright, p.steelSilver, p.gunDark);
      ctx.fillRect(cylRight + 2 * s, my - 3.6 * s, 40 * s, 10.2 * s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(cylRight + 2 * s, my - 5.4 * s, 39 * s, 2 * s); // top rib
      ctx.fillStyle = p.primary;
      ctx.fillRect(mx - 6 * s, my - 8 * s, 4.2 * s, 3 * s);

      // Steel N-frame topstrap + bottom crane frame + 6-shot fluted rotating cylinder
      ctx.fillStyle = this._cylGrad(ctx, my - 6.8 * s, my + 9 * s, p.steelSilver, p.gunMid, p.gunDark);
      ctx.fillRect(cylLeft - 8 * s, my - 6.8 * s, 34 * s, 3 * s);
      ctx.fillRect(cylLeft - 8 * s, my + 7 * s, 34 * s, 5 * s);
      ctx.fillRect(cylLeft - 14 * s, my - 5 * s, 8 * s, 14 * s);

      const cylShiftY = Math.sin(this.beltJitter * 2.5) * 1.2 * s;
      ctx.fillStyle = this._cylGrad(ctx, my - 4.5 * s, my + 8 * s, p.steelBright, p.steelSilver, p.steelDark);
      this._fillRoundRect(ctx, cylLeft, my - 3.8 * s, 21 * s, 11.2 * s, 1.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(cylLeft + 4 * s, my - 2.6 * s + cylShiftY, 13 * s, 2.2 * s);
      ctx.fillRect(cylLeft + 4 * s, my + 3.6 * s + cylShiftY, 13 * s, 2.2 * s);

      // Flared walnut Magnum target grips + spurred DA hammer + trigger guard
      this._drawWoodStock(ctx, [
        [cylLeft - 8 * s, my + 4 * s],
        [cylLeft - 24 * s, my + 34 * s],
        [cylLeft - 8 * s, my + 38 * s],
        [cylLeft + 2 * s, my + 12 * s]
      ], p, s);
      this._drawTriggerGuard(ctx, cylLeft - 1 * s, my + 9.5 * s, 14 * s, 8.5 * s, s, p, p.steelSilver);

      ctx.save();
      ctx.translate(cylLeft - 8 * s, my + 1 * s);
      ctx.rotate(-0.2 - this.hammerCock * 0.92);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(-7 * s, -4.5 * s, 7.5 * s, 3.8 * s);
      ctx.restore();
    }

  _drawNagantM1895(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const cylRight = mx - 40 * s;
      const cylLeft = cylRight - 21 * s;
      const cylFwd = (this.boltOffset > 0.05 ? (1 - this.boltOffset) : 1) * 2.4 * s;

      // Slim Octagon-to-round barrel + ejector rod housing beneath barrel
      ctx.fillStyle = this._cylGrad(ctx, my - 3 * s, my + 3 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(cylRight + 2 * s, my - 2.8 * s, 38 * s, 5.6 * s);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(cylRight + 3 * s, my + 3.2 * s, 27 * s, 2.4 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 6 * s, my - 5.5 * s, 3.5 * s, 3 * s);

      // Brass frame/topstrap + forward cam-sealing 7-shot fluted cylinder
      ctx.fillStyle = this._cylGrad(ctx, my - 5.8 * s, my + 8 * s, p.gunLight, p.gunMid, '#090d12');
      ctx.fillRect(cylLeft - 9 * s, my - 5.8 * s, 33 * s, 2.5 * s);
      ctx.fillRect(cylLeft - 9 * s, my + 6.5 * s, 33 * s, 4 * s);
      ctx.fillRect(cylLeft - 14 * s, my - 4 * s, 7 * s, 12.5 * s);

      ctx.fillStyle = this._cylGrad(ctx, my - 3.6 * s, my + 7 * s, p.steelBright, p.gunLight, p.gunDark);
      this._fillRoundRect(ctx, cylLeft + cylFwd, my - 3.3 * s, 20 * s, 10.2 * s, 1.4 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(cylLeft + 4 * s + cylFwd, my - 1.6 * s, 12 * s, 2 * s);
      ctx.fillRect(cylLeft + 4 * s + cylFwd, my + 3.2 * s, 12 * s, 2 * s);

      // Bird's-head checkered wood revolver grip & lanyard ring
      this._drawWoodStock(ctx, [
        [cylLeft - 8 * s, my + 4 * s],
        [cylLeft - 22 * s, my + 30 * s],
        [cylLeft - 8 * s, my + 34 * s],
        [cylLeft + 1 * s, my + 10 * s]
      ], p, s);
      this._drawPin(ctx, cylLeft - 13 * s, my + 33 * s, 2.2 * s, p);
      this._drawTriggerGuard(ctx, cylLeft - 2 * s, my + 8.5 * s, 13 * s, 7.5 * s, s, p, p.gunMid);
    }

  _drawThompsonM1a1(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 46 * s;
      const recLeft = recRight - 66 * s;

      // Classic sloped WWII walnut buttstock + rear pistol grip + horizontal walnut forend
      this._drawWoodStock(ctx, [
        [recLeft, my - 2 * s],
        [recLeft - 52 * s, my + 4 * s],
        [recLeft - 54 * s, my + 24 * s],
        [recLeft - 38 * s, my + 21 * s],
        [recLeft, my + 8 * s]
      ], p, s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 54.5 * s, my + 4 * s, 2.5 * s, 20 * s);

      this._drawWoodStock(ctx, [
        [recLeft + 12 * s, my + 9 * s],
        [recLeft + 2 * s, my + 30 * s],
        [recLeft + 13 * s, my + 31 * s],
        [recLeft + 23 * s, my + 9 * s]
      ], p, s);
      this._drawTriggerGuard(ctx, recLeft + 23 * s, my + 9 * s, 15 * s, 8 * s, s, p, p.gunDark);

      this._drawWoodStock(ctx, [
        [recRight, my + 3 * s],
        [recRight + 32 * s, my + 3 * s],
        [recRight + 30 * s, my + 11 * s],
        [recRight, my + 10.5 * s]
      ], p, s);

      // Vertical 30-round blued .45 ACP box stick magazine
      ctx.fillStyle = this._cylGrad(ctx, my + 9 * s, my + 40 * s, p.gunLight, p.gunMid, '#090d12');
      ctx.fillRect(recRight - 18 * s, my + 9 * s, 11.5 * s, 32 * s);

      // Slab-sided steel M1A1 receiver, protective L-sight ears & side charging knob recoiling on boltOffset
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 9 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 7.5 * s, recRight - recLeft, 16.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 6 * s, my - 11.5 * s, 8 * s, 4 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 30 * s - this.boltOffset * 13 * s, my - 4 * s, 14 * s, 4.5 * s);

      // Unfinned wartime barrel + ring front sight
      this._drawBarrelTube(ctx, recRight, my, 46 * s, 3.0 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 6 * s, my - 6.5 * s, 3.5 * s, 4 * s);
    }

  _drawMp40(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 46 * s;
      const recLeft = recRight - 66 * s;

      // Underfolded tubular steel strut stock + Bakelite pistol grip
      ctx.strokeStyle = p.steelSilver;
      ctx.lineWidth = Math.max(2, 2.6 * s);
      ctx.beginPath();
      ctx.moveTo(recLeft + 6 * s, my + 8 * s);
      ctx.lineTo(recRight + 4 * s, my + 20 * s);
      ctx.lineTo(recRight + 10 * s, my + 14 * s);
      ctx.stroke();

      ctx.fillStyle = p.woodDark;
      ctx.fillRect(recLeft + 22 * s, my + 7.5 * s, 40 * s, 7 * s); // dark Bakelite lower receiver body
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 8 * s, my + 8 * s);
      ctx.lineTo(recLeft - 1 * s, my + 30 * s);
      ctx.lineTo(recLeft + 10 * s, my + 31 * s);
      ctx.lineTo(recLeft + 18 * s, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 18 * s, my + 8 * s, 14 * s, 7.5 * s, s, p, p.gunDark);

      // Forward magazine housing & 32-round vertical 9mm stick mag
      ctx.fillStyle = this._cylGrad(ctx, my + 8 * s, my + 39 * s, p.gunMid, p.gunDark, '#090d12');
      ctx.fillRect(recRight - 14 * s, my + 8 * s, 11 * s, 32 * s);
      ctx.fillStyle = p.gunLight;
      ctx.fillRect(recRight - 15.5 * s, my + 7.5 * s, 14 * s, 8 * s);

      // Tubular stamped receiver + stepped front collar + telescoping recoil handle + under-barrel resting bar
      ctx.fillStyle = this._cylGrad(ctx, my - 6.8 * s, my + 7.5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 6.8 * s, recRight - recLeft, 14.3 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 24 * s - this.boltOffset * 13 * s, my - 3.5 * s, 12 * s, 4 * s);
      this._drawBarrelTube(ctx, recRight, my, 46 * s, 2.5 * s, p, this.barrelHeat);
      ctx.fillStyle = p.steelSilver;
      ctx.fillRect(recRight + 2 * s, my + 3.2 * s, 26 * s, 2.6 * s); // resting bar
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 6 * s, my - 6.8 * s, 4 * s, 4.5 * s);
    }

  _drawUzi(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const recRight = mx - 34 * s;
      const recLeft = recRight - 66 * s;

      // Folded heavy stamped steel buttstock tucked rear + backplate
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recLeft - 20 * s, my + 3 * s, 20 * s, 10 * s);
      ctx.fillRect(recLeft - 24 * s, my + 1 * s, 5 * s, 16 * s);

      // Vertical IMI pistol grip housing the 32rd double-stack 9mm stick mag + grip safety
      ctx.fillStyle = p.polymer;
      ctx.fillRect(recLeft + 24 * s, my + 8 * s, 18 * s, 23 * s);
      ctx.fillStyle = p.steelDark;
      ctx.fillRect(recLeft + 27 * s, my + 31 * s, 11 * s, 13 * s);
      this._drawTriggerGuard(ctx, recLeft + 41 * s, my + 8 * s, 13 * s, 8 * s, s, p, p.polymer);
      ctx.fillStyle = p.polymerLight;
      ctx.fillRect(recRight - 22 * s, my + 8 * s, 20 * s, 7.5 * s);

      // Boxy stamped steel Uzi receiver + top ratcheting cocking knob + protective sight ears
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 8 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 7.5 * s, recRight - recLeft, 15.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 6 * s, my - 11.5 * s, 6 * s, 4 * s);
      ctx.fillRect(recRight - 8 * s, my - 11.5 * s, 6 * s, 4 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recLeft + 24 * s - this.boltOffset * 11 * s, my - 11 * s, 11 * s, 3.6 * s);

      // Ratcheting barrel nut collar + stubby exposed barrel
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight, my - 4.5 * s, 8 * s, 9 * s);
      this._drawBarrelTube(ctx, recRight + 8 * s, my, 26 * s, 2.8 * s, p, this.barrelHeat);
    }

  _drawP90(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette): void {
      const bodyRight = mx - 18 * s;
      const bodyLeft = bodyRight - 108 * s;

      // Futuristically sculpted ergonomic dark polymer bullpup chassis + dual thumbhole ovals
      ctx.fillStyle = this._cylGrad(ctx, my - 4 * s, my + 24 * s, p.polymerLight, p.polymer, '#080c12');
      ctx.beginPath();
      ctx.moveTo(bodyLeft, my - 2 * s);
      ctx.lineTo(bodyRight, my - 5 * s);
      ctx.lineTo(bodyRight, my + 12 * s);
      ctx.lineTo(bodyRight - 24 * s, my + 28 * s);
      ctx.lineTo(bodyLeft + 10 * s, my + 24 * s);
      ctx.lineTo(bodyLeft, my + 18 * s);
      ctx.closePath();
      ctx.fill();

      // Thumbhole grip & foregrip cutouts
      ctx.fillStyle = p.bg;
      this._fillRoundRect(ctx, bodyLeft + 22 * s, my + 6 * s, 22 * s, 11 * s, 4 * s);
      this._fillRoundRect(ctx, bodyRight - 44 * s, my + 8 * s, 18 * s, 11 * s, 4 * s);

      // Bottom downward brass ejection chute
      ctx.fillStyle = '#070b11';
      ctx.fillRect(bodyLeft + 34 * s, my + 20 * s, 14 * s, 5 * s);

      // Signature top-mounted translucent amber 50-round horizontal P90 magazine showing tiny cartridges
      ctx.fillStyle = 'rgba(217, 119, 6, 0.34)';
      ctx.fillRect(bodyLeft + 26 * s, my - 11.5 * s, 68 * s, 6.5 * s);
      ctx.strokeStyle = p.amber;
      ctx.lineWidth = 1;
      ctx.strokeRect(bodyLeft + 26 * s, my - 11.5 * s, 68 * s, 6.5 * s);
      ctx.fillStyle = p.brass;
      for (let rIdx = 0; rIdx < 12; rIdx++) {
        ctx.fillRect(bodyLeft + (30 + rIdx * 5) * s, my - 10 * s, 2.2 * s, 4 * s);
      }

      // Elevated P90 bridge receiver + ring-sight housing + short shrouded barrel muzzle
      ctx.fillStyle = this._cylGrad(ctx, my - 19 * s, my - 11 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(bodyRight - 36 * s, my - 19 * s, 32 * s, 7.5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(bodyRight - 14 * s, my - 11.5 * s, 7 * s, 8 * s);
      this._drawBarrelTube(ctx, bodyRight, my, 18 * s, 2.8 * s, p, this.barrelHeat);
    }

  _drawRemModel8(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 88 * s;
      const recLeft = recRight - 44 * s;

      // Classic pistol-grip walnut buttstock & rounded walnut forend
      this._drawWoodStock(ctx, [
        [recLeft, my + 1 * s],
        [recLeft - 52 * s, my + 4 * s],
        [recLeft - 54 * s, my + 24 * s],
        [recLeft - 38 * s, my + 23 * s],
        [recLeft - 14 * s, my + 13 * s],
        [recLeft, my + 11 * s]
      ], p, s);
      this._drawWoodStock(ctx, [
        [recRight, my + 3 * s],
        [recRight + 38 * s, my + 3.5 * s],
        [recRight + 36 * s, my + 10.5 * s],
        [recRight, my + 10 * s]
      ], p, s);

      // Stepped John Browning Model 8 steel receiver + protruded curved 5rd mag + big Remington lever safety
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 9.5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 6.5 * s, recRight - recLeft, 16 * s);
      ctx.fillRect(recLeft + 8 * s, my - 8.5 * s, 16 * s, 3 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight - 18 * s, my + 9 * s, 14 * s, 9 * s);
      this._drawTriggerGuard(ctx, recLeft + 6 * s, my + 9.5 * s, 14 * s, 7.5 * s, s, p, p.gunDark);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recLeft + 10 * s, my + 1 * s, 9 * s, 4 * s); // side lever safety
      ctx.fillRect(recRight - 22 * s - this.boltOffset * 16 * s, my - 3.5 * s, 10 * s, 3.8 * s);

      // Heavy fixed outer barrel shroud jacket housing the full-stroke recoiling inner barrel + suppressor
      ctx.fillStyle = this._cylGrad(ctx, my - 4.8 * s, my + 4.8 * s, p.steelSilver, p.gunMid, p.gunDark);
      ctx.fillRect(recRight, my - 4.8 * s, 60 * s, 9.6 * s);
      this._drawBarrelTube(ctx, recRight + 54 * s, my, Math.max(2, mx + bShift - (recRight + 54 * s)), 2.5 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 8 * s + bShift, my - 6.2 * s, 3.5 * s, 4 * s);
    }

  _drawJohnsonM1941(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, _hasCan: boolean, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 88 * s;
      const recLeft = recRight - 46 * s;

      // Two-piece American walnut stock + distinctive bulging belly 10rd internal rotary drum magazine
      this._drawWoodStock(ctx, [
        [recLeft, my + 1 * s],
        [recLeft - 52 * s, my + 4 * s],
        [recLeft - 55 * s, my + 24 * s],
        [recLeft - 38 * s, my + 22 * s],
        [recLeft - 14 * s, my + 12.5 * s],
        [recLeft, my + 10.5 * s]
      ], p, s);
      this._drawWoodStock(ctx, [
        [recRight - 2 * s, my + 2 * s],
        [recRight + 26 * s, my + 2 * s],
        [recRight + 26 * s, my + 9.5 * s],
        [recRight - 2 * s, my + 9.5 * s]
      ], p, s);

      // Bulging 10-round rotary drum magazine belly beneath receiver
      ctx.fillStyle = this._cylGrad(ctx, my + 7 * s, my + 22 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.beginPath();
      ctx.arc(recRight - 20 * s, my + 11 * s, Math.max(4, 11.5 * s), 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 6 * s, my + 9.5 * s, 14 * s, 7.5 * s, s, p, p.gunDark);

      // Receiver + elevated receiver sight + bolt handle
      ctx.fillStyle = this._cylGrad(ctx, my - 6 * s, my + 9 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 6 * s, recRight - recLeft, 15 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 5 * s, my - 9.5 * s, 6 * s, 3.8 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 24 * s - this.boltOffset * 13 * s, my - 3.5 * s, 11 * s, 4 * s);

      // Perforated steel radiator shroud + short-recoiling .30-06 barrel nose
      ctx.fillStyle = this._cylGrad(ctx, my - 4.6 * s, my + 4.6 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recRight, my - 4.6 * s, 40 * s, 9.2 * s);
      ctx.fillStyle = p.bg;
      for (let h = 0; h < 4; h++) {
        ctx.beginPath();
        ctx.arc(recRight + (8 + h * 8) * s, my, Math.max(0.8, 1.9 * s), 0, Math.PI * 2);
        ctx.fill();
      }
      this._drawBarrelTube(ctx, recRight + 38 * s, my, Math.max(2, mx + bShift - (recRight + 38 * s)), 2.5 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 10 * s + bShift, my - 7.5 * s, 4 * s, 5.5 * s);
    }

  _drawM1Garand(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, _hasCan: boolean): void {
      const recRight = mx - 88 * s;
      const recLeft = recRight - 42 * s;

      // Full-length oil-rubbed walnut stock + upper handguards + steel buttplate
      this._drawWoodStock(ctx, [
        [recLeft - 52 * s, my + 3.5 * s],
        [recLeft - 14 * s, my + 2.5 * s],
        [recLeft, my + 2 * s],
        [mx - 22 * s, my - 3.2 * s],
        [mx - 22 * s, my + 6.8 * s],
        [recRight + 16 * s, my + 9.5 * s],
        [recLeft, my + 10.5 * s],
        [recLeft - 14 * s, my + 12.5 * s],
        [recLeft - 54 * s, my + 24 * s]
      ], p, s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 54.5 * s, my + 3.5 * s, 2.5 * s, 20.5 * s);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recRight + 26 * s, my - 4 * s, 3 * s, 11.5 * s); // lower band
      ctx.fillRect(mx - 24 * s, my - 4 * s, 3.5 * s, 11 * s); // upper handguard ferrule

      // Receiver + protective rear sight ears + trigger guard + bent reciprocating op-rod handle
      ctx.fillStyle = this._cylGrad(ctx, my - 5.5 * s, my + 4.5 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 5.5 * s, recRight - recLeft, 10 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 3 * s, my - 9 * s, 7 * s, 3.5 * s);
      this._drawTriggerGuard(ctx, recLeft + 8 * s, my + 9.5 * s, 15 * s, 8 * s, s, p, p.gunDark);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 14 * s - this.boltOffset * 15 * s, my - 2.5 * s, 13 * s, 4 * s);

      // Exposed barrel nose + iconic under-barrel Garand gas cylinder, lock screw & front sight wings
      this._drawBarrelTube(ctx, mx - 22 * s, my, 22 * s, 2.6 * s, p, this.barrelHeat);
      ctx.fillStyle = this._cylGrad(ctx, my + 2.6 * s, my + 7.5 * s, p.steelSilver, p.gunMid, p.gunDark);
      ctx.fillRect(mx - 22 * s, my + 2.8 * s, 20 * s, 4.6 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(mx - 9 * s, my - 7.5 * s, 5 * s, 5.5 * s);
    }

  _drawG11(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, _hasCan: boolean, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const bodyRight = mx - 14 * s;
      const bodyLeft = bodyRight - 116 * s;

      // Iconic boxy olive-grey polymer G11 K2 bullpup monolith + integrated top carry-handle optical scope
      ctx.fillStyle = this._cylGrad(ctx, my - 10 * s, my + 16 * s, p.polymerLight, p.oliveDrab, p.gunDark);
      this._fillRoundRect(ctx, bodyLeft, my - 10 * s, bodyRight - bodyLeft, 25 * s, 2 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(bodyLeft - 3 * s, my - 10 * s, 4 * s, 25 * s); // buttpad

      // Integrated top optic carry handle + rotary selector wind-up knob
      ctx.fillStyle = p.oliveDrab;
      ctx.fillRect(bodyLeft + 38 * s, my - 21 * s, 44 * s, 11 * s);
      ctx.fillStyle = p.bg;
      ctx.fillRect(bodyLeft + 44 * s, my - 15 * s, 32 * s, 5 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(bodyLeft + 46 * s, my - 23 * s, 28 * s, 6 * s);
      this._drawPin(ctx, bodyLeft + 34 * s, my - 2 * s, 3.2 * s, p); // rotary wind-up dial

      // Ergonomic pistol grip & trigger cutout
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(bodyRight - 52 * s, my + 14 * s);
      ctx.lineTo(bodyRight - 59 * s, my + 34 * s);
      ctx.lineTo(bodyRight - 47 * s, my + 35 * s);
      ctx.lineTo(bodyRight - 39 * s, my + 14 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, bodyRight - 40 * s, my + 14.5 * s, 14 * s, 7.5 * s, s, p, p.polymer);

      // Overhead horizontal 45-round caseless magazine + floating inner recoil cradle + muzzle moving with bShift
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(bodyRight - 46 * s + bShift, my - 14.5 * s, 44 * s, 4.5 * s);
      this._drawBarrelTube(ctx, bodyRight - 4 * s, my, Math.max(2, mx + bShift - (bodyRight - 4 * s)), 2.5 * s, p, this.barrelHeat);
    }

  _drawAn94(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, hasCan: boolean, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 62 * s;
      const recLeft = recRight - 68 * s;

      // Folding matte black polymer buttstock + ergonomic AK-family pistol grip
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft, my - 3 * s);
      ctx.lineTo(recLeft - 48 * s, my + 1 * s);
      ctx.lineTo(recLeft - 50 * s, my + 20 * s);
      ctx.lineTo(recLeft - 36 * s, my + 19 * s);
      ctx.lineTo(recLeft, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(recLeft + 10 * s, my + 8 * s);
      ctx.lineTo(recLeft + 2 * s, my + 31 * s);
      ctx.lineTo(recLeft + 13 * s, my + 32 * s);
      ctx.lineTo(recLeft + 21 * s, my + 8 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 20 * s, my + 8.5 * s, 14 * s, 8 * s, s, p, p.polymer);

      // Iconic AN-94 right-canted curved 5.45mm polymer magazine
      ctx.save();
      ctx.translate(recRight - 20 * s, my + 8 * s);
      ctx.rotate(-0.24);
      ctx.fillStyle = this._cylGrad(ctx, -2 * s, 14 * s, p.polymerLight, p.polymer, '#090d12');
      ctx.fillRect(-5 * s, 0, 12 * s, 32 * s);
      ctx.restore();

      // Polymer housing chassis + reciprocating floating inner barrel/receiver & bolt handle (shifting with bShift!)
      ctx.fillStyle = this._cylGrad(ctx, my - 7.5 * s, my + 9.5 * s, p.polymerLight, p.polymer, p.gunDark);
      ctx.fillRect(recLeft, my - 7.5 * s, recRight - recLeft + 34 * s, 17 * s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft + 8 * s, my - 11.5 * s, 7 * s, 4 * s); // diopter aperture
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 24 * s + bShift, my - 3.5 * s, 13 * s, 4 * s);

      // Shrouded floating barrel + distinctive twin-chamber figure-8 muzzle brake (when unsuppressed)
      const bblLen = hasCan ? (mx + bShift - (recRight + 32 * s)) : (mx + bShift - (recRight + 32 * s) - 10 * s);
      this._drawBarrelTube(ctx, recRight + 32 * s, my, Math.max(2, bblLen), 2.5 * s, p, this.barrelHeat);
      if (!hasCan) {
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(mx - 10 * s + bShift, my - 4.2 * s, 10 * s, 8.4 * s);
        ctx.fillStyle = p.bg;
        ctx.fillRect(mx - 7 * s + bShift, my - 2.4 * s, 3 * s, 4.8 * s);
      }
    }

  _drawAuto5(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 96 * s;
      const recLeft = recRight - 42 * s;

      // Checkered English/pistol-grip walnut buttstock + rounded grooved walnut forearm over mag tube
      this._drawWoodStock(ctx, [
        [recLeft, my - 1 * s],
        [recLeft - 52 * s, my + 3 * s],
        [recLeft - 54 * s, my + 24 * s],
        [recLeft - 38 * s, my + 23 * s],
        [recLeft, my + 10.5 * s]
      ], p, s);
      this._drawWoodStock(ctx, [
        [recRight, my + 3 * s],
        [recRight + 44 * s, my + 3 * s],
        [recRight + 44 * s, my + 11.5 * s],
        [recRight, my + 11.5 * s]
      ], p, s);
      this._drawTriggerGuard(ctx, recLeft + 6 * s, my + 9.5 * s, 14 * s, 7.5 * s, s, p, p.gunDark);

      // Unmistakable Browning Auto-5 squared-off "humpback" blued steel receiver
      ctx.fillStyle = this._cylGrad(ctx, my - 9 * s, my + 10 * s, p.gunLight, p.gunMid, '#090d12');
      ctx.beginPath();
      ctx.moveTo(recLeft, my - 9 * s);
      ctx.lineTo(recRight - 2 * s, my - 8 * s);
      ctx.lineTo(recRight, my + 10 * s);
      ctx.lineTo(recLeft, my + 10 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#090d12';
      ctx.fillRect(recRight - 24 * s, my - 4 * s, 16 * s, 5 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 22 * s - this.boltOffset * 18 * s, my - 3.5 * s, 11 * s, 4 * s);

      // Under-barrel 12ga tubular magazine & endcap + long-recoiling shotgun barrel + guide ring (moves with bShift!)
      this._drawBarrelTube(ctx, recRight + 44 * s, my + 6 * s, 18 * s, 2.8 * s, p, 0);
      ctx.fillStyle = this._cylGrad(ctx, my - 3.2 * s, my + 9 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recRight + 54 * s + bShift, my + 1.5 * s, 7 * s, 7.5 * s); // barrel guide ring riding mag tube
      this._drawBarrelTube(ctx, recRight, my - 1 * s, Math.max(4, mx + bShift - recRight), 3.4 * s, p, this.barrelHeat);
      ctx.fillStyle = p.brass;
      ctx.fillRect(mx - 4 * s + bShift, my - 6.2 * s, 3 * s, 2.5 * s); // brass bead
    }

  _drawChauchat(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 86 * s;
      const recLeft = recRight - 58 * s;

      // Inline French walnut stock + twin vertical wooden pistol grips (rear + foregrip)
      this._drawWoodStock(ctx, [
        [recLeft, my - 3.5 * s],
        [recLeft - 46 * s, my - 2 * s],
        [recLeft - 48 * s, my + 18 * s],
        [recLeft - 34 * s, my + 17 * s],
        [recLeft, my + 8.5 * s]
      ], p, s);
      this._drawWoodStock(ctx, [
        [recLeft + 8 * s, my + 8 * s],
        [recLeft + 1 * s, my + 29 * s],
        [recLeft + 11 * s, my + 30 * s],
        [recLeft + 18 * s, my + 8 * s]
      ], p, s);
      this._drawWoodStock(ctx, [
        [recRight - 10 * s, my + 8 * s],
        [recRight - 14 * s, my + 26 * s],
        [recRight - 5 * s, my + 27 * s],
        [recRight - 1 * s, my + 8 * s]
      ], p, s);
      this._drawTriggerGuard(ctx, recLeft + 18 * s, my + 8.5 * s, 14 * s, 7.5 * s, s, p, p.gunDark);

      // Signature Chauchat semicircular "half-moon" open-sided curved 20rd magazine showing brass Lebel cases
      ctx.strokeStyle = p.gunMid;
      ctx.lineWidth = Math.max(5, 9 * s);
      ctx.beginPath();
      ctx.arc(recRight - 22 * s, my + 12 * s, Math.max(4, 21 * s), 0.15, Math.PI - 0.15);
      ctx.stroke();
      ctx.fillStyle = p.brass;
      for (let cr = 0; cr < 5; cr++) {
        const ang = 0.55 + cr * 0.48;
        ctx.fillRect(recRight - 22 * s + Math.cos(ang) * 19 * s - 2 * s, my + 12 * s + Math.sin(ang) * 19 * s - 1.5 * s, 4.2 * s, 2.6 * s);
      }

      // Long cylindrical French steel tube receiver + reciprocating bolt handle
      ctx.fillStyle = this._cylGrad(ctx, my - 6 * s, my + 8 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 6 * s, recRight - recLeft, 14 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 26 * s - this.boltOffset * 18 * s, my - 3 * s, 10 * s, 3.8 * s);

      // Finned aluminum radiator jacket + folding front wire bipod + long-recoiling barrel & flash hider cone
      ctx.fillStyle = this._cylGrad(ctx, my - 6.5 * s, my + 6.5 * s, p.steelSilver, p.gunMid, p.gunDark);
      ctx.fillRect(recRight, my - 6.5 * s, 60 * s, 13 * s);
      this._drawSerrations(ctx, recRight + 4 * s, my - 5.8 * s, 9, 5.8 * s, 11.6 * s, p.gunDark);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 24 * s, my + 7 * s, 44 * s, 2.8 * s); // folded bipod
      this._drawBarrelTube(ctx, recRight + 58 * s, my, Math.max(2, mx - 10 * s + bShift - (recRight + 58 * s)), 2.6 * s, p, this.barrelHeat);
      ctx.fillStyle = p.gunDark;
      ctx.beginPath();
      ctx.moveTo(mx - 10 * s + bShift, my - 2.6 * s);
      ctx.lineTo(mx + bShift, my - 4.8 * s);
      ctx.lineTo(mx + bShift, my + 4.8 * s);
      ctx.lineTo(mx - 10 * s + bShift, my + 2.6 * s);
      ctx.closePath();
      ctx.fill();
    }

  _drawMg34(ctx: CanvasRenderingContext2D, mx: number, my: number, s: number, p: ThemePalette, pose?: BarrelPose): void {
      const bShift = pose ? pose.shiftX : 0;
      const recRight = mx - 76 * s;
      const recLeft = recRight - 64 * s;

      // Contoured sloped walnut buttstock + steel buttplate + buffer ring
      this._drawWoodStock(ctx, [
        [recLeft, my - 3 * s],
        [recLeft - 46 * s, my + 1 * s],
        [recLeft - 48 * s, my + 20 * s],
        [recLeft - 32 * s, my + 19 * s],
        [recLeft, my + 9.5 * s]
      ], p, s);
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recLeft - 49 * s, my + 1 * s, 2.6 * s, 19 * s);

      // Bakelite grip + signature dual-crescent semi/full-auto MG 34 trigger guard
      ctx.fillStyle = p.polymer;
      ctx.beginPath();
      ctx.moveTo(recLeft + 10 * s, my + 8.5 * s);
      ctx.lineTo(recLeft + 2 * s, my + 30 * s);
      ctx.lineTo(recLeft + 13 * s, my + 31 * s);
      ctx.lineTo(recLeft + 21 * s, my + 8.5 * s);
      ctx.closePath();
      ctx.fill();
      this._drawTriggerGuard(ctx, recLeft + 21 * s, my + 9 * s, 15 * s, 8.5 * s, s, p, p.gunDark);

      // Dangling brass 7.92mm belt feed
      const jY = this.beltJitter * 2.5 * Math.sin(this.shotsFired * 1.9);
      for (let b = 0; b < 5; b++) {
        const bx = recRight - 15 * s + b * 1.2 * s;
        const by = my + 9 * s + b * 5.2 * s + jY;
        ctx.fillStyle = p.brass;
        ctx.fillRect(bx, by, 7 * s, 3.2 * s);
        ctx.fillStyle = p.copper;
        ctx.fillRect(bx + 7 * s, by + 0.5 * s, 3 * s, 2.2 * s);
      }

      // Machined cylindrical MG 34 receiver, hinged top feed cover & reciprocating charging handle
      ctx.fillStyle = this._cylGrad(ctx, my - 6.2 * s, my + 9.5 * s, p.steelSilver, p.gunMid, p.gunDark);
      ctx.fillRect(recLeft, my - 6.2 * s, recRight - recLeft, 15.7 * s);
      ctx.fillStyle = p.gunMid;
      ctx.fillRect(recLeft + 16 * s, my - 9.5 * s, recRight - recLeft - 18 * s, 3.5 * s);
      ctx.fillStyle = p.steelBright;
      ctx.fillRect(recRight - 22 * s - this.boltOffset * 12 * s, my - 3 * s, 13 * s, 4 * s);

      // Iconic MG 34 circular perforated tubular barrel shroud with round cooling holes
      ctx.fillStyle = this._cylGrad(ctx, my - 5.6 * s, my + 5.6 * s, p.gunLight, p.gunMid, p.gunDark);
      ctx.fillRect(recRight, my - 5.6 * s, 64 * s, 11.2 * s);
      ctx.fillStyle = p.bg;
      for (let h = 0; h < 7; h++) {
        ctx.beginPath();
        ctx.arc(recRight + (6 + h * 8.6) * s, my, Math.max(0.8, 2.2 * s), 0, Math.PI * 2);
        ctx.fill();
      }
      if (this.barrelHeat > 0.04) {
        ctx.fillStyle = 'rgba(251, 146, 60, ' + (this.barrelHeat * 0.45).toFixed(3) + ')';
        ctx.fillRect(recRight, my - 3.6 * s, 64 * s, 7.2 * s);
      }

      // Folded front bipod + short-recoiling conical recoil booster
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(recRight + 10 * s, my + 6.5 * s, 44 * s, 3 * s);
      ctx.fillStyle = this._cylGrad(ctx, my - 5 * s, my + 5 * s, p.gunLight, p.gunDark, '#090d12');
      ctx.beginPath();
      ctx.moveTo(mx - 12 * s + bShift * 0.4, my - 5.2 * s);
      ctx.lineTo(mx + bShift * 0.4, my - 3.2 * s);
      ctx.lineTo(mx + bShift * 0.4, my + 3.2 * s);
      ctx.lineTo(mx - 12 * s + bShift * 0.4, my + 5.2 * s);
      ctx.closePath();
      ctx.fill();
    }

  _drawSuppressor(ctx: CanvasRenderingContext2D, weapon: WeaponSpec, supp: SuppressionMetrics, geom: VisualizerGeometry, state: SimStateSnapshot, p: ThemePalette, schlieren: boolean): void {
      const x0 = geom.barrelTipX;
      const x1 = geom.canExitX;
      const len = geom.canLen;
      const rad = geom.canRad;
      const my = geom.boreY;
      const s = geom.s;
      const isCutaway = state.cutawayEnabled;
      const isShotgun = weapon.canStyle === 'shotgun';
      const isWelrod = weapon.canStyle === 'welrod';
      const isWet = (supp.wetFrac || 0) > 0.05;
      const cw = geom.chamberWidth;
      const pose = this._getBarrelPose(weapon, geom);

      // Couple suppressor rotation & reciprocation directly to barrel pose (tilt on Browning pistols, linear cycle on recoil barrels)
      ctx.save();
      if (pose.tiltRad !== 0) {
        ctx.translate(pose.pivotX, pose.pivotY);
        ctx.rotate(pose.tiltRad);
        ctx.translate(-pose.pivotX + pose.shiftX, -pose.pivotY);
      } else if (pose.shiftX !== 0) {
        ctx.translate(pose.shiftX, 0);
      }

      // Outer body (cylindrical shaded if cutaway off, translucent X-ray cavity if cutaway on)
      if (!isCutaway) {
        ctx.fillStyle = this._cylGrad(ctx, my - rad, my + rad, p.gunLight, p.gunMid, p.gunDark);
        ctx.fillRect(x0, my - rad, len, rad * 2);
        if (pose.hasNielsen) {
          ctx.fillStyle = p.steelBright;
          ctx.fillRect(x0, my - rad * 0.72, 9 * s, rad * 1.44);
          ctx.strokeStyle = p.steelDark;
          ctx.lineWidth = 1;
          ctx.strokeRect(x0, my - rad * 0.72, 9 * s, rad * 1.44);
        }
        if (isWelrod) {
          ctx.fillStyle = p.gunRim;
          ctx.fillRect(x0, my - rad + 1, len, Math.max(1, 1.4 * s));
          ctx.fillStyle = p.gunDark;
          ctx.fillRect(x0 + 6 * s, my - rad, 2 * s, rad * 2);
        }
        if (this.canHeat > 0.04) {
          ctx.fillStyle = 'rgba(249, 115, 22, ' + (this.canHeat * 0.42).toFixed(3) + ')';
          ctx.fillRect(x0, my - rad, len, rad * 2);
        }
        ctx.strokeStyle = p.gunLight;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x0, my - rad, len, rad * 2);
        ctx.restore();
        return;
      }

      // Cutaway interior cavity
      ctx.fillStyle = schlieren ? '#111827' : '#0b0f16';
      ctx.fillRect(x0, my - rad, len, rad * 2);

      // Live trapped gas vortex glow in each of the 6 chambers
      for (let k = 0; k < 6; k++) {
        const c = this.chambers[k];
        if (c.pressure <= 0.01) continue;
        const cx = geom.chamberXs[k];
        const glowA = Math.min(0.88, c.pressure * 0.72);
        const pocketOffset = rad * 0.46;

        for (let sign = -1; sign <= 1; sign += 2) {
          const gy = my + sign * pocketOffset;
          const grad = ctx.createRadialGradient(cx, gy, 0.5, cx, gy, Math.max(1, cw * 0.65));
          if (schlieren) {
            grad.addColorStop(0, 'rgba(248, 250, 252, ' + glowA.toFixed(3) + ')');
            grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          } else if (isWet) {
            grad.addColorStop(0, 'rgba(186, 230, 253, ' + (glowA * 0.85).toFixed(3) + ')');
            grad.addColorStop(0.6, 'rgba(56, 189, 248, ' + (glowA * 0.42).toFixed(3) + ')');
            grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
          } else {
            const hot = Math.min(1, c.temp);
            grad.addColorStop(0, 'rgba(251, 191, 36, ' + (glowA * hot).toFixed(3) + ')');
            grad.addColorStop(0.55, 'rgba(249, 115, 22, ' + (glowA * 0.55).toFixed(3) + ')');
            grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, gy, Math.max(1, cw * 0.65), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Central bore path
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, my);
      ctx.lineTo(x1, my);
      ctx.stroke();

      // Shotgun Salvo wad-guide rails inside bore
      if (isShotgun) {
        ctx.fillStyle = p.baffleSteel;
        ctx.fillRect(x0 + 6 * s, my - 4.2 * s, len - 10 * s, 1.4 * s);
        ctx.fillRect(x0 + 6 * s, my + 2.8 * s, len - 10 * s, 1.4 * s);
      }

      // Baffles (Welrod ported rear barrel + vertical metal disk baffles vs angled K-baffles)
      const boreHalfGap = isShotgun ? 4.4 * s : 2.6 * s;
      if (isWelrod) {
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(x0, my - 3.6 * s, cw * 1.15, 7.2 * s);
        ctx.fillStyle = '#090d12';
        ctx.fillRect(x0, my - 1.6 * s, cw * 1.15, 3.2 * s);
        ctx.strokeStyle = p.baffleSteel;
        ctx.lineWidth = Math.max(1.4, 2.0 * s);
        for (let k = 1; k < 6; k++) {
          if (supp.mode === 'baffles_wipes' && (k === 2 || k >= 4)) continue;
          const bx = x0 + k * cw;
          ctx.beginPath();
          ctx.moveTo(bx, my - rad + 1.5);
          ctx.lineTo(bx, my - boreHalfGap);
          ctx.moveTo(bx, my + rad - 1.5);
          ctx.lineTo(bx, my + boreHalfGap);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = p.baffleSteel;
        ctx.lineWidth = Math.max(1.4, 1.8 * s);
        for (let k = 1; k < 6; k++) {
          const bx = x0 + k * cw;
          ctx.beginPath();
          ctx.moveTo(bx - 2.5 * s, my - rad + 1.5);
          ctx.lineTo(bx + 3.5 * s, my - boreHalfGap);
          ctx.moveTo(bx - 2.5 * s, my + rad - 1.5);
          ctx.lineTo(bx + 3.5 * s, my + boreHalfGap);
          ctx.stroke();
        }
      }

      // Elastomeric Wipes (Welrod 3 wipes at indices 2, 4, 5; standard cans 2 wipes at 4, 5)
      if (supp.mode === 'baffles_wipes') {
        const erosionGap = ((100 - clampWipeIntegrity(state.wipeIntegrity)) / 100) * 3.4 * s;
        const flexShift = Math.max(0, this.wipeFlex) * 4.2 * s;
        const wipeIndices = isWelrod ? [2, 4, 5] : [4, 5];

        for (let wPos = 0; wPos < wipeIndices.length; wPos++) {
          const wIdx = wipeIndices[wPos];
          const wx = isWelrod ? (x0 + wIdx * cw + cw * 0.2) : (geom.chamberXs[wIdx] + cw * 0.25);
          ctx.fillStyle = p.wipeRubber;
          ctx.strokeStyle = isWet ? p.cyanGlow : p.steelSilver;
          ctx.lineWidth = isWet ? 1.1 : 0.8;

          ctx.beginPath();
          ctx.moveTo(wx - 1.5 * s, my - rad + 1.5);
          ctx.lineTo(wx + 1.5 * s, my - rad + 1.5);
          ctx.lineTo(wx + 1.5 * s + flexShift, my - erosionGap - 0.5);
          ctx.lineTo(wx - 1.5 * s + flexShift * 0.6, my - erosionGap - 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(wx - 1.5 * s, my + rad - 1.5);
          ctx.lineTo(wx + 1.5 * s, my + rad - 1.5);
          ctx.lineTo(wx + 1.5 * s + flexShift, my + erosionGap + 0.5);
          ctx.lineTo(wx - 1.5 * s + flexShift * 0.6, my + erosionGap + 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        if (isWet) {
          ctx.fillStyle = p.steamCyan;
          ctx.fillRect(x0 + cw * 0.5, my - rad + 2, len - cw * 0.8, 2);
          ctx.fillRect(x0 + cw * 0.5, my + rad - 4, len - cw * 0.8, 2);
        }
      }

      // Cutaway outer shell rails & end cap
      ctx.fillStyle = p.canShell;
      ctx.fillRect(x0, my - rad - 1.5, len, 2.8);
      ctx.fillRect(x0, my + rad - 1.3, len, 2.8);
      ctx.fillRect(x0, my - rad - 1.5, 4 * s, rad * 2 + 3);
      ctx.fillRect(x1 - 3.5 * s, my - rad - 1.5, 3.5 * s, rad * 2 + 3);

      // Clear bore opening in endcap (plus visible Nielsen booster piston inside rear mount for tilting pistols)
      if (pose.hasNielsen) {
        ctx.fillStyle = p.steelBright;
        ctx.fillRect(x0 + 3 * s, my - rad + 2.5, 6 * s, rad - boreHalfGap - 2.5);
        ctx.fillRect(x0 + 3 * s, my + boreHalfGap, 6 * s, rad - boreHalfGap - 2.5);
      }
      ctx.fillStyle = schlieren ? '#0b1017' : p.bg;
      ctx.fillRect(x1 - 3.5 * s, my - boreHalfGap, 4 * s, boreHalfGap * 2);
      ctx.restore();
    }

  _drawCasings(ctx: CanvasRenderingContext2D): void {
      for (let i = 0; i < this.casings.length; i++) {
        const c = this.casings[i];
        const alpha = Math.min(1, c.life * 1.8);
        const vis = c.ammoVis || null;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.angle);
        ctx.globalAlpha = alpha;
        if (c.style === 'hull12' || c.style === 'shell12') {
          ctx.fillStyle = (vis && vis.hullColor) ? vis.hullColor : '#dc2626';
          ctx.fillRect(-6, -2.6, 9.5, 5.2);
          ctx.fillStyle = '#eab308';
          ctx.fillRect(-6, -2.6, 3.2, 5.2);
        } else {
          const len = c.style === 'brass762' ? 10.5 : c.style === 'brass556' ? 9.5 : 7.5;
          const isSteel = vis && vis.caseStyle === 'steel';
          const isNickel = vis && vis.caseStyle === 'nickel';
          ctx.fillStyle = isSteel ? '#52634d' : isNickel ? '#cbd5e1' : '#d9a32a';
          ctx.fillRect(-len / 2, -1.7, len, 3.4);
          ctx.fillStyle = isSteel ? '#6b7d65' : isNickel ? '#f8fafc' : '#fde047';
          ctx.fillRect(-len / 2, -1.7, 2.4, 3.4);
          if (c.isLiveEject) {
            ctx.fillStyle = (vis && vis.tipColor) || (vis && vis.leadNose ? '#94a3b8' : '#c87544');
            ctx.beginPath();
            ctx.moveTo(len / 2, -1.5);
            ctx.lineTo(len / 2 + 4.2, 0);
            ctx.lineTo(len / 2, 1.5);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

  _drawHud(ctx: CanvasRenderingContext2D, w: number, state: SimStateSnapshot, supp: SuppressionMetrics, monitor: OutputMonitorSample, p: ThemePalette, schlieren: boolean): void {
      const cyc = this.activeCycle;
      const isRechamber = cyc !== null && cyc.active && cyc.isRechamber;
      const isHyperActive = cyc !== null && cyc.active && !isRechamber && cyc.isHyperburst && cyc.activeRpm > 0;
      const displayRpm = isHyperActive && cyc !== null ? cyc.activeRpm : state.rpm;
      const effRpm = Math.round(displayRpm * state.timeScale);
      const rps = (effRpm / 60).toFixed(1);
      const voices = this.audio.getActiveVoiceCount();

      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';

      const scaleLabel = state.timeScale === 1 ? '1x' : state.timeScale + 'x';
      const remReal = Number.isFinite(state.nextReadySimSec)
        ? Math.max(0, state.nextReadySimSec - state.simClockSec) / Math.max(0.0005, state.timeScale)
        : 0;
      const cyclePct = cyc && cyc.active ? Math.min(99, Math.max(0, Math.round(cyc.prog * 100))) : 0;
      const cycleSuffix = isRechamber
        ? (' \u00B7 RECHAMBERING ' + cyclePct + '%')
        : (remReal > 0.12 && cyc && cyc.active ? ' \u00B7 CYCLING ' + cyclePct + '%' : '');
      const burstTag = isHyperActive && cyc !== null && cyc.burstTotal > 1 ? ' [' + cyc.burstTotal + '-Rd ' + cyc.burstStep + '/' + cyc.burstTotal + ']' : '';
      const maxBoxW = Math.max(160, w - 16);
      let line1 = state.weapon.name + ' \u00B7 ' + displayRpm + ' RPM' + burstTag + ' (' + scaleLabel + ', ' + rps + ' rps)';
      if (w < 460 && ctx.measureText(line1).width + 16 > maxBoxW) {
        line1 = state.weapon.name + ' \u00B7 ' + displayRpm + ' RPM' + burstTag + ' (' + scaleLabel + ')';
      }
      const line2 = 'Voices ' + voices + '/' + getSimConstants().maxVoices + ' \u00B7 Fired ' + this.shotsFired + ' \u00B7 -' + supp.dbReduction + ' dB' + cycleSuffix;
      const tlWidth = Math.min(maxBoxW, Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 16);

      ctx.fillStyle = schlieren ? 'rgba(15, 23, 42, 0.82)' : p.hudBg;
      this._fillRoundRect(ctx, 8, 8, tlWidth, 38, 5);
      ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.35)' : p.border;
      ctx.lineWidth = 1;
      this._strokeRoundRect(ctx, 8, 8, tlWidth, 38, 5);

      ctx.save();
      ctx.beginPath();
      ctx.rect(8, 8, Math.max(4, tlWidth - 4), 38);
      ctx.clip();
      ctx.fillStyle = schlieren ? '#f8fafc' : p.fg;
      ctx.fillText(line1, 16, 13);
      ctx.fillStyle = schlieren ? '#94a3b8' : p.muted;
      ctx.fillText(line2, 16, 28);
      ctx.restore();

      // Top-right Audio Headroom Monitor pill (stacks neatly on narrow screens)
      const pillW = Math.min(208, maxBoxW);
      const pillH = 38;
      const stackHud = tlWidth + pillW + 24 > w;
      const pillX = stackHud ? 8 : w - pillW - 8;
      const pillY = stackHud ? 50 : 8;

      ctx.fillStyle = schlieren ? 'rgba(15, 23, 42, 0.82)' : p.hudBg;
      this._fillRoundRect(ctx, pillX, pillY, pillW, pillH, 5);
      ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.35)' : p.border;
      this._strokeRoundRect(ctx, pillX, pillY, pillW, pillH, 5);

      const scopeX = pillX + 8;
      const scopeY = pillY + 8;
      const scopeW = Math.max(44, Math.min(76, pillW - 132));
      const scopeH = 22;

      ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.25)' : p.rulerLine;
      ctx.beginPath();
      ctx.moveTo(scopeX, scopeY + scopeH / 2);
      ctx.lineTo(scopeX + scopeW, scopeY + scopeH / 2);
      ctx.stroke();

      ctx.strokeStyle = monitor.clipped ? p.error : p.primary;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      if (monitor.waveform) {
        const len = monitor.waveform.length;
        const step = Math.max(1, Math.floor(len / scopeW));
        for (let i = 0; i < scopeW; i++) {
          const sample = monitor.waveform[Math.min(len - 1, i * step)] || 0;
          const clamped = Math.max(-1, Math.min(1, sample));
          const sy = scopeY + scopeH / 2 - clamped * (scopeH * 0.45);
          if (i === 0) ctx.moveTo(scopeX + i, sy);
          else ctx.lineTo(scopeX + i, sy);
        }
      } else {
        ctx.moveTo(scopeX, scopeY + scopeH / 2);
        ctx.lineTo(scopeX + scopeW, scopeY + scopeH / 2);
      }
      ctx.stroke();

      const meterX = scopeX + scopeW + 8;
      const dbText = Number.isFinite(monitor.peakDb) ? monitor.peakDb.toFixed(1) + ' dB' : '-\u221E dB';
      const badgeText = monitor.clipped ? 'CLIP' : 'CLEAN';

      ctx.fillStyle = schlieren ? '#f8fafc' : p.fg;
      ctx.fillText(dbText, meterX, pillY + 6);

      ctx.fillStyle = monitor.clipped ? p.error : p.success;
      ctx.textAlign = 'right';
      ctx.fillText(badgeText, pillX + pillW - 8, pillY + 6);
      ctx.textAlign = 'left';

      const barY = pillY + 24;
      const barW = pillW - (meterX - pillX) - 8;
      const barH = 6;
      ctx.fillStyle = schlieren ? 'rgba(148, 163, 184, 0.25)' : p.rulerLine;
      ctx.fillRect(meterX, barY, barW, barH);

      const normLevel = Number.isFinite(monitor.peakDb)
        ? Math.min(1, Math.max(0, (monitor.peakDb + 48) / 48))
        : 0;
      ctx.fillStyle = monitor.clipped ? p.error : normLevel > 0.85 ? p.warning : p.success;
      ctx.fillRect(meterX, barY, Math.round(barW * normLevel), barH);
    }

  _traceRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, r);
      } else {
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      }
    }

  _fillRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
      this._traceRoundRect(ctx, x, y, w, h, r);
      ctx.fill();
    }

  _strokeRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
      this._traceRoundRect(ctx, x, y, w, h, r);
      ctx.stroke();
    }
}
