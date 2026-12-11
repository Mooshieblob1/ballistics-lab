import { FluidSim, getWasmMemory } from '$lib/wasm/engine.js';

export const FLUID_GRID_W = 192;
export const FLUID_GRID_H = 88;

export const GAS_KIND_PROPELLANT = 0;
export const GAS_KIND_PRECURSOR = 1;
export const GAS_KIND_BLACK_POWDER = 2;
export const GAS_KIND_STEAM = 3;

export interface FlatBufferSlice {
  data: Float32Array;
  count: number;
  stride: number;
}

export class WasmFluidField {
  readonly gridWidth: number;
  readonly gridHeight: number;
  private sim: FluidSim | null;

  private cachedBuffer: ArrayBufferLike | null = null;
  private rgbaPtr = -1;
  private rgbaLen = -1;
  private rgbaView: Uint8ClampedArray | null = null;

  private gasPtr = -1;
  private gasCapFloats = 0;
  private readonly gasStride: number;
  private gasRawView: Float32Array | null = null;
  private readonly gasSlice: FlatBufferSlice;

  private blastPtr = -1;
  private blastCapFloats = 0;
  private readonly blastStride: number;
  private blastRawView: Float32Array | null = null;
  private readonly blastSlice: FlatBufferSlice;

  private jetPtr = -1;
  private jetCapFloats = 0;
  private readonly jetStride: number;
  private jetRawView: Float32Array | null = null;
  private readonly jetSlice: FlatBufferSlice;

  private offCanvas: HTMLCanvasElement | null = null;
  private offCtx: CanvasRenderingContext2D | null = null;
  private offImageData: ImageData | null = null;

  constructor(gridW = FLUID_GRID_W, gridH = FLUID_GRID_H) {
    const sim = new FluidSim(gridW, gridH);
    this.sim = sim;
    this.gridWidth = sim.grid_width();
    this.gridHeight = sim.grid_height();
    this.gasStride = sim.gas_particle_stride();
    this.blastStride = sim.blast_wave_stride();
    this.jetStride = sim.muzzle_jet_stride();

    this.gasSlice = { data: new Float32Array(0), count: 0, stride: this.gasStride };
    this.blastSlice = { data: new Float32Array(0), count: 0, stride: this.blastStride };
    this.jetSlice = { data: new Float32Array(0), count: 0, stride: this.jetStride };
  }

  private ensureMemoryViews(): void {
    const sim = this.sim;
    if (!sim) return;
    const mem = getWasmMemory();
    const buf = mem.buffer;
    const bufChanged = buf !== this.cachedBuffer;
    if (bufChanged) {
      this.cachedBuffer = buf;
      this.rgbaView = null;
      this.gasRawView = null;
      this.blastRawView = null;
      this.jetRawView = null;
    }

    const rPtr = sim.rgba_ptr();
    const rLen = sim.rgba_len();
    if (!this.rgbaView || this.rgbaPtr !== rPtr || this.rgbaLen !== rLen) {
      this.rgbaPtr = rPtr;
      this.rgbaLen = rLen;
      this.rgbaView = new Uint8ClampedArray(buf, rPtr, rLen);
    }

    const gPtr = sim.gas_particles_ptr();
    const gLen = sim.gas_particles_len();
    const gFloatsNeeded = Math.max(256, gLen) * this.gasStride;
    if (!this.gasRawView || this.gasPtr !== gPtr || this.gasCapFloats < gFloatsNeeded) {
      this.gasPtr = gPtr;
      this.gasCapFloats = gFloatsNeeded;
      this.gasRawView = new Float32Array(buf, gPtr, gFloatsNeeded);
    }
    this.gasSlice.data = this.gasRawView;
    this.gasSlice.count = gLen;

    const bPtr = sim.blast_waves_ptr();
    const bLen = sim.blast_waves_len();
    const bFloatsNeeded = Math.max(32, bLen) * this.blastStride;
    if (!this.blastRawView || this.blastPtr !== bPtr || this.blastCapFloats < bFloatsNeeded) {
      this.blastPtr = bPtr;
      this.blastCapFloats = bFloatsNeeded;
      this.blastRawView = new Float32Array(buf, bPtr, bFloatsNeeded);
    }
    this.blastSlice.data = this.blastRawView;
    this.blastSlice.count = bLen;

    const jPtr = sim.muzzle_jets_ptr();
    const jLen = sim.muzzle_jets_len();
    const jFloatsNeeded = Math.max(16, jLen) * this.jetStride;
    if (!this.jetRawView || this.jetPtr !== jPtr || this.jetCapFloats < jFloatsNeeded) {
      this.jetPtr = jPtr;
      this.jetCapFloats = jFloatsNeeded;
      this.jetRawView = new Float32Array(buf, jPtr, jFloatsNeeded);
    }
    this.jetSlice.data = this.jetRawView;
    this.jetSlice.count = jLen;
  }

