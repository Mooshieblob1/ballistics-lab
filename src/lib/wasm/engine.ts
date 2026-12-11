import initWasm, {
  FluidSim,
  initSync,
  build_soft_limiter_curve,
  clamp_rpm,
  clamp_volume,
  clamp_wipe_integrity,
  compute_acoustic_rpm,
  compute_ballistics,
  compute_burst_step_rpm,
  compute_cycle_readiness,
  compute_floating_carriage_frac,
  compute_next_ready_time,
  compute_rate_scaling,
  compute_shot_audio_params,
  compute_suppression_metrics,
  compute_wipe_wear_per_shot,
  deplete_wet_fluid,
  erode_wipe_integrity,
  get_gun_scale_for_range,
  get_sim_constants,
  get_weapon_catalog,
  is_inherently_subsonic,
  is_wipe_incompatible_ammo,
  resolve_active_cycle,
  resolve_ammo_mode,
  resolve_suppressor_mode,
  rpm_to_slider,
  slider_to_rpm,
  transform_muzzle_point,
  type InitInput,
  type SyncInitInput
} from './pkg/ballistics_core.js';
import type {
  ActiveCycleKinematics,
  AmmoMode,
  BallisticsSolution,
  BurstOptions,
  CycleEvent,
  CycleReadiness,
  Point2D,
  RateScaling,
  ShotAudioParams,
  SimConstants,
  SuppressionMetrics,
  SuppressorMode,
  WeaponCatalog,
  WeaponId,
  WeaponSpec,
  WipeWetMode
} from '../generated/index.js';

let initialized = false;
let initPromise: Promise<void> | null = null;
let wasmMemory: WebAssembly.Memory | null = null;
let cachedCatalog: WeaponCatalog | null = null;
let cachedConstants: SimConstants | null = null;
let cachedLimiterCurve: Float32Array<ArrayBuffer> | null = null;

function hydrateStaticCaches(memory: WebAssembly.Memory): void {
  wasmMemory = memory;
  cachedCatalog = get_weapon_catalog() as WeaponCatalog;
  cachedConstants = get_sim_constants() as SimConstants;
  cachedLimiterCurve = new Float32Array(build_soft_limiter_curve());
  initialized = true;
}

export function isCoreReady(): boolean {
  return initialized;
}

export function getWasmMemory(): WebAssembly.Memory {
  if (!wasmMemory) {
    throw new Error('Ballistics WASM core not initialized before getWasmMemory()');
  }
  return wasmMemory;
}

export { FluidSim };

export async function initBallisticsCore(input: InitInput): Promise<void> {
  if (initialized) return;
  if (!initPromise) {
    initPromise = initWasm({ module_or_path: input }).then((out) => {
      hydrateStaticCaches(out.memory);
    });
  }
  await initPromise;
}

export function initBallisticsCoreSync(moduleBytes: SyncInitInput): void {
  if (initialized) return;
  const out = initSync({ module: moduleBytes });
  hydrateStaticCaches(out.memory);
}

export function getWeaponCatalog(): WeaponCatalog {
  if (!cachedCatalog) {
    throw new Error('Ballistics WASM core not initialized before getWeaponCatalog()');
  }
  return cachedCatalog;
}

export function getWeaponById(id: WeaponId): WeaponSpec {
  const w = getWeaponCatalog().weapons[id];
  if (!w) {
    throw new Error(`Unknown weapon id: ${id}`);
  }
  return w;
}

export function getSimConstants(): SimConstants {
  if (!cachedConstants) {
    throw new Error('Ballistics WASM core not initialized before getSimConstants()');
  }
  return cachedConstants;
}

export function buildSoftLimiterCurve(): Float32Array<ArrayBuffer> {
  if (!cachedLimiterCurve) {
    cachedLimiterCurve = new Float32Array(build_soft_limiter_curve());
  }
  return cachedLimiterCurve;
}

export function clampRpm(val: number): number {
  return clamp_rpm(val);
}

export function clampVolume(val: number): number {
  return clamp_volume(val);
}

export function clampWipeIntegrity(val: number): number {
  return clamp_wipe_integrity(val);
}

export function sliderToRpm(sliderVal: number): number {
  return slider_to_rpm(sliderVal);
}

export function rpmToSlider(rpm: number): number {
  return rpm_to_slider(rpm);
}

export function getGunScaleForRange(rangeMeters: number, canvasWidth: number): number {
  return get_gun_scale_for_range(rangeMeters, canvasWidth);
}

export function isWipeIncompatibleAmmo(weaponId: WeaponId, ammoId?: string | null): boolean {
  return is_wipe_incompatible_ammo(weaponId, ammoId ?? null);
}

export function resolveSuppressorMode(
  weaponId: WeaponId,
  requestedMode: SuppressorMode,
  ammoId?: string | null
): SuppressorMode {
  return resolve_suppressor_mode(weaponId, requestedMode, ammoId ?? null) as SuppressorMode;
}

export function isInherentlySubsonic(weaponId: WeaponId, ammoId?: string | null): boolean {
  return is_inherently_subsonic(weaponId, ammoId ?? null);
}

