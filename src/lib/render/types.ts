import type {
  ActiveCycleKinematics,
  AmmoMode,
  AmmoVisualSpec,
  BallisticsSolution,
  CycleEvent,
  EjectStyle,
  SuppressionMetrics,
  SuppressorMode,
  WeaponId,
  WeaponSpec,
  WipeWetMode
} from '../generated/index.js';

export interface SimStateSnapshot {
  weapon: WeaponSpec;
  rpm: number;
  timeScale: number;
  suppressorMode: SuppressorMode;
  cutawayEnabled: boolean;
  schlierenEnabled: boolean;
  wipeIntegrity: number;
  wipeWetMode: WipeWetMode;
  wetFluid: number;
  ammoMode: AmmoMode;
  ammoTypeId: string | null;
  shotgunPayload: string;
  rangeMeters: number;
  simClockSec: number;
  lastShotSimSec: number;
  nextReadySimSec: number;
  cycleDurSim: number;
  cycleEvents: CycleEvent[];
  isBurstMode: boolean;
  isFiring: boolean;
}

export interface QueuedShotEvent {
  time: number;
  weaponId: WeaponId;
  suppressorMode: SuppressorMode;
  wipeIntegrity: number;
  wipeWetMode: WipeWetMode;
  wetFluid: number;
  canOxygen: number;
  ammoMode: AmmoMode;
  ammoTypeId: string | null;
  shotgunPayload: string;
  rangeMeters: number;
  rpm: number;
  effectiveRpm: number;
  timeScale: number;
  isHyperburst: boolean;
  burstStep: number;
  burstTotal: number;
}

export interface AudioTriggerParams {
  weapon: WeaponSpec;
  suppressorMode: SuppressorMode;
  wipeIntegrity: number;
  wipeWetMode: WipeWetMode;
  wetFluid: number;
  canOxygen: number;
  ammoMode: AmmoMode;
  ammoTypeId: string | null;
  effectiveRpm: number;
  acousticRpm: number;
  timeScale: number;
  isHyperburst: boolean;
  burstStep: number;
  burstTotal: number;
  cycleDurReal: number;
}

export interface OutputMonitorSample {
  waveform: Float32Array | null;
  peakLinear: number;
  peakDb: number;
  clipped: boolean;
}

export interface VisualizerGeometry {
  s: number;
  barrelTipX: number;
  canLen: number;
  canRad: number;
  canExitX: number;
  centerY: number;
  boreY: number;
  chamberWidth: number;
  chamberXs: number[];
  rangeMeters: number;
  pxPerMeter: number;
  vertPxPerMeter: number;
  canPxPerMeter: number;
}

export interface BarrelPose {
  shiftX: number;
  tiltRad: number;
  pivotX: number;
  pivotY: number;
  hasNielsen: boolean;
}

export interface GasParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  grow: number;
  heat: number;
  alpha: number;
  isSmoke?: boolean;
  isSteam?: boolean;
  life: number;
  maxLife: number;
  dragRate: number;
  precursor: boolean;
}

export interface BlastWave {
  x: number;
  y: number;
  r: number;
  speed: number;
  maxRadius: number;
  intensity: number;
  life: number;
}

export interface MuzzleJet {
  x: number;
  y: number;
  strength: number;
  hasBrake: boolean;
  rot: number;
  life: number;
  maxLife: number;
}

export interface BulletVisual {
  x: number;
  y: number;
  canOriginX: number;
  canOriginY: number;
  canDistPx: number;
  canLenPx: number;
  launchX: number;
  launchY: number;
  boreAngle: number;
  velMs: number;
  vyMs: number;
  vx: number;
  vy: number;
  distM: number;
  dropM: number;
  kDrag: number;
  mach: number;
  isSupersonic: boolean;
  machAngleRad: number | null;
  yaw: number;
  yawVel: number;
  spinPhase: number;
  isPellet: boolean;
  isBirdshot?: boolean;
  isFlechette?: boolean;
  isSlug: boolean;
  isBall?: boolean;
  isTracer?: boolean;
  heavy: boolean;
  len: number;
  frameTrailPx: number;
  nextChamberIdx: number;
  passedWipes: boolean;
  exitedCan: boolean;
  weapon: WeaponSpec;
  supp: SuppressionMetrics;
  ball: BallisticsSolution;
  canOxygen: number;
  timeScale: number;
}

export interface WadVisual {
  x: number;
  y: number;
  canOriginX: number;
  canOriginY: number;
  canDistPx: number;
  canLenPx: number;
  launchX: number;
  launchY: number;
  boreAngle: number;
  velMs: number;
  vyMs: number;
  distM: number;
  dropM: number;
  kDrag: number;
  openFrac: number;
  angle: number;
  spin: number;
  life: number;
  maxLife: number;
}

export interface CasingVisual {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  style: EjectStyle;
  ammoVis: AmmoVisualSpec | null;
  isLiveEject: boolean;
  life: number;
  maxLife: number;
}

export interface SuppressorChamberState {
  pressure: number;
  temp: number;
  swirl: number;
}

export interface XrayCycleKinematics {
  active: boolean;
  prog: number;
  stroke: number;
  slide: number;
  bolt: number;
  carrier: number;
  unlock: number;
  eject: number;
  feed: number;
  cham: number;
  hammer: number;
  burn: number;
  longBbl: number;
  longBolt: number;
  rechamber: boolean;
  rechamberLabel: string;
  isRechamber: boolean;
  prevAmmo: AmmoVisualSpec | null;
  nextAmmo: AmmoVisualSpec | null;
  isHyperburst: boolean;
  burstStep: number;
  burstTotal: number;
  activeRpm: number;
  carriage: number;
  cylRot: number;
  cylFwd: number;
  baseKin: ActiveCycleKinematics;
}
