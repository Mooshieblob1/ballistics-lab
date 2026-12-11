import { BallisticsAudioEngine } from '$lib/audio/audioEngine.js';
import type {
  AmmoMode,
  AmmoTypeSpec,
  BallisticsSolution,
  CycleEvent,
  FluidBoundaryMode,
  SuppressionMetrics,
  SuppressorMode,
  WeaponGroupSpec,
  WeaponId,
  WeaponSpec,
  WipeWetMode
} from '$lib/generated/index.js';
import { ActionXrayRenderer } from '$lib/render/actionXrayRenderer.js';
import { BallisticsVisualizer } from '$lib/render/ballisticsVisualizer.js';
import type { SimStateSnapshot } from '$lib/render/types.js';
import {
  clampRpm,
  computeAcousticRpm,
  computeBallistics,
  computeBurstStepRpm,
  computeCycleReadiness,
  computeSuppressionMetrics,
  computeWipeWearPerShot,
  depleteWetFluid,
  erodeWipeIntegrity,
  getSimConstants,
  getWeaponById,
  getWeaponCatalog,
  isInherentlySubsonic,
  isWipeIncompatibleAmmo,
  resolveAmmoMode,
  resolveSuppressorMode,
  rpmToSlider,
  sliderToRpm
} from '$lib/wasm/engine.js';

export interface SimControllerState {
  weaponId: WeaponId;
  rpm: number;
  timeScale: number;
  suppressorMode: SuppressorMode;
  cutawayEnabled: boolean;
  schlierenEnabled: boolean;
  fluidBoundaryMode: FluidBoundaryMode;
  wipeIntegrity: number;
  wipeWetMode: WipeWetMode;
  wetFluid: number;
  canOxygen: number;
  ammoMode: AmmoMode;
  preferredAmmoMode: AmmoMode;
  ammoTypeId: string | null;
  shotgunPayload: string;
  rangeMeters: number;
  isHoldFiring: boolean;
  isAuto: boolean;
  isKeyFiring: boolean;
  burstRemaining: number;
  isBurstMode: boolean;
  burstTotal: number;
  burstIndex: number;
  cycleEvents: CycleEvent[];
  simClockSec: number;
  lastClockRealSec: number | null;
  clockUsesAudio: boolean;
  lastShotSimSec: number;
  nextReadySimSec: number;
  cycleDurSim: number;
  lastShotTime: number;
  shotStreak: number;
  nextShotTime: number;
  schedulerTimerId: number | null;
  muted: boolean;
  volumePct: number;
}

export interface AmmoButtonView {
  id: string;
  label: string;
  title: string;
  active: boolean;
  disabled: boolean;
}

export interface LabViewModel {
  weaponGroups: Array<{ label: string; items: Array<{ id: WeaponId; label: string }> }>;
  weaponId: WeaponId;
  actionLabel: string;
  caliberLabel: string;
  isShotgun: boolean;
  rpm: number;
  rpmSliderValue: number;
  minRpm: number;
  maxRpm: number;
  timeScales: number[];
  timeScale: number;
  rangeScales: number[];
  rangeMeters: number;
  isFiring: boolean;
  isAuto: boolean;
  burstLabel: string;
  burstTitle: string;
  fireTitle: string;
  suppressorMode: SuppressorMode;
  noneSuppDisabled: boolean;
  bafflesSuppDisabled: boolean;
  bafflesWipesDisabled: boolean;
  bafflesWipesTitle: string;
  suppDbText: string;
  suppCompatNote: string;
  cutawayEnabled: boolean;
  schlierenEnabled: boolean;
  fluidBoundaryMode: FluidBoundaryMode;
  xrayStacked: boolean;
  wipeActive: boolean;
  wipeWetMode: WipeWetMode;
  wipePct: number;
  wipeMeterClass: 'meter-ok' | 'meter-warn' | 'meter-bad';
  wipeWearText: string;
  isWetActive: boolean;
  wetPct: number;
  ammoMode: AmmoMode;
  superAmmoDisabled: boolean;
  ammoCompatNote: string;
  hasAmmoTypes: boolean;
  ammoTypeLabel: string;
  ammoProfileBadge: string;
  ammoButtons: AmmoButtonView[];
  ammoLoadNote: string;
  velText: string;
  machText: string;
  energyText: string;
  coneText: string;
  dropLabel: string;
  dropText: string;
  muted: boolean;
  volumePct: number;
  physicsStatus: string;
}

function resolveAmmoTypeObj(weapon: WeaponSpec, ammoTypeId: string | null): AmmoTypeSpec | null {
  const list = weapon.ammoTypes;
  if (!list || list.length === 0) return null;
  if (ammoTypeId) {
    const found = list.find((a) => a.id === ammoTypeId);
    if (found) return found;
  }
  return list[0];
}

