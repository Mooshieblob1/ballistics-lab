/* tslint:disable */
/* eslint-disable */

export class FluidSim {
    free(): void;
    [Symbol.dispose](): void;
    active_energy(): number;
    blast_wave_stride(): number;
    blast_waves_len(): number;
    blast_waves_ptr(): number;
    emit_muzzle_exit(exit_x: number, exit_y: number, bore_angle: number, gun_scale: number, jet_strength: number, gas_escape: number, wet_frac: number, is_black_powder: boolean, has_brake: boolean, is_suppressed: boolean, c_visual: number, sim_age: number, time_scale: number): void;
    emit_port_puff(x: number, y: number, vx: number, vy: number, radius: number, grow: number, heat: number, alpha: number, max_life: number, drag_rate: number, kind: number, fluid_vel_scale: number, fluid_pressure: number): void;
    gas_particle_stride(): number;
    gas_particles_len(): number;
    gas_particles_ptr(): number;
    grid_height(): number;
    grid_width(): number;
    inject_bullet_wake(x: number, y: number, vx_px: number, vy_px: number, mach: number, caliber_mm: number, is_supersonic: boolean, sim_dt: number): void;
    inject_thermal_shimmer(x0: number, y0: number, x1: number, y1: number, heat: number, dt: number): void;
    is_active(): boolean;
    is_enclosed_box(): boolean;
    muzzle_jet_stride(): number;
    muzzle_jets_len(): number;
    muzzle_jets_ptr(): number;
    constructor(grid_w: number, grid_h: number);
    render_field(schlieren: boolean, is_light_theme: boolean): void;
    reset(): void;
    rgba_len(): number;
    rgba_ptr(): number;
    set_domain(canvas_w: number, canvas_h: number): void;
    set_enclosed_box(enclosed: boolean): void;
    step(sim_dt: number, real_dt: number, time_scale: number, c_visual: number): void;
}

export function build_soft_limiter_curve(): Float32Array;

export function clamp_rpm(val: number): number;

export function clamp_volume(val: number): number;

export function clamp_wipe_integrity(val: number): number;

export function compute_acoustic_rpm(gap_real: number, nominal_eff_rpm: number, shot_streak: number, is_single_click: boolean): number;

export function compute_ballistics(weapon_id: string, ammo_mode: string, ammo_type_or_payload?: string | null, range_meters?: number | null): any;

export function compute_burst_step_rpm(weapon_id: string, base_rpm: number): number;

export function compute_cycle_readiness(sim_clock_sec: number, next_ready_sim_sec: number, time_scale: number, now_real: number): any;

export function compute_floating_carriage_frac(kinematics: any): number;

export function compute_next_ready_time(now: number, last_shot_time: number, eff_rpm: number): number;

export function compute_rate_scaling(effective_rpm: number, base_tail_dur: number): any;

export function compute_shot_audio_params(weapon_id: string, suppressor_mode: string, wipe_integrity: number, ammo_mode: string, effective_rpm: number, time_scale: number, can_oxygen: number, wipe_wet_mode: string, wet_fluid: number | null | undefined, burst_opts: any): any;

export function compute_suppression_metrics(weapon_id: string, requested_mode: string, wipe_integrity: number, wipe_wet_mode: string, wet_fluid?: number | null, ammo_id?: string | null): any;

export function compute_wipe_wear_per_shot(weapon_id: string, ammo_mode: string, ammo_id: string | null | undefined, suppressor_mode: string, wipe_integrity: number, wipe_wet_mode: string, wet_fluid?: number | null): number;

export function deplete_wet_fluid(current_fluid: number, is_supersonic: boolean): number;

export function erode_wipe_integrity(current_integrity: number, weapon_id: string, ammo_mode: string, ammo_id: string | null | undefined, suppressor_mode: string, wipe_wet_mode: string, wet_fluid?: number | null): number;

export function get_gun_scale_for_range(range_meters: number, canvas_width: number): number;

export function get_sim_constants(): any;

export function get_weapon_catalog(): any;

export function is_inherently_subsonic(weapon_id: string, ammo_id?: string | null): boolean;