  setDomain(canvasW: number, canvasH: number): void {
    this.sim?.set_domain(canvasW, canvasH);
  }

  setEnclosedBox(enclosed: boolean): void {
    this.sim?.set_enclosed_box(enclosed);
  }

  isEnclosedBox(): boolean {
    return this.sim ? this.sim.is_enclosed_box() : false;
  }

  reset(): void {
    this.sim?.reset();
  }

  dispose(): void {
    if (this.sim) {
      this.sim.free();
      this.sim = null;
    }
    this.rgbaView = null;
    this.gasRawView = null;
    this.blastRawView = null;
    this.jetRawView = null;
    this.cachedBuffer = null;
    this.offCanvas = null;
    this.offCtx = null;
    this.offImageData = null;
  }

  isActive(): boolean {
    return this.sim ? this.sim.is_active() : false;
  }

  activeEnergy(): number {
    return this.sim ? this.sim.active_energy() : 0;
  }

  emitMuzzleExit(
    exitX: number,
    exitY: number,
    boreAngle: number,
    gunScale: number,
    jetStrength: number,
    gasEscape: number,
    wetFrac: number,
    isBlackPowder: boolean,
    hasBrake: boolean,
    isSuppressed: boolean,
    cVisual: number,
    simAge: number,
    timeScale: number
  ): void {
    this.sim?.emit_muzzle_exit(
      exitX,
      exitY,
      boreAngle,
      gunScale,
      jetStrength,
      gasEscape,
      wetFrac,
      isBlackPowder,
      hasBrake,
      isSuppressed,
      cVisual,
      simAge,
      timeScale
    );
  }

  emitPortPuff(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    grow: number,
    heat: number,
    alpha: number,
    maxLife: number,
    dragRate: number,
    kind: number,
    fluidVelScale: number,
    fluidPressure: number
  ): void {
    this.sim?.emit_port_puff(
      x,
      y,
      vx,
      vy,
      radius,
      grow,
      heat,
      alpha,
      maxLife,
      dragRate,
      kind,
      fluidVelScale,
      fluidPressure
    );
  }

  injectBulletWake(
    x: number,
    y: number,
    vxPx: number,
    vyPx: number,
    mach: number,
    caliberMm: number,
    isSupersonic: boolean,
    simDt: number
  ): void {
    this.sim?.inject_bullet_wake(x, y, vxPx, vyPx, mach, caliberMm, isSupersonic, simDt);
  }

  injectThermalShimmer(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    heat: number,
    dt: number
  ): void {
    this.sim?.inject_thermal_shimmer(x0, y0, x1, y1, heat, dt);
  }

  step(simDt: number, realDt: number, timeScale: number, cVisual: number): void {
    this.sim?.step(simDt, realDt, timeScale, cVisual);
  }

  renderField(schlieren: boolean, isLightTheme: boolean): Uint8ClampedArray | null {
    if (!this.sim) return null;
    this.sim.render_field(schlieren, isLightTheme);
    this.ensureMemoryViews();
    return this.rgbaView;
  }

  getRgbaView(): Uint8ClampedArray | null {
    if (!this.sim) return null;
    this.ensureMemoryViews();
    return this.rgbaView;
  }

  getGasParticlesView(): FlatBufferSlice {
    if (this.sim) this.ensureMemoryViews();
    else this.gasSlice.count = 0;
    return this.gasSlice;
  }

  getBlastWavesView(): FlatBufferSlice {
    if (this.sim) this.ensureMemoryViews();
    else this.blastSlice.count = 0;
    return this.blastSlice;
  }

  getMuzzleJetsView(): FlatBufferSlice {
    if (this.sim) this.ensureMemoryViews();
    else this.jetSlice.count = 0;
    return this.jetSlice;
  }

  blitToCanvas(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    schlieren: boolean,
    isLightTheme: boolean
  ): void {
    if (!this.sim || !this.sim.is_active()) return;
    const rgba = this.renderField(schlieren, isLightTheme);
    if (!rgba) return;

    if (typeof document === 'undefined' || typeof ImageData === 'undefined') return;
    if (!this.offCanvas) {
      const c = document.createElement('canvas');
      if (typeof c.getContext !== 'function') return;
      c.width = this.gridWidth;
      c.height = this.gridHeight;
      const octx = c.getContext('2d');
      if (!octx || typeof octx.createImageData !== 'function') return;
      this.offCanvas = c;
      this.offCtx = octx;
      this.offImageData = octx.createImageData(this.gridWidth, this.gridHeight);
    }

    if (!this.offCtx || !this.offImageData || !this.offCanvas) return;
    this.offImageData.data.set(rgba);
    this.offCtx.putImageData(this.offImageData, 0, 0);

    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.offCanvas, 0, 0, w, h);
    ctx.imageSmoothingEnabled = prevSmooth;
  }
}