export function createSsrFallbackViewModel(): LabViewModel {
  return {
    weaponGroups: [
      {
        label: 'Modern Rifles & Carbines',
        items: [{ id: 'm4a1', label: 'M4A1 Carbine (5.56x45mm)' }]
      }
    ],
    weaponId: 'm4a1',
    actionLabel: 'DI Gas',
    caliberLabel: '5.56x45mm',
    isShotgun: false,
    rpm: 800,
    rpmSliderValue: 562,
    minRpm: 6,
    maxRpm: 6000,
    timeScales: [1, 0.5, 0.25, 0.1, 0.05, 0.01, 0.002],
    timeScale: 1,
    rangeScales: [5, 50, 300],
    rangeMeters: 50,
    isFiring: false,
    isAuto: false,
    burstLabel: '3-Rd',
    burstTitle: '3-Rd Burst @ 800 RPM',
    fireTitle: 'Hold to Fire @ 800 RPM',
    suppressorMode: 'none',
    noneSuppDisabled: false,
    bafflesSuppDisabled: false,
    bafflesWipesDisabled: false,
    bafflesWipesTitle: '',
    suppDbText: '0 dB',
    suppCompatNote: '',
    cutawayEnabled: true,
    schlierenEnabled: false,
    fluidBoundaryMode: 'open',
    xrayStacked: false,
    wipeActive: false,
    wipeWetMode: 'dry',
    wipePct: 100,
    wipeMeterClass: 'meter-ok',
    wipeWearText: '',
    isWetActive: false,
    wetPct: 100,
    ammoMode: 'super',
    superAmmoDisabled: false,
    ammoCompatNote: '',
    hasAmmoTypes: true,
    ammoTypeLabel: 'Ammunition Load',
    ammoProfileBadge: 'FMJ BT',
    ammoButtons: [
      {
        id: '556_m193',
        label: '55gr M193 FMJ',
        title: '5.56x45mm 55gr M193 FMJ-BT',
        active: true,
        disabled: false
      },
      {
        id: '556_m855a1',
        label: '62gr M855A1 EPR',
        title: '5.56x45mm 62gr M855A1 EPR Penetrator',
        active: false,
        disabled: false
      },
      {
        id: '556_mk262',
        label: '77gr Mk262 OTM',
        title: '5.56x45mm 77gr Mk262 OTM Match',
        active: false,
        disabled: false
      },
      {
        id: '556_jhp',
        label: '55gr Varmint JHP',
        title: '5.56x45mm 55gr Hollow Point (JHP)',
        active: false,
        disabled: false
      }
    ],
    ammoLoadNote: '',
    velText: '910 m/s',
    machText: 'M 2.65',
    energyText: '1475 J',
    coneText: '22.1\u00B0',
    dropLabel: 'Drop @ 50m',
    dropText: '1.6 cm',
    muted: false,
    volumePct: 78,
    physicsStatus: 'Unsuppressed supersonic: full Mach 1 blast plume, shock diamonds, and ballistic crack.'
  };
}

export class BallisticsLabController {
  audio: BallisticsAudioEngine;
  visualizer: BallisticsVisualizer | null = null;
  xrayRenderer: ActionXrayRenderer | null = null;
  state: SimControllerState;
  private onNotify: (() => void) | null;
  private weaponGroupsCache: Array<{ label: string; items: Array<{ id: WeaponId; label: string }> }> | null = null;

  constructor(onNotify?: () => void) {
    this.onNotify = onNotify ?? null;
    this.audio = new BallisticsAudioEngine();
    this.state = {
      weaponId: 'm4a1',
      rpm: 800,
      timeScale: 1,
      suppressorMode: 'none',
      cutawayEnabled: true,
      schlierenEnabled: false,
      fluidBoundaryMode: 'open',
      wipeIntegrity: 100,
      wipeWetMode: 'dry',
      wetFluid: 100,
      canOxygen: 1.0,
      ammoMode: 'super',
      preferredAmmoMode: 'super',
      ammoTypeId: null,
      shotgunPayload: 'buckshot',
      rangeMeters: 50,
      isHoldFiring: false,
      isAuto: false,
      isKeyFiring: false,
      burstRemaining: 0,
      isBurstMode: false,
      burstTotal: 0,
      burstIndex: 0,
      cycleEvents: [],
      simClockSec: 0,
      lastClockRealSec: null,
      clockUsesAudio: false,
      lastShotSimSec: -Infinity,
      nextReadySimSec: -Infinity,
      cycleDurSim: 60 / 800,
      lastShotTime: -Infinity,
      shotStreak: 0,
      nextShotTime: 0,
      schedulerTimerId: null,
      muted: false,
      volumePct: 78
    };
    this.selectWeapon('m4a1');
  }

  private emit(): void {
    if (this.onNotify) this.onNotify();
  }

  attachRenderers(simCanvas: HTMLCanvasElement, xrayCanvas: HTMLCanvasElement): void {
    this.detachRenderers();
    this.visualizer = new BallisticsVisualizer(simCanvas, this.audio, () => this.getSimStateSnapshot());
    this.xrayRenderer = new ActionXrayRenderer(xrayCanvas, this.visualizer, () => this.getSimStateSnapshot());
  }

  detachRenderers(): void {
    this.stopAllFiring();
    if (this.xrayRenderer) {
      this.xrayRenderer.destroy();
      this.xrayRenderer = null;
    }
    if (this.visualizer) {
      this.visualizer.destroy();
      this.visualizer = null;
    }
  }

  refreshTheme(): void {
    this.visualizer?.refreshTheme();
    this.xrayRenderer?.refreshTheme();
  }

  forceXrayResize(): void {
    this.xrayRenderer?.forceResize();
  }

  stepFrame(nowMs: number, readoutEl?: HTMLElement | null): string {
    this.syncSimClock();
    this.visualizer?.step(nowMs);
    this.xrayRenderer?.draw(readoutEl ?? null);
    return this.xrayRenderer?.getLastReadout() ?? 'Locked / Ready';
  }

  isFiringActive(): boolean {
    return (
      this.state.isHoldFiring ||
      this.state.isAuto ||
      this.state.isKeyFiring ||
      this.state.burstRemaining > 0
    );
  }

