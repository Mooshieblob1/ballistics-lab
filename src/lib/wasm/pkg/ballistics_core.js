/* @ts-self-types="./ballistics_core.d.ts" */

export class FluidSim {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        FluidSimFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_fluidsim_free(ptr, 0);
    }
    /**
     * @returns {number}
     */
    active_energy() {
        const ret = wasm.fluidsim_active_energy(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    blast_wave_stride() {
        const ret = wasm.fluidsim_blast_wave_stride(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    blast_waves_len() {
        const ret = wasm.fluidsim_blast_waves_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    blast_waves_ptr() {
        const ret = wasm.fluidsim_blast_waves_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} exit_x
     * @param {number} exit_y
     * @param {number} bore_angle
     * @param {number} gun_scale
     * @param {number} jet_strength
     * @param {number} gas_escape
     * @param {number} wet_frac
     * @param {boolean} is_black_powder
     * @param {boolean} has_brake
     * @param {boolean} is_suppressed
     * @param {number} c_visual
     * @param {number} sim_age
     * @param {number} time_scale
     */
    emit_muzzle_exit(exit_x, exit_y, bore_angle, gun_scale, jet_strength, gas_escape, wet_frac, is_black_powder, has_brake, is_suppressed, c_visual, sim_age, time_scale) {
        wasm.fluidsim_emit_muzzle_exit(this.__wbg_ptr, exit_x, exit_y, bore_angle, gun_scale, jet_strength, gas_escape, wet_frac, is_black_powder, has_brake, is_suppressed, c_visual, sim_age, time_scale);
    }
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} vx
     * @param {number} vy
     * @param {number} radius
     * @param {number} grow
     * @param {number} heat
     * @param {number} alpha
     * @param {number} max_life
     * @param {number} drag_rate
     * @param {number} kind
     * @param {number} fluid_vel_scale
     * @param {number} fluid_pressure
     */
    emit_port_puff(x, y, vx, vy, radius, grow, heat, alpha, max_life, drag_rate, kind, fluid_vel_scale, fluid_pressure) {
        wasm.fluidsim_emit_port_puff(this.__wbg_ptr, x, y, vx, vy, radius, grow, heat, alpha, max_life, drag_rate, kind, fluid_vel_scale, fluid_pressure);
    }
    /**
     * @returns {number}
     */
    gas_particle_stride() {
        const ret = wasm.fluidsim_gas_particle_stride(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    gas_particles_len() {
        const ret = wasm.fluidsim_gas_particles_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    gas_particles_ptr() {
        const ret = wasm.fluidsim_gas_particles_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    grid_height() {
        const ret = wasm.fluidsim_grid_height(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    grid_width() {
        const ret = wasm.fluidsim_grid_width(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} vx_px
     * @param {number} vy_px
     * @param {number} mach
     * @param {number} caliber_mm
     * @param {boolean} is_supersonic
     * @param {number} sim_dt
     */
    inject_bullet_wake(x, y, vx_px, vy_px, mach, caliber_mm, is_supersonic, sim_dt) {
        wasm.fluidsim_inject_bullet_wake(this.__wbg_ptr, x, y, vx_px, vy_px, mach, caliber_mm, is_supersonic, sim_dt);
    }
    /**
     * @param {number} x0
     * @param {number} y0
     * @param {number} x1
     * @param {number} y1
     * @param {number} heat
     * @param {number} dt
     */
    inject_thermal_shimmer(x0, y0, x1, y1, heat, dt) {
        wasm.fluidsim_inject_thermal_shimmer(this.__wbg_ptr, x0, y0, x1, y1, heat, dt);
    }
    /**
     * @returns {boolean}
     */
    is_active() {
        const ret = wasm.fluidsim_is_active(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {boolean}
     */
    is_enclosed_box() {
        const ret = wasm.fluidsim_is_enclosed_box(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {number}
     */
    muzzle_jet_stride() {
        const ret = wasm.fluidsim_muzzle_jet_stride(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    muzzle_jets_len() {
        const ret = wasm.fluidsim_muzzle_jets_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    muzzle_jets_ptr() {
        const ret = wasm.fluidsim_muzzle_jets_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} grid_w
     * @param {number} grid_h
     */
    constructor(grid_w, grid_h) {
        const ret = wasm.fluidsim_new(grid_w, grid_h);
        this.__wbg_ptr = ret;
        FluidSimFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {boolean} schlieren
     * @param {boolean} is_light_theme
     */
    render_field(schlieren, is_light_theme) {
        wasm.fluidsim_render_field(this.__wbg_ptr, schlieren, is_light_theme);
    }
    reset() {
        wasm.fluidsim_reset(this.__wbg_ptr);
    }
    /**
     * @returns {number}
     */
    rgba_len() {
        const ret = wasm.fluidsim_rgba_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    rgba_ptr() {
        const ret = wasm.fluidsim_rgba_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} canvas_w
     * @param {number} canvas_h
     */
    set_domain(canvas_w, canvas_h) {
        wasm.fluidsim_set_domain(this.__wbg_ptr, canvas_w, canvas_h);
    }
    /**
     * @param {boolean} enclosed
     */
    set_enclosed_box(enclosed) {
        wasm.fluidsim_set_enclosed_box(this.__wbg_ptr, enclosed);
    }
    /**
     * @param {number} sim_dt
     * @param {number} real_dt
     * @param {number} time_scale
     * @param {number} c_visual
     */
    step(sim_dt, real_dt, time_scale, c_visual) {
        wasm.fluidsim_step(this.__wbg_ptr, sim_dt, real_dt, time_scale, c_visual);
    }
}
if (Symbol.dispose) FluidSim.prototype[Symbol.dispose] = FluidSim.prototype.free;

/**
 * @returns {Float32Array}
 */
export function build_soft_limiter_curve() {
    const ret = wasm.build_soft_limiter_curve();
    var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v1;
}

/**
 * @param {number} val
 * @returns {number}
 */
export function clamp_rpm(val) {
    const ret = wasm.clamp_rpm(val);
    return ret;
}

/**
 * @param {number} val
 * @returns {number}
 */
export function clamp_volume(val) {
    const ret = wasm.clamp_volume(val);
    return ret;
}

/**
 * @param {number} val
 * @returns {number}
 */
export function clamp_wipe_integrity(val) {
    const ret = wasm.clamp_wipe_integrity(val);
    return ret;
}

/**
 * @param {number} gap_real
 * @param {number} nominal_eff_rpm
 * @param {number} shot_streak
 * @param {boolean} is_single_click
 * @returns {number}
 */
export function compute_acoustic_rpm(gap_real, nominal_eff_rpm, shot_streak, is_single_click) {
    const ret = wasm.compute_acoustic_rpm(gap_real, nominal_eff_rpm, shot_streak, is_single_click);
    return ret;
}

/**
 * @param {string} weapon_id
 * @param {string} ammo_mode
 * @param {string | null} [ammo_type_or_payload]
 * @param {number | null} [range_meters]
 * @returns {any}
 */
export function compute_ballistics(weapon_id, ammo_mode, ammo_type_or_payload, range_meters) {
    const val4 = +(isLikeNone(range_meters) ? Number.MAX_SAFE_INTEGER : (range_meters) >>> 0);
    let ptr0, len0, ptr1, len1, ptr2, len2;
    try {
        ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passStringToWasm0(ammo_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len1 = WASM_VECTOR_LEN;
        ptr2 = isLikeNone(ammo_type_or_payload) ? 0 : passStringToWasm0(ammo_type_or_payload, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len2 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
        throw e;
    }
    const ret = wasm.compute_ballistics(ptr0, len0, ptr1, len1, ptr2, len2, val4);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {string} weapon_id
 * @param {number} base_rpm
 * @returns {number}
 */
export function compute_burst_step_rpm(weapon_id, base_rpm) {
    const val2 = +base_rpm;
    const ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.compute_burst_step_rpm(ptr0, len0, val2);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
}

/**
 * @param {number} sim_clock_sec
 * @param {number} next_ready_sim_sec
 * @param {number} time_scale
 * @param {number} now_real
 * @returns {any}
 */
export function compute_cycle_readiness(sim_clock_sec, next_ready_sim_sec, time_scale, now_real) {
    const ret = wasm.compute_cycle_readiness(sim_clock_sec, next_ready_sim_sec, time_scale, now_real);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {any} kinematics
 * @returns {number}
 */
export function compute_floating_carriage_frac(kinematics) {
    const ret = wasm.compute_floating_carriage_frac(kinematics);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
}

/**
 * @param {number} now
 * @param {number} last_shot_time
 * @param {number} eff_rpm
 * @returns {number}
 */
export function compute_next_ready_time(now, last_shot_time, eff_rpm) {
    const ret = wasm.compute_next_ready_time(now, last_shot_time, eff_rpm);
    return ret;
}

/**
 * @param {number} effective_rpm
 * @param {number} base_tail_dur
 * @returns {any}
 */
export function compute_rate_scaling(effective_rpm, base_tail_dur) {
    const ret = wasm.compute_rate_scaling(effective_rpm, base_tail_dur);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {string} weapon_id
 * @param {string} suppressor_mode
 * @param {number} wipe_integrity
 * @param {string} ammo_mode
 * @param {number} effective_rpm
 * @param {number} time_scale
 * @param {number} can_oxygen
 * @param {string} wipe_wet_mode
 * @param {number | null | undefined} wet_fluid
 * @param {any} burst_opts
 * @returns {any}
 */
export function compute_shot_audio_params(weapon_id, suppressor_mode, wipe_integrity, ammo_mode, effective_rpm, time_scale, can_oxygen, wipe_wet_mode, wet_fluid, burst_opts) {
    const val5 = +wipe_integrity;
    const val6 = +effective_rpm;
    const val7 = +time_scale;
    const val8 = +can_oxygen;
    const val9 = +(isLikeNone(wet_fluid) ? 0 : wet_fluid);
    let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
    try {
        ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passStringToWasm0(suppressor_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len1 = WASM_VECTOR_LEN;
        ptr2 = passStringToWasm0(ammo_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len2 = WASM_VECTOR_LEN;
        ptr3 = passStringToWasm0(wipe_wet_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len3 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 1, 1); }
        if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
        throw e;
    }
    const ret = wasm.compute_shot_audio_params(ptr0, len0, ptr1, len1, val5, ptr2, len2, val6, val7, val8, ptr3, len3, !isLikeNone(wet_fluid), val9, burst_opts);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {string} weapon_id
 * @param {string} requested_mode
 * @param {number} wipe_integrity
 * @param {string} wipe_wet_mode
 * @param {number | null} [wet_fluid]
 * @param {string | null} [ammo_id]
 * @returns {any}
 */
export function compute_suppression_metrics(weapon_id, requested_mode, wipe_integrity, wipe_wet_mode, wet_fluid, ammo_id) {
    const val5 = +wipe_integrity;
    const val6 = +(isLikeNone(wet_fluid) ? 0 : wet_fluid);
    let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
    try {
        ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passStringToWasm0(requested_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len1 = WASM_VECTOR_LEN;
        ptr2 = passStringToWasm0(wipe_wet_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len2 = WASM_VECTOR_LEN;
        ptr3 = isLikeNone(ammo_id) ? 0 : passStringToWasm0(ammo_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len3 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 1, 1); }
        if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
        throw e;
    }
    const ret = wasm.compute_suppression_metrics(ptr0, len0, ptr1, len1, val5, ptr2, len2, !isLikeNone(wet_fluid), val6, ptr3, len3);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {string} weapon_id
 * @param {string} ammo_mode
 * @param {string | null | undefined} ammo_id
 * @param {string} suppressor_mode
 * @param {number} wipe_integrity
 * @param {string} wipe_wet_mode
 * @param {number | null} [wet_fluid]
 * @returns {number}
 */
export function compute_wipe_wear_per_shot(weapon_id, ammo_mode, ammo_id, suppressor_mode, wipe_integrity, wipe_wet_mode, wet_fluid) {
    const val6 = +wipe_integrity;
    const val7 = +(isLikeNone(wet_fluid) ? 0 : wet_fluid);
    let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
    try {
        ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passStringToWasm0(ammo_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len1 = WASM_VECTOR_LEN;
        ptr2 = isLikeNone(ammo_id) ? 0 : passStringToWasm0(ammo_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len2 = WASM_VECTOR_LEN;
        ptr3 = passStringToWasm0(suppressor_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len3 = WASM_VECTOR_LEN;
        ptr4 = passStringToWasm0(wipe_wet_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len4 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 1, 1); }
        if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 1, 1); }
        if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
        throw e;
    }
    const ret = wasm.compute_wipe_wear_per_shot(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, val6, ptr4, len4, !isLikeNone(wet_fluid), val7);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
}

/**
 * @param {number} current_fluid
 * @param {boolean} is_supersonic
 * @returns {number}
 */
export function deplete_wet_fluid(current_fluid, is_supersonic) {
    const ret = wasm.deplete_wet_fluid(current_fluid, is_supersonic);
    return ret;
}

/**
 * @param {number} current_integrity
 * @param {string} weapon_id
 * @param {string} ammo_mode
 * @param {string | null | undefined} ammo_id
 * @param {string} suppressor_mode
 * @param {string} wipe_wet_mode
 * @param {number | null} [wet_fluid]
 * @returns {number}
 */
export function erode_wipe_integrity(current_integrity, weapon_id, ammo_mode, ammo_id, suppressor_mode, wipe_wet_mode, wet_fluid) {
    const val6 = +current_integrity;
    const val7 = +(isLikeNone(wet_fluid) ? 0 : wet_fluid);
    let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
    try {
        ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passStringToWasm0(ammo_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len1 = WASM_VECTOR_LEN;
        ptr2 = isLikeNone(ammo_id) ? 0 : passStringToWasm0(ammo_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len2 = WASM_VECTOR_LEN;
        ptr3 = passStringToWasm0(suppressor_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len3 = WASM_VECTOR_LEN;
        ptr4 = passStringToWasm0(wipe_wet_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len4 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 1, 1); }
        if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 1, 1); }
        if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
        throw e;
    }
    const ret = wasm.erode_wipe_integrity(val6, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, !isLikeNone(wet_fluid), val7);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
}

/**
 * @param {number} range_meters
 * @param {number} canvas_width
 * @returns {number}
 */
export function get_gun_scale_for_range(range_meters, canvas_width) {
    const ret = wasm.get_gun_scale_for_range(range_meters, canvas_width);
    return ret;
}

/**
 * @returns {any}
 */
export function get_sim_constants() {
    const ret = wasm.get_sim_constants();
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @returns {any}
 */
export function get_weapon_catalog() {
    const ret = wasm.get_weapon_catalog();
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {string} weapon_id
 * @param {string | null} [ammo_id]
 * @returns {boolean}
 */
export function is_inherently_subsonic(weapon_id, ammo_id) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = isLikeNone(ammo_id) ? 0 : passStringToWasm0(ammo_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
        throw e;
    }
    const ret = wasm.is_inherently_subsonic(ptr0, len0, ptr1, len1);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] !== 0;
}

/**
 * @param {string} weapon_id
 * @param {string | null} [ammo_id]
 * @returns {boolean}
 */
export function is_wipe_incompatible_ammo(weapon_id, ammo_id) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = isLikeNone(ammo_id) ? 0 : passStringToWasm0(ammo_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
        throw e;
    }
    const ret = wasm.is_wipe_incompatible_ammo(ptr0, len0, ptr1, len1);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] !== 0;
}

/**
 * @param {number} sim_clock_sec
 * @param {any} cycle_events
 * @param {number} fallback_last_sim
 * @param {number} fallback_dur_sim
 * @param {number} fallback_next_ready_sim
 * @returns {any}
 */
export function resolve_active_cycle(sim_clock_sec, cycle_events, fallback_last_sim, fallback_dur_sim, fallback_next_ready_sim) {
    const ret = wasm.resolve_active_cycle(sim_clock_sec, cycle_events, fallback_last_sim, fallback_dur_sim, fallback_next_ready_sim);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * @param {string} weapon_id
 * @param {string} requested_mode
 * @param {string | null} [ammo_id]
 * @returns {string}
 */
export function resolve_ammo_mode(weapon_id, requested_mode, ammo_id) {
    let deferred5_0;
    let deferred5_1;
    try {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(requested_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = isLikeNone(ammo_id) ? 0 : passStringToWasm0(ammo_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.resolve_ammo_mode(ptr0, len0, ptr1, len1, ptr2, len2);
        var ptr4 = ret[0];
        var len4 = ret[1];
        if (ret[3]) {
            ptr4 = 0; len4 = 0;
            throw takeFromExternrefTable0(ret[2]);
        }
        deferred5_0 = ptr4;
        deferred5_1 = len4;
        return getStringFromWasm0(ptr4, len4);
    } finally {
        wasm.__wbindgen_free(deferred5_0, deferred5_1, 1);
    }
}

/**
 * @param {string} weapon_id
 * @param {string} requested_mode
 * @param {string | null} [ammo_id]
 * @returns {string}
 */
export function resolve_suppressor_mode(weapon_id, requested_mode, ammo_id) {
    let deferred5_0;
    let deferred5_1;
    try {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(weapon_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(requested_mode, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = isLikeNone(ammo_id) ? 0 : passStringToWasm0(ammo_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.resolve_suppressor_mode(ptr0, len0, ptr1, len1, ptr2, len2);
        var ptr4 = ret[0];
        var len4 = ret[1];
        if (ret[3]) {
            ptr4 = 0; len4 = 0;
            throw takeFromExternrefTable0(ret[2]);
        }
        deferred5_0 = ptr4;
        deferred5_1 = len4;
        return getStringFromWasm0(ptr4, len4);
    } finally {
        wasm.__wbindgen_free(deferred5_0, deferred5_1, 1);
    }
}

/**
 * @param {number} rpm
 * @returns {number}
 */
export function rpm_to_slider(rpm) {
    const ret = wasm.rpm_to_slider(rpm);
    return ret;
}

/**
 * @param {number} slider_val
 * @returns {number}
 */
export function slider_to_rpm(slider_val) {
    const ret = wasm.slider_to_rpm(slider_val);
    return ret;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} pivot_x
 * @param {number} pivot_y
 * @param {number} recoil_x
 * @param {number} climb_angle
 * @returns {any}
 */
export function transform_muzzle_point(x, y, pivot_x, pivot_y, recoil_x, climb_angle) {
    const ret = wasm.transform_muzzle_point(x, y, pivot_x, pivot_y, recoil_x, climb_angle);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg_Error_208446807d0d1e30: function(arg0, arg1) {
            const ret = Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_Number_ff192a72a0dcdf6d: function(arg0) {
            const ret = Number(arg0);
            return ret;
        },
        __wbg_String_8564e559799eccda: function(arg0, arg1) {
            const ret = String(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_boolean_get_4f1baf9a00be3c74: function(arg0) {
            const v = arg0;
            const ret = typeof(v) === 'boolean' ? v : undefined;
            return isLikeNone(ret) ? 0xFFFFFF : ret ? 1 : 0;
        },
        __wbg___wbindgen_debug_string_f249a2a76caa9a55: function(arg0, arg1) {
            const ret = debugString(arg1);
            const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_in_3f58a9d3b3a7eed2: function(arg0, arg1) {
            const ret = arg0 in arg1;
            return ret;
        },
        __wbg___wbindgen_is_function_741ff2bb612836f5: function(arg0) {
            const ret = typeof(arg0) === 'function';
            return ret;
        },
        __wbg___wbindgen_is_null_c22311b1cc228e3a: function(arg0) {
            const ret = arg0 === null;
            return ret;
        },
        __wbg___wbindgen_is_object_8b968c3ab8e96595: function(arg0) {
            const val = arg0;
            const ret = typeof(val) === 'object' && val !== null;
            return ret;
        },
        __wbg___wbindgen_is_string_fc456fee5d3317de: function(arg0) {
            const ret = typeof(arg0) === 'string';
            return ret;
        },
        __wbg___wbindgen_is_undefined_be5b34249ff1fc15: function(arg0) {
            const ret = arg0 === undefined;
            return ret;
        },
        __wbg___wbindgen_jsval_loose_eq_b2f214e2e4b30e36: function(arg0, arg1) {
            const ret = arg0 == arg1;
            return ret;
        },
        __wbg___wbindgen_number_get_934b640d0889af78: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'number' ? obj : undefined;
            getDataViewMemory0().setFloat64((arg0 >>> 0) + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, !isLikeNone(ret), true);
        },
        __wbg___wbindgen_string_get_7ce8eee7fd327545: function(arg0, arg1) {
            const obj = arg1;
            const ret = typeof(obj) === 'string' ? obj : undefined;
            var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            var len1 = WASM_VECTOR_LEN;
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
            getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
        },
        __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_call_40b008ba32f73991: function() { return handleError(function (arg0, arg1) {
            const ret = arg0.call(arg1);
            return ret;
        }, arguments); },
        __wbg_done_57e08d0be6e30c02: function(arg0) {
            const ret = arg0.done;
            return ret;
        },
        __wbg_entries_7bb1459bd9b5c2b9: function(arg0) {
            const ret = Object.entries(arg0);
            return ret;
        },
        __wbg_get_635eea311fa1a291: function() { return handleError(function (arg0, arg1) {
            const ret = Reflect.get(arg0, arg1);
            return ret;
        }, arguments); },
        __wbg_get_d7176cfb76d71114: function(arg0, arg1) {
            const ret = arg0[arg1 >>> 0];
            return ret;
        },
        __wbg_get_unchecked_e6325ad374eff861: function(arg0, arg1) {
            const ret = arg0[arg1 >>> 0];
            return ret;
        },
        __wbg_get_with_ref_key_fc601247060b7204: function(arg0, arg1) {
            const ret = arg0[arg1];
            return ret;
        },
        __wbg_instanceof_ArrayBuffer_12cdaa4161423e6b: function(arg0) {
            let result;
            try {
                result = arg0 instanceof ArrayBuffer;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_instanceof_Uint8Array_d7aeb0dcb3108fea: function(arg0) {
            let result;
            try {
                result = arg0 instanceof Uint8Array;
            } catch (_) {
                result = false;
            }
            const ret = result;
            return ret;
        },
        __wbg_isArray_bcf1376d0d732d08: function(arg0) {
            const ret = Array.isArray(arg0);
            return ret;
        },
        __wbg_isSafeInteger_1a35ba4d31e71d38: function(arg0) {
            const ret = Number.isSafeInteger(arg0);
            return ret;
        },
        __wbg_iterator_e4c5e8f68ada7b58: function() {
            const ret = Symbol.iterator;
            return ret;
        },
        __wbg_length_186163212ffe79c3: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_length_b03a0fabb109b1e9: function(arg0) {
            const ret = arg0.length;
            return ret;
        },
        __wbg_new_13de428334042d26: function(arg0) {
            const ret = new Uint8Array(arg0);
            return ret;
        },
        __wbg_new_37eb45aaf5eeb820: function() {
            const ret = new Array();
            return ret;
        },
        __wbg_new_7075786089b89c5e: function() {
            const ret = new Map();
            return ret;
        },
        __wbg_new_cd4348290afae586: function() {
            const ret = new Object();
            return ret;
        },
        __wbg_next_178c1651c11432b3: function(arg0) {
            const ret = arg0.next;
            return ret;
        },
        __wbg_next_af5ac6a08bb0a717: function() { return handleError(function (arg0) {
            const ret = arg0.next();
            return ret;
        }, arguments); },
        __wbg_prototypesetcall_13162965d1fe7aa3: function(arg0, arg1, arg2) {
            Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), arg2);
        },
        __wbg_set_8282f7e0d2d01336: function(arg0, arg1, arg2) {
            const ret = arg0.set(arg1, arg2);
            return ret;
        },
        __wbg_set_d2d33b52458e984a: function(arg0, arg1, arg2) {
            arg0[arg1 >>> 0] = arg2;
        },
        __wbg_set_e4b9a833d288759a: function(arg0, arg1, arg2) {
            arg0[arg1] = arg2;
        },
        __wbg_value_e0f328965e184931: function(arg0) {
            const ret = arg0.value;
            return ret;
        },
        __wbindgen_generic_0000000000000001: function(arg0) {
            // Cast intrinsic for `F64 -> Externref`.
            const ret = arg0;
            return ret;
        },
        __wbindgen_generic_0000000000000002: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./ballistics_core_bg.js": import0,
    };
}

const FluidSimFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_fluidsim_free(ptr, 1));

function addToExternrefTable0(obj) {
    const idx = wasm.__externref_table_alloc();
    wasm.__wbindgen_externrefs.set(idx, obj);
    return idx;
}

function debugString(val) {
    switch (typeof val) {
        // primitive types
        case 'number':
        case 'boolean':
        case 'undefined':
        return `${val}`;
        case 'string':
        return JSON.stringify(val);
        case 'bigint':
        return `${val}n`;
        case 'symbol':
        return val.description !== undefined
            ? `Symbol(${val.description})`
            : 'Symbol';
        case 'function':
        return typeof val.name === 'string' && val.name !== ''
            ? `Function(${val.name})`
            : 'Function';
        case 'object': {
            if (val === null) {
                return 'null';
            }
            // objects
            if (Array.isArray(val)) {
                return '[' + Array.from(val, debugString).join(', ') + ']';
            }
            // errors
            if (val instanceof Error) {
                return `${val.name}: ${val.message}\n${val.stack}`;
            }

            const toStringOutput = toString.call(val);
            // Test for built-in
            const className = /\[object ([^\]]+)\]/.exec(toStringOutput)?.[1];

            // Failed to match the standard '[object ClassName]'
            if (className === undefined) {
                return toStringOutput;
            }
            if (className === 'Object') {
                // we're a user defined class or Object
                // JSON.stringify avoids problems with cycles, and is generally much
                // easier than looping through ownProperties of `val`.
                try {
                    return 'Object(' + JSON.stringify(val) + ')';
                } catch (_) {
                    return 'Object';
                }
            }
            // TODO we could test for more things here, like `Set`s and `Map`s.
            return className;
        }
        // Per MDN: 'This list of values is exhaustive.'
        // https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof#description
    }
}

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function handleError(f, args) {
    try {
        return f.apply(this, args);
    } catch (e) {
        const idx = addToExternrefTable0(e);
        wasm.__wbindgen_exn_store(idx);
    }
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedFloat32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('ballistics_core_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