export function is_wipe_incompatible_ammo(weapon_id: string, ammo_id?: string | null): boolean;

export function resolve_active_cycle(sim_clock_sec: number, cycle_events: any, fallback_last_sim: number, fallback_dur_sim: number, fallback_next_ready_sim: number): any;

export function resolve_ammo_mode(weapon_id: string, requested_mode: string, ammo_id?: string | null): string;

export function resolve_suppressor_mode(weapon_id: string, requested_mode: string, ammo_id?: string | null): string;

export function rpm_to_slider(rpm: number): number;

export function slider_to_rpm(slider_val: number): number;

export function transform_muzzle_point(x: number, y: number, pivot_x: number, pivot_y: number, recoil_x: number, climb_angle: number): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_fluidsim_free: (a: number, b: number) => void;
    readonly build_soft_limiter_curve: () => [number, number];
    readonly clamp_rpm: (a: number) => number;
    readonly clamp_volume: (a: number) => number;
    readonly clamp_wipe_integrity: (a: number) => number;
    readonly compute_acoustic_rpm: (a: number, b: number, c: number, d: number) => number;
    readonly compute_ballistics: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
    readonly compute_burst_step_rpm: (a: number, b: number, c: number) => [number, number, number];
    readonly compute_cycle_readiness: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly compute_floating_carriage_frac: (a: any) => [number, number, number];
    readonly compute_next_ready_time: (a: number, b: number, c: number) => number;
    readonly compute_rate_scaling: (a: number, b: number) => [number, number, number];
    readonly compute_shot_audio_params: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: any) => [number, number, number];
    readonly compute_suppression_metrics: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => [number, number, number];
    readonly compute_wipe_wear_per_shot: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => [number, number, number];
    readonly deplete_wet_fluid: (a: number, b: number) => number;
    readonly erode_wipe_integrity: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => [number, number, number];
    readonly fluidsim_active_energy: (a: number) => number;
    readonly fluidsim_blast_wave_stride: (a: number) => number;
    readonly fluidsim_blast_waves_len: (a: number) => number;
    readonly fluidsim_blast_waves_ptr: (a: number) => number;
    readonly fluidsim_emit_muzzle_exit: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => void;
    readonly fluidsim_emit_port_puff: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => void;
    readonly fluidsim_gas_particle_stride: (a: number) => number;
    readonly fluidsim_gas_particles_len: (a: number) => number;
    readonly fluidsim_gas_particles_ptr: (a: number) => number;
    readonly fluidsim_grid_height: (a: number) => number;
    readonly fluidsim_grid_width: (a: number) => number;
    readonly fluidsim_inject_bullet_wake: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly fluidsim_inject_thermal_shimmer: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly fluidsim_is_active: (a: number) => number;
    readonly fluidsim_is_enclosed_box: (a: number) => number;
    readonly fluidsim_muzzle_jet_stride: (a: number) => number;
    readonly fluidsim_muzzle_jets_len: (a: number) => number;
    readonly fluidsim_muzzle_jets_ptr: (a: number) => number;
    readonly fluidsim_new: (a: number, b: number) => number;
    readonly fluidsim_render_field: (a: number, b: number, c: number) => void;
    readonly fluidsim_reset: (a: number) => void;
    readonly fluidsim_rgba_len: (a: number) => number;
    readonly fluidsim_rgba_ptr: (a: number) => number;
    readonly fluidsim_set_domain: (a: number, b: number, c: number) => void;
    readonly fluidsim_set_enclosed_box: (a: number, b: number) => void;
    readonly fluidsim_step: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly get_gun_scale_for_range: (a: number, b: number) => number;
    readonly get_sim_constants: () => [number, number, number];
    readonly get_weapon_catalog: () => [number, number, number];
    readonly is_inherently_subsonic: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly is_wipe_incompatible_ammo: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly resolve_active_cycle: (a: number, b: any, c: number, d: number, e: number) => [number, number, number];
    readonly resolve_ammo_mode: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly resolve_suppressor_mode: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly rpm_to_slider: (a: number) => number;
    readonly slider_to_rpm: (a: number) => number;
    readonly transform_muzzle_point: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