  syncSimClock(): number {
    const hasAudio = Boolean(this.audio.ctx && this.audio.ctx.state === 'running');
    const nowReal =
      hasAudio && this.audio.ctx ? this.audio.ctx.currentTime : performance.now() / 1000;
    if (this.state.lastClockRealSec === null || this.state.clockUsesAudio !== hasAudio) {
      this.state.lastClockRealSec = nowReal;
      this.state.clockUsesAudio = hasAudio;
      return this.state.simClockSec;
    }
    const realDt = Math.max(0, Math.min(0.12, nowReal - this.state.lastClockRealSec));
    this.state.lastClockRealSec = nowReal;
    this.state.simClockSec += realDt * this.state.timeScale;
    if (!this.isFiringActive() && this.state.canOxygen < 1.0 && realDt > 0) {
      const prevO2 = this.state.canOxygen;
      this.state.canOxygen = Math.min(1.0, prevO2 + 0.22 * realDt);
      if (prevO2 <= 0.65 && this.state.canOxygen > 0.65) {
        this.emit();
      }
    }
    return this.state.simClockSec;
  }

  getSimStateSnapshot(): SimStateSnapshot {
    return {
      weapon: getWeaponById(this.state.weaponId),
      rpm: this.state.rpm,
      timeScale: this.state.timeScale,
      suppressorMode: this.state.suppressorMode,
      cutawayEnabled: this.state.cutawayEnabled,
      schlierenEnabled: this.state.schlierenEnabled,
      fluidBoundaryMode: this.state.fluidBoundaryMode,
      wipeIntegrity: this.state.wipeIntegrity,
      wipeWetMode: this.state.wipeWetMode,
      wetFluid: this.state.wetFluid,
      ammoMode: this.state.ammoMode,
      ammoTypeId: this.state.ammoTypeId,
      shotgunPayload: this.state.shotgunPayload,
      rangeMeters: this.state.rangeMeters,
      simClockSec: this.state.simClockSec,
      lastShotSimSec: this.state.lastShotSimSec,
      nextReadySimSec: this.state.nextReadySimSec,
      cycleDurSim: this.state.cycleDurSim,
      cycleEvents: this.state.cycleEvents,
      isBurstMode: this.state.isBurstMode,
      isFiring: this.isFiringActive()
    };
  }

  private getWeaponGroups(): Array<{ label: string; items: Array<{ id: WeaponId; label: string }> }> {
    if (this.weaponGroupsCache) return this.weaponGroupsCache;
    const cat = getWeaponCatalog();
    this.weaponGroupsCache = cat.groups.map((grp: WeaponGroupSpec) => ({
      label: grp.label,
      items: grp.ids.map((id) => {
        const w = getWeaponById(id);
        return { id: w.id, label: `${w.name} (${w.caliber})` };
      })
    }));
    return this.weaponGroupsCache;
  }

  private resolveNormalizedState(): {
    weapon: WeaponSpec;
    activeAmmo: AmmoTypeSpec | null;
    supp: SuppressionMetrics;
    ball: BallisticsSolution;
    wipeBlockedByAmmo: boolean;
  } {
    const weapon = getWeaponById(this.state.weaponId);
    const activeAmmo = resolveAmmoTypeObj(weapon, this.state.ammoTypeId);
    this.state.ammoTypeId = activeAmmo ? activeAmmo.id : null;
    if (weapon.isShotgun && activeAmmo) {
      this.state.shotgunPayload = activeAmmo.id;
    }
    this.state.suppressorMode = resolveSuppressorMode(
      weapon.id,
      this.state.suppressorMode,
      this.state.ammoTypeId
    );
    this.state.ammoMode = resolveAmmoMode(
      weapon.id,
      this.state.ammoMode,
      this.state.ammoTypeId
    );
    const supp = computeSuppressionMetrics(
      weapon.id,
      this.state.suppressorMode,
      this.state.wipeIntegrity,
      this.state.wipeWetMode,
      this.state.wetFluid,
      this.state.ammoTypeId
    );
    const ball = computeBallistics(
      weapon.id,
      this.state.ammoMode,
      this.state.ammoTypeId ?? this.state.shotgunPayload,
      this.state.rangeMeters
    );
    const wipeBlockedByAmmo = isWipeIncompatibleAmmo(weapon.id, this.state.ammoTypeId);
    return { weapon, activeAmmo, supp, ball, wipeBlockedByAmmo };
  }