export function resolveAmmoMode(
  weaponId: WeaponId,
  requestedMode: AmmoMode,
  ammoId?: string | null
): AmmoMode {
  return resolve_ammo_mode(weaponId, requestedMode, ammoId ?? null) as AmmoMode;
}

export function computeSuppressionMetrics(
  weaponId: WeaponId,
  requestedMode: SuppressorMode,
  wipeIntegrity: number,
  wipeWetMode: WipeWetMode,
  wetFluid?: number | null,
  ammoId?: string | null
): SuppressionMetrics {
  return compute_suppression_metrics(
    weaponId,
    requestedMode,
    wipeIntegrity,
    wipeWetMode,
    wetFluid ?? null,
    ammoId ?? null
  ) as SuppressionMetrics;
}

export function depleteWetFluid(currentFluid: number, isSupersonic: boolean): number {
  return deplete_wet_fluid(currentFluid, isSupersonic);
}

export function computeWipeWearPerShot(
  weaponId: WeaponId,
  ammoMode: AmmoMode,
  ammoId: string | null | undefined,
  suppressorMode: SuppressorMode,
  wipeIntegrity: number,
  wipeWetMode: WipeWetMode,
  wetFluid?: number | null
): number {
  return compute_wipe_wear_per_shot(
    weaponId,
    ammoMode,
    ammoId ?? null,
    suppressorMode,
    wipeIntegrity,
    wipeWetMode,
    wetFluid ?? null
  );
}

export function erodeWipeIntegrity(
  currentIntegrity: number,
  weaponId: WeaponId,
  ammoMode: AmmoMode,
  ammoId: string | null | undefined,
  suppressorMode: SuppressorMode,
  wipeWetMode: WipeWetMode,
  wetFluid?: number | null
): number {
  return erode_wipe_integrity(
    currentIntegrity,
    weaponId,
    ammoMode,
    ammoId ?? null,
    suppressorMode,
    wipeWetMode,
    wetFluid ?? null
  );
}

export function computeBallistics(
  weaponId: WeaponId,
  ammoMode: AmmoMode,
  ammoTypeOrPayload?: string | null,
  rangeMeters?: number | null
): BallisticsSolution {
  return compute_ballistics(
    weaponId,
    ammoMode,
    ammoTypeOrPayload ?? null,
    rangeMeters ?? null
  ) as BallisticsSolution;
}

export function computeRateScaling(effectiveRpm: number, baseTailDur: number): RateScaling {
  return compute_rate_scaling(effectiveRpm, baseTailDur) as RateScaling;
}

export function computeAcousticRpm(
  gapReal: number,
  nominalEffRpm: number,
  shotStreak: number,
  isSingleClick: boolean
): number {
  return compute_acoustic_rpm(gapReal, nominalEffRpm, shotStreak, isSingleClick);
}

export function computeShotAudioParams(
  weaponId: WeaponId,
  suppressorMode: SuppressorMode,
  wipeIntegrity: number,
  ammoMode: AmmoMode,
  effectiveRpm: number,
  timeScale: number,
  canOxygen: number,
  wipeWetMode: WipeWetMode,
  wetFluid?: number | null,
  burstOpts?: BurstOptions | null
): ShotAudioParams {
  return compute_shot_audio_params(
    weaponId,
    suppressorMode,
    wipeIntegrity,
    ammoMode,
    effectiveRpm,
    timeScale,
    canOxygen,
    wipeWetMode,
    wetFluid ?? null,
    burstOpts ?? null
  ) as ShotAudioParams;
}

export function computeNextReadyTime(now: number, lastShotTime: number, effRpm: number): number {
  return compute_next_ready_time(now, lastShotTime, effRpm);
}

export function computeCycleReadiness(
  simClockSec: number,
  nextReadySimSec: number,
  timeScale: number,
  nowReal: number
): CycleReadiness {
  return compute_cycle_readiness(
    simClockSec,
    nextReadySimSec,
    timeScale,
    nowReal
  ) as CycleReadiness;
}

export function computeBurstStepRpm(weaponId: WeaponId, baseRpm: number): number {
  return compute_burst_step_rpm(weaponId, baseRpm);
}

export function resolveActiveCycle(
  simClockSec: number,
  cycleEvents: readonly CycleEvent[],
  fallbackLastSim: number,
  fallbackDurSim: number,
  fallbackNextReadySim: number
): ActiveCycleKinematics {
  return resolve_active_cycle(
    simClockSec,
    cycleEvents,
    fallbackLastSim,
    fallbackDurSim,
    fallbackNextReadySim
  ) as ActiveCycleKinematics;
}

export function computeFloatingCarriageFrac(kinematics: ActiveCycleKinematics | null): number {
  if (!kinematics || !kinematics.active) return 0;
  return compute_floating_carriage_frac(kinematics);
}

export function transformMuzzlePoint(
  x: number,
  y: number,
  pivotX: number,
  pivotY: number,
  recoilX: number,
  climbAngle: number
): Point2D {
  return transform_muzzle_point(x, y, pivotX, pivotY, recoilX, climbAngle) as Point2D;
}