  getViewModel(): LabViewModel {
    const consts = getSimConstants();
    const { weapon, activeAmmo, supp, ball, wipeBlockedByAmmo } = this.resolveNormalizedState();
    const isFiring = this.isFiringActive();
    const burstN = weapon.burstCount ?? 3;
    const hasHyperburst = typeof weapon.burstRpm === 'number' && Number.isFinite(weapon.burstRpm) && weapon.burstRpm > 0;
    const dynBurstRpm = hasHyperburst ? computeBurstStepRpm(weapon.id, this.state.rpm) : this.state.rpm;
    const burstLabel = `${burstN}-Rd`;
    const burstTitle = hasHyperburst
      ? `${burstN}-Rd Hyperburst @ ${dynBurstRpm} RPM (Hold/Auto: ${this.state.rpm} RPM)`
      : `${burstN}-Rd Burst @ ${this.state.rpm} RPM`;
    const fireTitle = hasHyperburst
      ? `Hold to Fire @ ${this.state.rpm} RPM (normal full-auto)`
      : `Hold to Fire @ ${this.state.rpm} RPM`;

    const noneSuppDisabled = weapon.integralSuppressor;
    const bafflesSuppDisabled = !weapon.canSuppress;
    const bafflesWipesDisabled = !weapon.canSuppress || !weapon.allowWipes || wipeBlockedByAmmo;
    const bafflesWipesTitle =
      weapon.canSuppress && weapon.allowWipes && wipeBlockedByAmmo
        ? 'Disabled: hollow-point (JHP) catches rubber wipes and risks baffle lock'
        : '';
    const suppDbText = supp.dbReduction > 0 ? `-${supp.dbReduction} dB` : '0 dB';

    let suppCompatNote = '';
    if (!weapon.canSuppress) {
      suppCompatNote = weapon.noSuppressReason ?? '';
    } else if (weapon.integralSuppressor) {
      suppCompatNote = weapon.integralReason ?? '';
    } else if (!weapon.allowWipes) {
      suppCompatNote = weapon.noWipesReason ?? '';
    } else if (wipeBlockedByAmmo) {
      suppCompatNote =
        'Hollow-point (JHP) catches rubber wipes and risks baffle lock - use Baffles only or switch to FMJ/solid load.';
    }

    const wipesActive = supp.mode === 'baffles_wipes';
    const pct = Math.round(this.state.wipeIntegrity);
    const wipeMeterClass: 'meter-ok' | 'meter-warn' | 'meter-bad' =
      pct >= 60 ? 'meter-ok' : pct >= 25 ? 'meter-warn' : 'meter-bad';
    const isWetActive = wipesActive && this.state.wipeWetMode === 'wet';
    const wetPct = Math.round(this.state.wetFluid);

    let wipeWearText = '';
    if (wipesActive) {
      const wearPerShot = computeWipeWearPerShot(
        weapon.id,
        this.state.ammoMode,
        activeAmmo?.id ?? null,
        supp.mode,
        this.state.wipeIntegrity,
        this.state.wipeWetMode,
        this.state.wetFluid
      );
      const estRounds = Math.max(1, Math.round(100 / wearPerShot));
      wipeWearText =
        `Wear: -${wearPerShot.toFixed(1)}%/rd (${ball.bulletProfileLabel} \u00B7 ~${estRounds} rds)` +
        (isWetActive ? ' \u00B7 wet -18%' : '');
    }

    const subsonicLocked = isInherentlySubsonic(weapon.id, this.state.ammoTypeId);
    const ammoCompatNote = subsonicLocked
      ? activeAmmo?.subsonicReason ??
        weapon.subsonicReason ??
        `${ball.caliberLabel} is inherently subsonic (< 343 m/s).`
      : '';

    const hasAmmoTypes = weapon.ammoTypes.length > 0;
    let hasWipeBlockedOption = false;
    const ammoButtons: AmmoButtonView[] = weapon.ammoTypes.map((candidate) => {
      const blocked = wipesActive && isWipeIncompatibleAmmo(weapon.id, candidate.id);
      if (blocked) hasWipeBlockedOption = true;
      return {
        id: candidate.id,
        label: candidate.shortLabel || candidate.name,
        title: blocked
          ? `${candidate.name} - disabled with rubber wipes (risks baffle lock); switch to None or Baffles`
          : candidate.name,
        active: activeAmmo ? activeAmmo.id === candidate.id : false,
        disabled: blocked
      };
    });

    const ammoLoadNote =
      hasAmmoTypes && hasWipeBlockedOption
        ? 'JHP disabled while rubber wipes are mounted (expands on wipes and risks baffle lock) - switch to None or Baffles to load JHP.'
        : '';

    const velText = `${ball.velMs} m/s`;
    const machText = `M ${ball.mach.toFixed(2)}`;
    const energyText = `${Math.round(ball.energyJ)} J`;
    const coneText =
      typeof ball.machAngleDeg === 'number' && Number.isFinite(ball.machAngleDeg)
        ? `${ball.machAngleDeg.toFixed(1)}\u00B0`
        : 'Subsonic';
    const dropLabel = `Drop @ ${this.state.rangeMeters}m`;
    const dropText =
      ball.dropAtRangeM < 1.0
        ? `${(ball.dropAtRangeM * 100).toFixed(1)} cm`
        : `${ball.dropAtRangeM.toFixed(2)} m`;

    let physicsStatus: string;
    if (supp.mode === 'none') {
      physicsStatus = ball.isSupersonic
        ? 'Unsuppressed supersonic: full Mach 1 blast plume, shock diamonds, and ballistic crack.'
        : 'Unsuppressed subsonic: still a loud muzzle bang & flash (~150+ dB), only the downrange supersonic crack is gone.';
    } else if (ball.isSupersonic) {
      physicsStatus =
        'Suppressed supersonic: muzzle pop trapped in baffles, but supersonic crack remains active.';
    } else {
      const isWet = supp.wetFrac > 0.05;
      const frpNote =
        !isWet && this.state.canOxygen > 0.65
          ? ' (First-Round Pop ready)'
          : isWet
            ? ' (FRP quenched by ablative coolant)'
            : '';
      if (supp.mode === 'baffles_wipes') {
        if (isWet) {
          physicsStatus = `Wet ablative wipes (${wetPct}% coolant, -${supp.dbReduction} dB): steam flash cooling & ultra-quiet pneumatic pop${frpNote}.`;
        } else if (this.state.wipeIntegrity >= 55) {
          physicsStatus = `Subsonic + fresh dry wipes: sharp pneumatic pop + mechanical cycle (-${supp.dbReduction} dB)${frpNote}.`;
        } else if (this.state.wipeIntegrity >= 30) {
          physicsStatus = `Dry wipes eroded (${pct}%): pop & gas leakage rising toward Baffles-only level (-${supp.dbReduction} dB)${frpNote}. Replace wipes to restore seal.`;
        } else {
          physicsStatus = `Dry wipes blown out (${pct}%): fewer baffles than a dedicated baffle can (-${supp.dbReduction} dB, louder than Baffles-only)${frpNote}. Replace wipes to restore seal.`;
        }
      } else {
        physicsStatus = `Subsonic + baffles: pneumatic pop + cycle (-${supp.dbReduction} dB)${frpNote}.`;
      }
    }

    return {
      weaponGroups: this.getWeaponGroups(),
      weaponId: weapon.id,
      actionLabel: weapon.actionLabel || 'Action',
      caliberLabel: ball.caliberLabel,
      isShotgun: weapon.isShotgun,
      rpm: this.state.rpm,
      rpmSliderValue: rpmToSlider(this.state.rpm),
      minRpm: consts.minRpm,
      maxRpm: consts.maxRpm,
      timeScales: consts.timeScales,
      timeScale: this.state.timeScale,
      rangeScales: consts.rangeScales,
      rangeMeters: this.state.rangeMeters,
      isFiring,
      isAuto: this.state.isAuto,
      burstLabel,
      burstTitle,
      fireTitle,
      suppressorMode: supp.mode,
      noneSuppDisabled,
      bafflesSuppDisabled,
      bafflesWipesDisabled,
      bafflesWipesTitle,
      suppDbText,
      suppCompatNote,
      cutawayEnabled: this.state.cutawayEnabled,
      schlierenEnabled: this.state.schlierenEnabled,
      fluidBoundaryMode: this.state.fluidBoundaryMode,
      xrayStacked: supp.mode !== 'none' && weapon.canSuppress,
      wipeActive: wipesActive,
      wipeWetMode: this.state.wipeWetMode,
      wipePct: pct,
      wipeMeterClass,
      wipeWearText,
      isWetActive,
      wetPct,
      ammoMode: this.state.ammoMode,
      superAmmoDisabled: subsonicLocked,
      ammoCompatNote,
      hasAmmoTypes,
      ammoTypeLabel: weapon.isShotgun ? '12-Gauge Load' : 'Ammunition Load',
      ammoProfileBadge: ball.bulletProfileLabel,
      ammoButtons,
      ammoLoadNote,
      velText,
      machText,
      energyText,
      coneText,
      dropLabel,
      dropText,
      muted: this.state.muted,
      volumePct: this.state.volumePct,
      physicsStatus
    };
  }

  setRpm(newRpm: number, preserveCycleDur = false): void {
    this.syncSimClock();
    const clamped = clampRpm(newRpm);
    this.state.rpm = clamped;
    const effRpm = clamped * this.state.timeScale;
    this.audio.updateRateFilter(this.isFiringActive() ? effRpm : 0);

    if (
      !preserveCycleDur &&
      !this.state.isBurstMode &&
      Number.isFinite(this.state.lastShotSimSec) &&
      this.state.nextReadySimSec > this.state.simClockSec
    ) {
      this.state.cycleDurSim = 60 / clamped;
      this.state.nextReadySimSec = this.state.lastShotSimSec + this.state.cycleDurSim;
      if (this.state.cycleEvents.length > 0) {
        const lastEv = this.state.cycleEvents[this.state.cycleEvents.length - 1];
        if (
          lastEv &&
          !lastEv.isHyperburst &&
          Math.abs(lastEv.startSimSec - this.state.lastShotSimSec) < 1e-6
        ) {
          lastEv.durSim = this.state.cycleDurSim;
          lastEv.endSimSec = lastEv.startSimSec + this.state.cycleDurSim;
          lastEv.activeRpm = clamped;
        }
      }
    }

    if (this.audio.ctx) {
      this.state.nextShotTime = computeCycleReadiness(
        this.state.simClockSec,
        this.state.nextReadySimSec,
        this.state.timeScale,
        this.audio.ctx.currentTime
      ).nextRealTime;
    }
    this.emit();
  }

  setRpmFromSlider(sliderVal: number): void {
    this.setRpm(sliderToRpm(sliderVal));
  }

  selectWeapon(id: WeaponId): void {
    const cat = getWeaponCatalog();
    const w = cat.weapons[id];
    if (!w) return;
    this.state.weaponId = id;
    this.state.isBurstMode = false;
    this.state.burstRemaining = 0;
    this.state.burstTotal = 0;
    this.state.burstIndex = 0;
    this.state.cycleEvents.length = 0;
    this.state.lastShotTime = -Infinity;
    this.state.shotStreak = 0;
    this.state.lastShotSimSec = -Infinity;
    this.state.nextReadySimSec = -Infinity;
    this.state.canOxygen = 1.0;
    this.visualizer?.resetRecoil();

    const defaultAmmo = resolveAmmoTypeObj(w, null);
    this.state.ammoTypeId = defaultAmmo ? defaultAmmo.id : null;
    if (w.isShotgun && defaultAmmo) {
      this.state.shotgunPayload = defaultAmmo.id;
    }
    if (w.integralSuppressor) {
      this.state.suppressorMode = 'baffles_wipes';
    }
    this.state.ammoMode = resolveAmmoMode(id, this.state.preferredAmmoMode, this.state.ammoTypeId);
    this.setRpm(w.defaultRpm);
  }

  setTimeScale(scale: number): void {
    const scales = getSimConstants().timeScales;
    if (!scales.includes(scale)) return;
    this.syncSimClock();
    this.state.timeScale = scale;
    this.setRpm(this.state.rpm, true);
  }

  cycleTimeScale(reverse = false): void {
    const scales = getSimConstants().timeScales;
    this.syncSimClock();
    const idx = scales.indexOf(this.state.timeScale);
    const nextIdx = reverse
      ? (idx - 1 + scales.length) % scales.length
      : (idx + 1) % scales.length;
    this.state.timeScale = scales[nextIdx];
    this.setRpm(this.state.rpm, true);
  }

  setSuppressorMode(mode: SuppressorMode): void {
    const consts = getSimConstants();
    if (!consts.suppressorModes.includes(mode)) return;
    this.state.suppressorMode = resolveSuppressorMode(
      this.state.weaponId,
      mode,
      this.state.ammoTypeId
    );
    this.emit();
  }

  toggleCutaway(): void {
    this.state.cutawayEnabled = !this.state.cutawayEnabled;
    this.emit();
  }

  toggleSchlieren(): void {
    this.state.schlierenEnabled = !this.state.schlierenEnabled;
    this.emit();
  }

  setFluidBoundaryMode(mode: FluidBoundaryMode): void {
    if (mode !== 'open' && mode !== 'box') return;
    this.state.fluidBoundaryMode = mode;
    this.visualizer?.fluidField.setEnclosedBox(mode === 'box');
    this.emit();
  }

  toggleFluidBoundaryMode(): void {
    this.setFluidBoundaryMode(this.state.fluidBoundaryMode === 'box' ? 'open' : 'box');
  }

  setWipeWetMode(mode: WipeWetMode): void {
    const consts = getSimConstants();
    if (!consts.wetModes.includes(mode)) return;
    this.state.wipeWetMode = mode;
    this.emit();
  }

  replaceWipes(): void {
    this.state.wipeIntegrity = 100;
    if (this.state.wipeWetMode === 'wet') {
      this.state.wetFluid = 100;
    }
    this.emit();
  }

  rewetWipes(): void {
    this.state.wetFluid = 100;
    this.emit();
  }

  setAmmoMode(mode: AmmoMode): void {
    const consts = getSimConstants();
    if (!consts.ammoModes.includes(mode)) return;
    const resolved = resolveAmmoMode(this.state.weaponId, mode, this.state.ammoTypeId);
    this.state.ammoMode = resolved;
    if (!isInherentlySubsonic(this.state.weaponId, this.state.ammoTypeId)) {
      this.state.preferredAmmoMode = resolved;
    }
    this.emit();
  }

  setRangeMeters(range: number): void {
    const consts = getSimConstants();
    if (!consts.rangeScales.includes(range)) return;
    this.state.rangeMeters = range;
    this.emit();
  }

  selectAmmoType(nextId: string): void {
    const weapon = getWeaponById(this.state.weaponId);
    const nextAmmo = weapon.ammoTypes.find((a) => a.id === nextId) ?? null;
    if (!nextAmmo || nextAmmo.id === this.state.ammoTypeId) return;
    if (
      this.state.suppressorMode === 'baffles_wipes' &&
      isWipeIncompatibleAmmo(weapon.id, nextAmmo.id)
    ) {
      return;
    }

    const prevBall = computeBallistics(
      weapon.id,
      this.state.ammoMode,
      this.state.ammoTypeId,
      this.state.rangeMeters
    );

    this.state.ammoTypeId = nextAmmo.id;
    if (weapon.isShotgun) {
      this.state.shotgunPayload = nextAmmo.id;
    }
    this.state.ammoMode = resolveAmmoMode(weapon.id, this.state.preferredAmmoMode, nextAmmo.id);
    const nextBall = computeBallistics(
      weapon.id,
      this.state.ammoMode,
      nextAmmo.id,
      this.state.rangeMeters
    );

    this.triggerRechamber(weapon, prevBall, nextBall);
    this.emit();
  }

  private triggerRechamber(
    weapon: WeaponSpec,
    prevBall: BallisticsSolution,
    nextBall: BallisticsSolution
  ): void {
    this.stopAllFiring();
    this.syncSimClock();
    const ts = Math.max(0.002, Number(this.state.timeScale) || 1);
    const durSim = 0.42 * ts;
    this.state.cycleEvents.push({
      startSimSec: this.state.simClockSec,
      durSim,
      endSimSec: this.state.simClockSec + durSim,
      burstStep: 0,
      burstTotal: 0,
      isHyperburst: false,
      isRechamber: true,
      rechamberLabel: nextBall.ammoType
        ? nextBall.ammoType.shortLabel || nextBall.ammoType.name
        : '',
      prevAmmo: prevBall.visual,
      nextAmmo: nextBall.visual,
      activeRpm: 0
    });
    while (
      this.state.cycleEvents.length > 24 ||
      (this.state.cycleEvents.length > 1 &&
        this.state.cycleEvents[0].endSimSec < this.state.simClockSec - 0.5)
    ) {
      this.state.cycleEvents.shift();
    }
    this.visualizer?.triggerRechamberEffect(weapon, prevBall, this.getSimStateSnapshot());
    this.audio.playRechamberSound(weapon);
  }

  toggleMute(): void {
    const nextMute = !this.audio.muted;
    this.audio.setMuted(nextMute);
    this.state.muted = nextMute;
    this.emit();
  }

  setVolumePct(pctRaw: number): void {
    const pct = Math.min(100, Math.max(0, Math.round(Number(pctRaw) || 0)));
    this.state.volumePct = pct;
    this.audio.setVolume(pct / 100);
    this.emit();
  }

  resetSession(): void {
    this.visualizer?.resetStats();
    this.state.isBurstMode = false;
    this.state.burstRemaining = 0;
    this.state.burstTotal = 0;
    this.state.burstIndex = 0;
    this.state.cycleEvents.length = 0;
    this.state.lastShotTime = -Infinity;
    this.state.shotStreak = 0;
    this.state.lastShotSimSec = -Infinity;
    this.state.nextReadySimSec = -Infinity;
    this.state.wipeIntegrity = 100;
    this.state.wetFluid = 100;
    this.state.canOxygen = 1.0;
    this.emit();
  }

  beginHoldFire(): void {
    this.state.isBurstMode = false;
    this.state.burstRemaining = 0;
    this.state.burstTotal = 0;
    this.state.burstIndex = 0;
    this.state.isHoldFiring = true;
    this.startScheduler();
  }

  endHoldFire(): void {
    if (!this.state.isHoldFiring) return;
    this.state.isHoldFiring = false;
    if (!this.isFiringActive()) {
      this.stopScheduler();
    } else {
      this.emit();
    }
  }

  beginKeyFire(): void {
    if (this.state.isKeyFiring) return;
    this.state.isBurstMode = false;
    this.state.burstRemaining = 0;
    this.state.burstTotal = 0;
    this.state.burstIndex = 0;
    this.state.isKeyFiring = true;
    this.startScheduler();
  }

  endKeyFire(): void {
    if (!this.state.isKeyFiring) return;
    this.state.isKeyFiring = false;
    if (!this.isFiringActive()) {
      this.stopScheduler();
    } else {
      this.emit();
    }
  }

  triggerSingle(): void {
    if (
      this.state.isAuto ||
      this.state.isHoldFiring ||
      this.state.isKeyFiring ||
      this.state.burstRemaining > 0
    ) {
      return;
    }
    const ctx = this.audio.ensureStarted();
    if (!ctx) return;
    this.syncSimClock();
    const cr = computeCycleReadiness(
      this.state.simClockSec,
      this.state.nextReadySimSec,
      this.state.timeScale,
      ctx.currentTime
    );
    if (cr.remReal > 0.004) return;
    this.state.isBurstMode = false;
    this.state.burstTotal = 0;
    this.state.burstIndex = 0;
    this.state.burstRemaining = 1;
    this.startScheduler();
  }

  triggerBurst(): void {
    if (
      this.state.isAuto ||
      this.state.isHoldFiring ||
      this.state.isKeyFiring ||
      this.state.burstRemaining > 0
    ) {
      return;
    }
    const ctx = this.audio.ensureStarted();
    if (!ctx) return;
    this.syncSimClock();
    const cr = computeCycleReadiness(
      this.state.simClockSec,
      this.state.nextReadySimSec,
      this.state.timeScale,
      ctx.currentTime
    );
    if (cr.remReal > 0.004) return;
    const burstN = getWeaponById(this.state.weaponId).burstCount ?? 3;
    this.state.isBurstMode = true;
    this.state.burstTotal = burstN;
    this.state.burstIndex = 0;
    this.state.burstRemaining = burstN;
    this.startScheduler();
  }

  toggleAuto(): void {
    this.state.isAuto = !this.state.isAuto;
    this.state.isBurstMode = false;
    this.state.burstRemaining = 0;
    this.state.burstTotal = 0;
    this.state.burstIndex = 0;
    if (this.state.isAuto) {
      this.startScheduler();
    } else if (!this.isFiringActive()) {
      this.stopScheduler();
    } else {
      this.emit();
    }
  }

  stopAllFiring(): void {
    this.state.isHoldFiring = false;
    this.state.isAuto = false;
    this.state.isKeyFiring = false;
    this.state.isBurstMode = false;
    this.state.burstRemaining = 0;
    this.state.burstTotal = 0;
    this.state.burstIndex = 0;
    this.state.cycleEvents = this.state.cycleEvents.filter(
      (ev) => ev.startSimSec <= this.state.simClockSec
    );
    this.visualizer?.clearPending();
    this.stopScheduler();
  }

  runScheduler(): void {
    if (!this.isFiringActive()) {
      this.state.isBurstMode = false;
      this.stopScheduler();
      return;
    }
    const ctx = this.audio.ctx;
    if (!ctx) return;

    const consts = getSimConstants();
    this.syncSimClock();
    const now = ctx.currentTime;
    const weapon = getWeaponById(this.state.weaponId);

    if (this.state.nextShotTime < now - 0.1) {
      this.state.nextShotTime = computeCycleReadiness(
        this.state.simClockSec,
        this.state.nextReadySimSec,
        this.state.timeScale,
        now
      ).nextRealTime;
    }

    while (this.state.nextShotTime < now + consts.lookaheadSec) {
      const isContinuous =
        this.state.isHoldFiring || this.state.isAuto || this.state.isKeyFiring;
      const isBurstShot = !isContinuous && this.state.isBurstMode;
      if (!isContinuous) {
        if (this.state.burstRemaining <= 0) break;
        this.state.burstRemaining--;
      }

      const stepNum = isBurstShot ? ++this.state.burstIndex : 0;
      const burstTotal = isBurstShot ? this.state.burstTotal : 0;
      const hasHyperburst =
        isBurstShot && typeof weapon.burstRpm === 'number' && Number.isFinite(weapon.burstRpm) && weapon.burstRpm > 0;
      const burstRpm = hasHyperburst
        ? computeBurstStepRpm(weapon.id, this.state.rpm)
        : this.state.rpm;
      const isInterBurstGap = hasHyperburst && this.state.burstRemaining > 0;
      const intervalRpm = isInterBurstGap ? burstRpm : this.state.rpm;
      const shotCycleDurSim = 60 / Math.max(0.1, intervalRpm);
      const shotDt = shotCycleDurSim / this.state.timeScale;
      const shotAudioRpm = hasHyperburst ? burstRpm : this.state.rpm;
      const shotEffRpm = Math.max(0.1, shotAudioRpm * this.state.timeScale);

      const shotTime = this.state.nextShotTime;
      const gapReal = Number.isFinite(this.state.lastShotTime)
        ? shotTime - this.state.lastShotTime
        : Infinity;
      if (!Number.isFinite(gapReal) || gapReal >= 0.45) {
        this.state.shotStreak = 1;
      } else {
        this.state.shotStreak = (this.state.shotStreak || 0) + 1;
      }
      const shotAcousticRpm = computeAcousticRpm(
        gapReal,
        shotEffRpm,
        this.state.shotStreak,
        !isContinuous && !isBurstShot
      );
      const leadReal = Math.max(0, shotTime - now);
      const shotSimSec = this.state.simClockSec + leadReal * this.state.timeScale;
      const shotAmmoObj = resolveAmmoTypeObj(weapon, this.state.ammoTypeId);
      const shotAmmoTypeId = shotAmmoObj ? shotAmmoObj.id : this.state.shotgunPayload;
      const suppMode = resolveSuppressorMode(weapon.id, this.state.suppressorMode, shotAmmoObj?.id ?? null);
      const shotAmmoMode = resolveAmmoMode(weapon.id, this.state.ammoMode, shotAmmoObj?.id ?? null);
      const ball = computeBallistics(weapon.id, shotAmmoMode, shotAmmoTypeId, this.state.rangeMeters);
      const shotIntegrity = this.state.wipeIntegrity;
      const shotWetMode = this.state.wipeWetMode;
      const shotWetFluid = this.state.wetFluid;
      const shotOxygen = this.state.canOxygen;

      this.audio.updateRateFilter(shotAcousticRpm, shotTime);
      this.audio.triggerShot(shotTime, {
        weapon,
        suppressorMode: suppMode,
        wipeIntegrity: shotIntegrity,
        wipeWetMode: shotWetMode,
        wetFluid: shotWetFluid,
        canOxygen: shotOxygen,
        ammoMode: shotAmmoMode,
        ammoTypeId: shotAmmoTypeId,
        effectiveRpm: shotEffRpm,
        acousticRpm: shotAcousticRpm,
        timeScale: this.state.timeScale,
        isHyperburst: hasHyperburst,
        burstStep: stepNum,
        burstTotal,
        cycleDurReal: shotDt
      });

      this.visualizer?.enqueueShot({
        time: shotTime,
        weaponId: weapon.id,
        suppressorMode: suppMode,
        wipeIntegrity: shotIntegrity,
        wipeWetMode: shotWetMode,
        wetFluid: shotWetFluid,
        canOxygen: shotOxygen,
        ammoMode: shotAmmoMode,
        ammoTypeId: shotAmmoObj ? shotAmmoObj.id : null,
        shotgunPayload: shotAmmoTypeId,
        rangeMeters: this.state.rangeMeters,
        rpm: shotAudioRpm,
        effectiveRpm: shotEffRpm,
        timeScale: this.state.timeScale,
        burstStep: stepNum,
        burstTotal,
        isHyperburst: hasHyperburst
      });

      if (suppMode !== 'none') {
        this.state.canOxygen = Math.max(0, this.state.canOxygen * 0.28);
        if (suppMode === 'baffles_wipes') {
          this.state.wipeIntegrity = erodeWipeIntegrity(
            this.state.wipeIntegrity,
            weapon.id,
            shotAmmoMode,
            shotAmmoObj ? shotAmmoObj.id : null,
            suppMode,
            shotWetMode,
            shotWetFluid
          );
          if (this.state.wipeWetMode === 'wet') {
            this.state.wetFluid = depleteWetFluid(this.state.wetFluid, ball.isSupersonic);
          }
        }
        this.emit();
      }

      this.state.cycleEvents.push({
        startSimSec: shotSimSec,
        durSim: shotCycleDurSim,
        endSimSec: shotSimSec + shotCycleDurSim,
        burstStep: stepNum,
        burstTotal,
        isHyperburst: hasHyperburst,
        isRechamber: false,
        rechamberLabel: '',
        activeRpm: shotAudioRpm
      });
      while (
        this.state.cycleEvents.length > 24 ||
        (this.state.cycleEvents.length > 1 &&
          this.state.cycleEvents[0].endSimSec < this.state.simClockSec - 0.5)
      ) {
        this.state.cycleEvents.shift();
      }

      this.state.lastShotSimSec = shotSimSec;
      this.state.cycleDurSim = shotCycleDurSim;
      this.state.nextReadySimSec = shotSimSec + shotCycleDurSim;
      this.state.lastShotTime = shotTime;
      this.state.nextShotTime = shotTime + shotDt;

      if (isBurstShot && this.state.burstRemaining <= 0) {
        this.state.isBurstMode = false;
      }
    }

    if (!this.isFiringActive()) {
      this.state.isBurstMode = false;
      this.stopScheduler();
    }
  }

  startScheduler(): void {
    const ctx = this.audio.ensureStarted();
    if (!ctx) return;

    this.syncSimClock();
    if (this.state.schedulerTimerId === null) {
      const startLead = this.audio.consumeStartLeadSec();
      const cr = computeCycleReadiness(
        this.state.simClockSec,
        this.state.nextReadySimSec,
        this.state.timeScale,
        ctx.currentTime
      );
      this.state.nextShotTime = Math.max(cr.nextRealTime, ctx.currentTime + startLead);
      this.runScheduler();
      if (this.isFiringActive()) {
        const intervalMs = getSimConstants().schedulerIntervalMs;
        this.state.schedulerTimerId = window.setInterval(() => this.runScheduler(), intervalMs);
      }
    } else {
      this.runScheduler();
    }
    this.emit();
  }

  stopScheduler(): void {
    if (this.state.schedulerTimerId !== null) {
      window.clearInterval(this.state.schedulerTimerId);
      this.state.schedulerTimerId = null;
    }
    this.audio.updateRateFilter(0);
    this.emit();
  }
}
