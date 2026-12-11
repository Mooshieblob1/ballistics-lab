use crate::types::{
    ActiveCycleKinematics, AmmoMode, AmmoTypeSpec, AmmoVisualSpec, BallisticsSolution,
    BulletProfile, BurstOptions, CanStyle, CaseStyle, CycleEvent, CycleReadiness, DropSolution,
    PayloadKind, Point2D, RateScaling, ShotAudioParams, SimConstants, SuppressionMetrics,
    SuppressorMode, WeaponSpec, WipeWetMode,
};
use std::collections::BTreeMap;

pub const MIN_RPM: f64 = 6.0;
pub const MAX_RPM: f64 = 6000.0;
pub const SPEED_OF_SOUND: f64 = 343.0;
pub const GRAVITY_MS2: f64 = 9.80665;
pub const MAX_VOICES: u32 = 20;
pub const LOOKAHEAD_SEC: f64 = 0.06;
pub const SCHEDULER_INTERVAL_MS: u32 = 20;

pub const LIMITER_CURVE_SIZE: usize = 4097;
pub const DRIVE_HEADROOM: f64 = 4.0;
pub const LIMITER_CEILING: f64 = 0.89125;

pub const TIME_SCALES: [f64; 7] = [1.0, 0.5, 0.25, 0.1, 0.05, 0.01, 0.002];
pub const RANGE_SCALES: [u32; 3] = [5, 50, 300];

pub fn bullet_profile_wear(profile: BulletProfile) -> f64 {
    match profile {
        BulletProfile::FmjRn => 1.00,
        BulletProfile::Fn => 1.45,
        BulletProfile::Spitzer => 1.65,
        BulletProfile::SoftPoint => 1.75,
        BulletProfile::MatchOtm => 1.85,
        BulletProfile::Ap => 2.25,
        BulletProfile::Tracer => 2.45,
        BulletProfile::Wadcutter => 2.70,
        BulletProfile::Jhp => 3.10,
    }
}

pub fn bullet_profile_label(profile: BulletProfile) -> &'static str {
    match profile {
        BulletProfile::FmjRn => "FMJ / Round-Nose",
        BulletProfile::Fn => "Flat-Nose",
        BulletProfile::Spitzer => "Spitzer FMJ",
        BulletProfile::SoftPoint => "Soft-Point (JSP)",
        BulletProfile::MatchOtm => "Open-Tip Match",
        BulletProfile::Ap => "Armor-Piercing",
        BulletProfile::Tracer => "Tracer",
        BulletProfile::Wadcutter => "Wadcutter",
        BulletProfile::Jhp => "Hollow-Point (JHP)",
    }
}

pub fn bullet_profile_wear_map() -> BTreeMap<BulletProfile, f64> {
    use BulletProfile::*;
    [
        FmjRn, Fn, Spitzer, SoftPoint, MatchOtm, Ap, Tracer, Wadcutter, Jhp,
    ]
    .into_iter()
    .map(|p| (p, bullet_profile_wear(p)))
    .collect()
}

pub fn sim_constants() -> SimConstants {
    use BulletProfile::*;
    let bullet_profile_labels = [
        FmjRn, Fn, Spitzer, SoftPoint, MatchOtm, Ap, Tracer, Wadcutter, Jhp,
    ]
    .into_iter()
    .map(|p| (p, bullet_profile_label(p).to_string()))
    .collect();

    SimConstants {
        min_rpm: MIN_RPM,
        max_rpm: MAX_RPM,
        speed_of_sound: SPEED_OF_SOUND,
        gravity_ms2: GRAVITY_MS2,
        max_voices: MAX_VOICES,
        lookahead_sec: LOOKAHEAD_SEC,
        scheduler_interval_ms: SCHEDULER_INTERVAL_MS,
        limiter_curve_size: LIMITER_CURVE_SIZE as u32,
        drive_headroom: DRIVE_HEADROOM,
        limiter_ceiling: LIMITER_CEILING,
        time_scales: TIME_SCALES.to_vec(),
        range_scales: RANGE_SCALES.to_vec(),
        suppressor_modes: vec![
            SuppressorMode::None,
            SuppressorMode::Baffles,
            SuppressorMode::BafflesWipes,
        ],
        wet_modes: vec![WipeWetMode::Dry, WipeWetMode::Wet],
        ammo_modes: vec![AmmoMode::Super, AmmoMode::Sub],
        bullet_profile_wear: bullet_profile_wear_map(),
        bullet_profile_labels,
    }
}

pub fn clamp_rpm(val: f64) -> f64 {
    if !val.is_finite() {
        return 800.0;
    }
    val.round().clamp(MIN_RPM, MAX_RPM)
}

pub fn clamp_volume(val: f64) -> f64 {
    if !val.is_finite() {
        return 0.78;
    }
    val.clamp(0.0, 1.0)
}

pub fn clamp_wipe_integrity(val: f64) -> f64 {
    if !val.is_finite() {
        return 100.0;
    }
    val.clamp(0.0, 100.0)
}

pub fn slider_to_rpm(slider_val: f64) -> f64 {
    let v = if slider_val.is_finite() {
        slider_val.clamp(0.0, 1000.0)
    } else {
        0.0
    };
    clamp_rpm(MIN_RPM * (MAX_RPM / MIN_RPM).powf(v / 1000.0))
}

pub fn rpm_to_slider(rpm: f64) -> f64 {
    let r = clamp_rpm(rpm);
    (1000.0 * (r / MIN_RPM).ln() / (MAX_RPM / MIN_RPM).ln()).round()
}

pub fn get_gun_scale_for_range(range_meters: u32, canvas_width: f64) -> f64 {
    let w = if canvas_width.is_finite() && canvas_width != 0.0 {
        canvas_width.max(320.0)
    } else {
        800.0
    };
    let width_factor = (w / 820.0).clamp(0.62, 1.08);
    let base = match range_meters {
        5 => 1.06,
        300 => 0.40,
        _ => 0.60,
    };
    ((base * width_factor) * 10000.0).round() / 10000.0
}

pub fn is_wipe_incompatible_ammo(ammo: &AmmoTypeSpec) -> bool {
    ammo.profile == BulletProfile::Jhp || ammo.no_wipes
}

pub fn resolve_ammo_type<'a>(
    weapon: &'a WeaponSpec,
    requested_id: Option<&str>,
) -> Option<&'a AmmoTypeSpec> {
    if weapon.ammo_types.is_empty() {
        return None;
    }
    if let Some(req) = requested_id
        && let Some(found) = weapon.ammo_types.iter().find(|a| a.id == req)
    {
        return Some(found);
    }
    Some(&weapon.ammo_types[0])
}

pub fn resolve_suppressor_mode(
    weapon: &WeaponSpec,
    requested_mode: SuppressorMode,
    ammo_id: Option<&str>,
) -> SuppressorMode {
    if !weapon.can_suppress {
        return SuppressorMode::None;
    }
    let wipe_blocked_by_ammo = resolve_ammo_type(weapon, ammo_id)
        .map(is_wipe_incompatible_ammo)
        .unwrap_or(false);
    if weapon.integral_suppressor && requested_mode == SuppressorMode::None {
        return if wipe_blocked_by_ammo {
            SuppressorMode::Baffles
        } else {
            SuppressorMode::BafflesWipes
        };
    }
    if requested_mode == SuppressorMode::BafflesWipes
        && (!weapon.allow_wipes || wipe_blocked_by_ammo)
    {
        return SuppressorMode::Baffles;
    }
    requested_mode
}

pub fn is_inherently_subsonic(weapon: &WeaponSpec, ammo_id: Option<&str>) -> bool {
    let active = resolve_ammo_type(weapon, ammo_id);
    if active.map(|a| a.subsonic_only).unwrap_or(false) {
        return true;
    }
    let super_vel = active
        .and_then(|a| a.super_spec)
        .map(|s| s.vel)
        .unwrap_or_else(|| {
            weapon.super_spec.vel + active.and_then(|a| a.vel_delta_super).unwrap_or(0.0)
        });
    weapon.subsonic_only || super_vel <= SPEED_OF_SOUND
}

pub fn resolve_ammo_mode(
    weapon: &WeaponSpec,
    requested_mode: AmmoMode,
    ammo_id: Option<&str>,
) -> AmmoMode {
    if is_inherently_subsonic(weapon, ammo_id) {
        return AmmoMode::Sub;
    }
    requested_mode
}

pub fn compute_suppression_metrics(
    weapon: &WeaponSpec,
    requested_mode: SuppressorMode,
    wipe_integrity: f64,
    wipe_wet_mode: WipeWetMode,
    wet_fluid: Option<f64>,
    ammo_id: Option<&str>,
) -> SuppressionMetrics {
    let mode = resolve_suppressor_mode(weapon, requested_mode, ammo_id);
    let wet_level = wet_fluid.unwrap_or(100.0);
    let wet_frac = if mode == SuppressorMode::BafflesWipes && wipe_wet_mode == WipeWetMode::Wet {
        clamp_wipe_integrity(wet_level) / 100.0
    } else {
        0.0
    };
    let is_welrod = weapon.can_style == CanStyle::Welrod;

    match mode {
        SuppressorMode::None => SuppressionMetrics {
            mode,
            blast_atten: 1.0,
            db_reduction: 0,
            gas_escape: 1.0,
            wipe_yaw_boost: 0.0,
            wet_frac: 0.0,
            frp_quench: 0.0,
        },
        SuppressorMode::Baffles => SuppressionMetrics {
            mode,
            blast_atten: if is_welrod { 0.19 } else { 0.24 },
            db_reduction: if is_welrod { 20 } else { 16 },
            gas_escape: if is_welrod { 0.22 } else { 0.28 },
            wipe_yaw_boost: 0.0,
            wet_frac: 0.0,
            frp_quench: 0.0,
        },
        SuppressorMode::BafflesWipes => {
            let w = clamp_wipe_integrity(wipe_integrity) / 100.0;
            let base_atten = if is_welrod {
                0.25 - 0.195 * w
            } else {
                0.31 - 0.22 * w
            };
            let base_db = if is_welrod {
                16.0 + 15.0 * w
            } else {
                12.0 + 13.0 * w
            };
            let base_gas = if is_welrod {
                0.29 - 0.25 * w
            } else {
                0.36 - 0.30 * w
            };
            SuppressionMetrics {
                mode,
                blast_atten: base_atten * (1.0 - 0.40 * wet_frac),
                db_reduction: (base_db + 5.0 * wet_frac).round().max(0.0) as u32,
                gas_escape: base_gas * (1.0 - 0.35 * wet_frac),
                wipe_yaw_boost: (if is_welrod { 0.018 } else { 0.025 }) * w,
                wet_frac,
                frp_quench: 0.85 * wet_frac,
            }
        }
    }
}

pub fn deplete_wet_fluid(current_fluid: f64, is_supersonic: bool) -> f64 {
    let loss = if is_supersonic { 14.0 } else { 9.0 };
    clamp_wipe_integrity(current_fluid - loss)
}

fn round_1_decimal(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

pub fn compute_wipe_wear_per_shot(
    weapon: &WeaponSpec,
    ball: &BallisticsSolution,
    supp: &SuppressionMetrics,
) -> f64 {
    let profile_mult = bullet_profile_wear(ball.bullet_profile);
    let mm = weapon.caliber_mm;
    let diam_factor = if mm >= 11.0 {
        1.25
    } else if mm >= 9.0 {
        1.05
    } else if mm <= 6.0 {
        0.78
    } else {
        1.0
    };
    let gas_p = weapon.gas_pressure * ball.gas_mult;
    let bore_factor = (0.52 + 0.88 * gas_p).clamp(0.55, 2.1) * diam_factor;
    let vel_factor = if ball.is_supersonic {
        1.35 + 0.18 * (ball.mach - 1.0).clamp(0.0, 2.0)
    } else {
        0.92
    };
    let wet_lubrication = if supp.wet_frac > 0.10 {
        1.0 - 0.18 * supp.wet_frac
    } else {
        1.0
    };
    let raw = 2.25 * bore_factor * vel_factor * profile_mult * wet_lubrication;
    round_1_decimal(raw).clamp(0.8, 22.0)
}

pub fn erode_wipe_integrity(
    current_integrity: f64,
    weapon: &WeaponSpec,
    ball: &BallisticsSolution,
    supp: &SuppressionMetrics,
) -> f64 {
    let wear = compute_wipe_wear_per_shot(weapon, ball, supp);
    clamp_wipe_integrity(round_1_decimal(current_integrity - wear))
}

pub fn compute_drop_at_distance(vel_ms: f64, k_drag: f64, dist_m: f64) -> DropSolution {
    let steps = 60u32;
    let dx = dist_m / (steps as f64);
    let mut v = if vel_ms.is_finite() && vel_ms != 0.0 {
        vel_ms.max(20.0)
    } else {
        300.0
    };
    let mut vy = 0.0;
    let mut drop_m = 0.0;
    let mut time_sec = 0.0;
    for _ in 0..steps {
        let v_next = (v * (-k_drag * dx).exp()).max(20.0);
        let v_avg = 0.5 * (v + v_next);
        let dt = dx / v_avg;
        drop_m += (vy + 0.5 * GRAVITY_MS2 * dt) * dt;
        vy += GRAVITY_MS2 * dt;
        time_sec += dt;
        v = v_next;
    }
    DropSolution {
        drop_m,
        final_vel_ms: v,
        flight_time_sec: time_sec,
    }
}

pub fn compute_ballistics(
    weapon: &WeaponSpec,
    ammo_mode: AmmoMode,
    ammo_type_or_payload: Option<&str>,
    range_meters: Option<u32>,
) -> BallisticsSolution {
    let ammo_type = resolve_ammo_type(weapon, ammo_type_or_payload).cloned();
    let mode = resolve_ammo_mode(weapon, ammo_mode, ammo_type_or_payload);
    let base_spec = if mode == AmmoMode::Sub {
        weapon.sub_spec
    } else {
        weapon.super_spec
    };
    let over_spec = ammo_type.as_ref().and_then(|at| {
        if mode == AmmoMode::Sub {
            at.sub_spec
        } else {
            at.super_spec
        }
    });

    let mut vel_ms = over_spec.map(|s| s.vel).unwrap_or(base_spec.vel);
    let mut mass_g = over_spec.map(|s| s.mass_g).unwrap_or(base_spec.mass_g);
    if let Some(at) = ammo_type.as_ref() {
        if mode == AmmoMode::Super {
            if let Some(d) = at.vel_delta_super {
                vel_ms += d;
            }
            if let Some(m) = at.mass_super {
                mass_g = m;
            }
        } else {
            if let Some(d) = at.vel_delta_sub {
                vel_ms += d;
            }
            if let Some(m) = at.mass_sub {
                mass_g = m;
            }
        }
    }

    let mut k_drag = ammo_type
        .as_ref()
        .and_then(|at| at.k_drag)
        .unwrap_or(weapon.k_drag);
    if let Some(mult) = ammo_type.as_ref().and_then(|at| at.k_drag_mult) {
        k_drag *= mult;
    }
    if ammo_type.is_none() && weapon.is_shotgun && ammo_type_or_payload == Some("slug") {
        mass_g = 28.4;
        k_drag = 0.0052;
    }

    let bullet_profile = ammo_type
        .as_ref()
        .map(|at| at.profile)
        .unwrap_or(weapon.default_bullet_profile);
    let bullet_profile_label = bullet_profile_label(bullet_profile).to_string();
    let payload_kind = ammo_type.as_ref().and_then(|at| at.payload_kind).unwrap_or(
        if weapon.is_shotgun {
            match ammo_type_or_payload {
                Some("slug") => PayloadKind::Slug,
                Some("birdshot") => PayloadKind::Birdshot,
                Some("flechette") => PayloadKind::Flechette,
                _ => PayloadKind::Buckshot,
            }
        } else if weapon.is_flintlock {
            PayloadKind::Ball
        } else {
            PayloadKind::Bullet
        },
    );

    let visual = AmmoVisualSpec {
        profile: bullet_profile,
        case_style: ammo_type
            .as_ref()
            .and_then(|at| at.case_style)
            .unwrap_or(CaseStyle::Brass),
        case_len_scale: ammo_type
            .as_ref()
            .and_then(|at| at.case_len_scale)
            .unwrap_or(1.0),
        tip_color: ammo_type.as_ref().and_then(|at| at.tip_color.clone()),
        tip_band: ammo_type.as_ref().and_then(|at| at.tip_band.clone()),
        lead_nose: ammo_type.as_ref().map(|at| at.lead_nose).unwrap_or(false),
        hull_color: ammo_type
            .as_ref()
            .and_then(|at| at.hull_color.clone())
            .unwrap_or_else(|| "#b91c1c".to_string()),
        hull_light: ammo_type
            .as_ref()
            .and_then(|at| at.hull_light.clone())
            .unwrap_or_else(|| "#ef4444".to_string()),
        payload_kind,
        is_tracer: ammo_type.as_ref().map(|at| at.is_tracer).unwrap_or(false),
    };

    let mach = vel_ms / SPEED_OF_SOUND;
    let is_supersonic = mach > 1.0;
    let mach_angle_rad = if is_supersonic {
        Some((1.0 / mach).asin())
    } else {
        None
    };
    let mach_angle_deg = mach_angle_rad.map(|r| (r * 180.0) / std::f64::consts::PI);
    let energy_j = 0.5 * (mass_g / 1000.0) * vel_ms * vel_ms;
    let target_range = match range_meters {
        Some(r) if RANGE_SCALES.contains(&r) => r,
        _ => 50,
    };
    let drop_info = compute_drop_at_distance(vel_ms, k_drag, target_range as f64);

    let caliber_label = ammo_type
        .as_ref()
        .and_then(|at| at.caliber_label.clone())
        .unwrap_or_else(|| weapon.caliber.clone());
    let gas_mult = ammo_type.as_ref().and_then(|at| at.gas_mult).unwrap_or(1.0);
    let recoil_mult = ammo_type
        .as_ref()
        .and_then(|at| at.recoil_mult)
        .unwrap_or(1.0);
    let is_tracer = ammo_type.as_ref().map(|at| at.is_tracer).unwrap_or(false);
    let ammo_type_id = ammo_type.as_ref().map(|at| at.id.clone());

    BallisticsSolution {
        ammo_mode: mode,
        ammo_type,
        ammo_type_id,
        caliber_label,
        bullet_profile,
        bullet_profile_label,
        payload_kind,
        gas_mult,
        recoil_mult,
        is_tracer,
        visual,
        vel_ms,
        mass_g,
        k_drag,
        mach,
        is_supersonic,
        mach_angle_rad,
        mach_angle_deg,
        energy_j,
        drop_at_range_m: drop_info.drop_m,
        final_vel_ms: drop_info.final_vel_ms,
        flight_time_sec: drop_info.flight_time_sec,
    }
}

pub fn compute_rate_scaling(effective_rpm: f64, base_tail_dur: f64) -> RateScaling {
    let rpm = if effective_rpm.is_finite() && effective_rpm != 0.0 {
        effective_rpm.clamp(0.1, MAX_RPM)
    } else {
        800.0
    };
    let dt = 60.0 / rpm;
    let rate_norm = ((rpm - 300.0) / 3700.0).clamp(0.0, 1.0);
    let tail_scale = 1.0 - 0.72 * rate_norm.powf(0.75);
    let body_scale = 1.0 - 0.52 * rate_norm.powf(0.8);
    let effective_tail = base_tail_dur * tail_scale;
    let overlap = (effective_tail / dt).max(1.0);
    let crack_scale = 1.0 / overlap.powf(0.45);
    let body_scale_gain = 1.0 / overlap.powf(0.62);
    let mech_scale = (1.0 - ((rpm - 900.0) / 1500.0).max(0.0)).max(0.0);
    let low_mud_db = if rate_norm == 0.0 {
        0.0
    } else {
        -5.5 * rate_norm
    };
    RateScaling {
        dt,
        rate_norm,
        tail_scale,
        body_scale,
        effective_tail,
        overlap,
        crack_scale,
        body_scale_gain,
        mech_scale,
        low_mud_db,
    }
}

pub fn compute_acoustic_rpm(
    gap_real: f64,
    nominal_eff_rpm: f64,
    shot_streak: u32,
    is_single_click: bool,
) -> f64 {
    let nom = if nominal_eff_rpm.is_finite() && nominal_eff_rpm != 0.0 {
        nominal_eff_rpm.clamp(0.1, MAX_RPM)
    } else {
        800.0
    };
    let single_floor = nom.min(60.0);
    if !gap_real.is_finite() || gap_real >= 0.45 || shot_streak <= 1 {
        return single_floor;
    }
    let actual_rpm = nom.min(60.0 / gap_real.max(0.005));
    if is_single_click && actual_rpm <= 300.0 {
        return single_floor;
    }
    if actual_rpm <= single_floor {
        return single_floor;
    }
    let streak_blend = if shot_streak == 2 { 0.55 } else { 1.0 };
    single_floor + (actual_rpm - single_floor) * streak_blend
}

#[allow(clippy::too_many_arguments)]
pub fn compute_shot_audio_params(
    weapon: &WeaponSpec,
    suppressor_mode: SuppressorMode,
    wipe_integrity: f64,
    ammo_mode: AmmoMode,
    effective_rpm: f64,
    time_scale: f64,
    can_oxygen: f64,
    wipe_wet_mode: WipeWetMode,
    wet_fluid: Option<f64>,
    burst_opts: Option<&BurstOptions>,
) -> ShotAudioParams {
    let ammo_type_id = burst_opts
        .and_then(|b| b.ammo_type_id.as_deref())
        .unwrap_or("buckshot");
    let ball = compute_ballistics(weapon, ammo_mode, Some(ammo_type_id), None);
    let supp = compute_suppression_metrics(
        weapon,
        suppressor_mode,
        wipe_integrity,
        wipe_wet_mode,
        wet_fluid,
        ball.ammo_type_id.as_deref(),
    );
    let effective_gas = weapon.gas_pressure * ball.gas_mult;
    let is_suppressed = supp.mode != SuppressorMode::None;
    let base_tail = if is_suppressed {
        (weapon.tail_dur * (0.34 + 0.22 * (supp.blast_atten / 0.24))).max(0.065)
    } else {
        weapon.tail_dur
    };
    let acoustic_rpm = burst_opts
        .and_then(|b| b.acoustic_rpm)
        .filter(|r| r.is_finite() && *r > 0.0)
        .unwrap_or(effective_rpm);
    let scale = compute_rate_scaling(acoustic_rpm, base_tail);
    let ts = if time_scale.is_finite() && time_scale != 0.0 {
        time_scale.max(0.002)
    } else {
        1.0
    };
    let pitch_factor = if ts >= 1.0 {
        1.0
    } else {
        (1.0 - 0.14 * (1.0 / ts).log10()).max(0.55)
    };

    let sub_charge_factor = if ball.is_supersonic {
        1.0
    } else if weapon.can_style == CanStyle::Pistol
        || weapon.can_style == CanStyle::Smg
        || weapon.can_style == CanStyle::Welrod
    {
        0.88
    } else if weapon.is_shotgun {
        0.84
    } else {
        0.74
    };

    let o2 = if can_oxygen.is_finite() {
        can_oxygen.clamp(0.0, 1.0)
    } else {
        0.0
    };
    let effective_o2 = o2 * (1.0 - supp.frp_quench);
    let wipe_seal = if supp.mode == SuppressorMode::BafflesWipes {
        clamp_wipe_integrity(wipe_integrity) / 100.0
    } else {
        0.0
    };
    let frp_mode_scale = if supp.mode == SuppressorMode::BafflesWipes {
        1.08 - 0.43 * wipe_seal
    } else {
        1.0
    };
    let frp_boost = if is_suppressed {
        1.0 + 0.55 * effective_o2 * frp_mode_scale
    } else {
        1.0
    };

    let mach_excess = if ball.is_supersonic {
        ((ball.mach - 1.0) / 1.4).min(1.0)
    } else {
        0.0
    };
    let mach_strength = if ball.is_supersonic {
        0.48 + 0.52 * mach_excess
    } else {
        0.0
    };
    let n_wave_peak = if ball.is_supersonic {
        (0.78 * mach_strength * scale.crack_scale).max(0.01)
    } else {
        0.0
    };
    let air_rip_peak = if ball.is_supersonic {
        (0.52 * mach_strength * scale.crack_scale).max(0.01)
    } else {
        0.0
    };
    let air_rip_dur = if ball.is_supersonic {
        ((0.048 + 0.032 * mach_excess) * (0.45 + 0.55 * scale.tail_scale)).max(0.022)
    } else {
        0.0
    };
    let crack_delay = if is_suppressed { 0.011 } else { 0.002 };

    let wipe_leak = 1.0 - clamp_wipe_integrity(wipe_integrity) / 100.0;
    let wet_damp = 1.0 - 0.34 * supp.wet_frac;
    let supp_snap_base = if supp.mode == SuppressorMode::Baffles {
        0.30
    } else if weapon.can_style == CanStyle::Welrod {
        0.11 + 0.25 * wipe_leak
    } else {
        0.15 + 0.22 * wipe_leak
    };
    let muzzle_snap_peak = if is_suppressed {
        (supp_snap_base
            * frp_boost
            * wet_damp
            * (effective_gas * sub_charge_factor).powf(0.72).min(1.1)
            * scale.crack_scale)
            .max(0.012)
    } else {
        (0.82
            * (effective_gas * sub_charge_factor).powf(0.72).min(1.15)
            * scale.crack_scale)
            .max(0.02)
    };
    let muzzle_snap_start_hz = (if is_suppressed {
        (if supp.mode == SuppressorMode::Baffles {
            2300.0
        } else {
            1650.0 + 950.0 * wipe_leak
        }) * frp_boost
    } else {
        6200.0
    }) * pitch_factor;
    let muzzle_snap_end_hz = (if is_suppressed { 340.0 } else { 480.0 }) * pitch_factor;
    let muzzle_snap_dur =
        ((if is_suppressed { 0.026 } else { 0.044 }) * (0.55 + 0.45 * scale.tail_scale)).max(0.018);

    let blast_factor = supp.blast_atten * effective_gas * sub_charge_factor * frp_boost;
    let thump_peak = (0.68 * blast_factor * scale.body_scale_gain).max(0.004);
    let thump_dur = ((if is_suppressed {
        0.026
    } else if weapon.is_shotgun {
        0.095
    } else {
        0.064
    }) * scale.body_scale)
        .max(0.016);
    let tail_peak = (0.74 * blast_factor.min(1.15) * scale.body_scale_gain).max(0.004);
    let tail_dur = scale.effective_tail.max(0.030);
    let tail_start_hz = (if is_suppressed {
        520.0 + 420.0 * (supp.blast_atten / 0.24)
    } else {
        2400.0
    }) * pitch_factor;
    let tail_end_hz = (if is_suppressed { 140.0 } else { 185.0 }) * pitch_factor;

    let bleed_peak = if is_suppressed {
        (0.24 * (0.50 + 0.50 * (supp.gas_escape / 0.28)) * frp_boost * scale.body_scale_gain)
            .max(0.008)
    } else {
        0.0
    };
    let bleed_dur = if is_suppressed {
        0.028 + 0.022 * (supp.gas_escape / 0.28)
    } else {
        0.0
    };
    let wet_steam_peak = if supp.wet_frac > 0.05 {
        (0.11 * supp.wet_frac * scale.body_scale_gain).max(0.01)
    } else {
        0.0
    };
    let wet_steam_dur = 0.048;

    let is_hyper = burst_opts.map(|b| b.is_hyperburst).unwrap_or(false);
    let is_final_hyper = is_hyper
        && burst_opts
            .map(|b| b.burst_total > 1 && b.burst_step >= b.burst_total)
            .unwrap_or(false);
    let eff_mech_scale = if is_hyper {
        scale.mech_scale.max(0.96)
    } else {
        scale.mech_scale
    };
    let eff_mech_crack = if is_hyper {
        scale.crack_scale.max(0.82)
    } else {
        scale.crack_scale
    };
    let has_auto_mech =
        !weapon.is_rotary && !weapon.is_flintlock && !weapon.is_bolt_action && !weapon.is_revolver;
    let mech_rear_peak = if weapon.is_bolt_action {
        if scale.mech_scale > 0.05 {
            (0.075 * scale.mech_scale * scale.crack_scale).max(0.005)
        } else {
            0.0
        }
    } else if weapon.is_revolver {
        if scale.mech_scale > 0.05 {
            (0.065 * scale.mech_scale * scale.crack_scale).max(0.005)
        } else {
            0.0
        }
    } else if has_auto_mech && eff_mech_scale > 0.05 {
        let base_m = if is_suppressed {
            if is_hyper {
                0.44
            } else {
                0.42
            }
        } else if is_hyper {
            0.28
        } else {
            0.20
        };
        (base_m
            * (if is_final_hyper { 1.12 } else { 1.0 })
            * eff_mech_scale
            * eff_mech_crack)
            .max(0.006)
    } else {
        0.0
    };
    let mech_fwd_peak =
        if has_auto_mech && (is_hyper || acoustic_rpm <= 1050.0) && eff_mech_scale > 0.05 {
            mech_rear_peak * (if is_final_hyper { 0.85 } else { 0.75 })
        } else {
            0.0
        };
    let bolt_cycle_peak = if weapon.has_manual_bolt_sound && effective_rpm <= 120.0 {
        (0.22 * scale.crack_scale).max(0.015)
    } else {
        0.0
    };
    let garand_ping_peak = if weapon.has_garand_ping && effective_rpm <= 600.0 {
        (0.11 * scale.crack_scale).max(0.02)
    } else {
        0.0
    };

    let ignition_delay: f64 = if weapon.is_flintlock {
        if effective_rpm > 900.0 {
            0.006
        } else {
            0.022
        }
    } else {
        0.0
    };
    let pan_spark_peak = if weapon.is_flintlock {
        (0.24 * scale.crack_scale).max(0.02)
    } else {
        0.0
    };
    let pan_fizz_peak = if weapon.is_flintlock {
        (0.19 * scale.crack_scale).max(0.015)
    } else {
        0.0
    };
    let pan_dur = if weapon.is_flintlock {
        (ignition_delay + 0.006).max(0.008)
    } else {
        0.0
    };

    ShotAudioParams {
        supp,
        ball,
        scale,
        acoustic_rpm,
        pitch_factor,
        sub_charge_factor,
        frp_boost,
        n_wave_peak,
        air_rip_peak,
        air_rip_dur,
        crack_delay,
        muzzle_snap_peak,
        muzzle_snap_start_hz,
        muzzle_snap_end_hz,
        muzzle_snap_dur,
        thump_peak,
        thump_dur,
        tail_peak,
        tail_dur,
        tail_start_hz,
        tail_end_hz,
        bleed_peak,
        bleed_dur,
        wet_steam_peak,
        wet_steam_dur,
        mech_rear_peak,
        mech_fwd_peak,
        bolt_cycle_peak,
        garand_ping_peak,
        ignition_delay,
        pan_spark_peak,
        pan_fizz_peak,
        pan_dur,
    }
}

pub fn compute_next_ready_time(now: f64, last_shot_time: f64, eff_rpm: f64) -> f64 {
    let dt = 60.0 / eff_rpm.max(0.1);
    let min_start = now + 0.004;
    if !last_shot_time.is_finite() {
        return min_start;
    }
    min_start.max(last_shot_time + dt)
}

pub fn compute_cycle_readiness(
    sim_clock_sec: f64,
    next_ready_sim_sec: Option<f64>,
    time_scale: f64,
    now_real: f64,
) -> CycleReadiness {
    let ts = if time_scale.is_finite() && time_scale != 0.0 {
        time_scale.max(0.0005)
    } else {
        1.0
    };
    let rem_sim = match next_ready_sim_sec {
        Some(nr) if nr.is_finite() => (nr - sim_clock_sec).max(0.0),
        _ => 0.0,
    };
    let rem_real = rem_sim / ts;
    CycleReadiness {
        ready: rem_sim <= 1e-6,
        rem_sim,
        rem_real,
        next_real_time: now_real + rem_real.max(0.004),
    }
}

pub fn compute_burst_step_rpm(weapon: &WeaponSpec, base_rpm: f64) -> f64 {
    let Some(burst_rpm) = weapon.burst_rpm.filter(|r| r.is_finite() && *r > 0.0) else {
        return clamp_rpm(base_rpm);
    };
    let base_def = weapon.default_rpm.max(1.0);
    let scaled = (burst_rpm * (clamp_rpm(base_rpm) / base_def)).round();
    clamp_rpm(scaled)
}

pub fn resolve_active_cycle(
    sim_clock_sec: f64,
    cycle_events: &[CycleEvent],
    fallback_last_sim: Option<f64>,
    fallback_dur_sim: Option<f64>,
    fallback_next_ready_sim: Option<f64>,
) -> ActiveCycleKinematics {
    let inactive = ActiveCycleKinematics {
        active: false,
        prog: 0.0,
        start_sim_sec: None,
        dur_sim: 0.0,
        end_sim_sec: None,
        burst_step: 0,
        burst_total: 0,
        is_hyperburst: false,
        is_rechamber: false,
        rechamber_label: String::new(),
        prev_ammo: None,
        next_ammo: None,
        active_rpm: 0.0,
        stroke: None,
    };
    if !cycle_events.is_empty() {
        for ev in cycle_events.iter().rev() {
            if ev.start_sim_sec <= sim_clock_sec {
                if sim_clock_sec < ev.end_sim_sec && ev.dur_sim > 0.0 {
                    let prog = ((sim_clock_sec - ev.start_sim_sec) / ev.dur_sim).clamp(0.0, 1.0);
                    let active = (if ev.burst_step > 1 || ev.is_rechamber {
                        prog >= 0.0
                    } else {
                        prog > 0.0
                    }) && prog < 0.999;
                    return ActiveCycleKinematics {
                        active,
                        prog,
                        start_sim_sec: Some(ev.start_sim_sec),
                        dur_sim: ev.dur_sim,
                        end_sim_sec: Some(ev.end_sim_sec),
                        burst_step: ev.burst_step,
                        burst_total: ev.burst_total,
                        is_hyperburst: ev.is_hyperburst,
                        is_rechamber: ev.is_rechamber,
                        rechamber_label: ev.rechamber_label.clone(),
                        prev_ammo: ev.prev_ammo.clone(),
                        next_ammo: ev.next_ammo.clone(),
                        active_rpm: ev.active_rpm,
                        stroke: None,
                    };
                }
                return inactive;
            }
        }
        return inactive;
    }

    if let (Some(last), Some(next_ready)) = (fallback_last_sim, fallback_next_ready_sim)
        && last.is_finite()
        && next_ready.is_finite()
        && next_ready > sim_clock_sec
        && sim_clock_sec >= last
    {
            let dur = fallback_dur_sim
                .filter(|d| *d > 0.0)
                .unwrap_or(next_ready - last)
                .max(0.001);
            let prog = ((sim_clock_sec - last) / dur).clamp(0.0, 1.0);
            return ActiveCycleKinematics {
                active: prog > 0.0 && prog < 0.999,
                prog,
                start_sim_sec: Some(last),
                dur_sim: dur,
                end_sim_sec: Some(next_ready),
                burst_step: 0,
                burst_total: 0,
                is_hyperburst: false,
                is_rechamber: false,
                rechamber_label: String::new(),
                prev_ammo: None,
                next_ammo: None,
                active_rpm: 0.0,
                stroke: None,
            };
    }
    inactive
}

pub fn compute_floating_carriage_frac(kin: &ActiveCycleKinematics) -> f64 {
    if !kin.active {
        return 0.0;
    }
    if kin.is_hyperburst && kin.burst_total > 1 && kin.burst_step >= 1 {
        let total = kin.burst_total as f64;
        let step = kin.burst_step.min(kin.burst_total) as f64;
        let p = kin.prog.clamp(0.0, 1.0);
        let base = (step - 1.0) / total;
        if kin.burst_step < kin.burst_total {
            let next = step / total;
            let ramp = if p < 0.12 {
                (p / 0.12) * 0.15
            } else {
                0.15 + 0.85 * (((p - 0.12) / 0.88).min(1.0) * (std::f64::consts::PI * 0.5)).sin()
            };
            return base + (next - base) * ramp;
        }
        if p < 0.28 {
            return base + (1.0 - base) * ((p / 0.28) * (std::f64::consts::PI * 0.5)).sin();
        }
        if p < 0.36 {
            return 1.0;
        }
        if p < 0.94 {
            return (((p - 0.36) / 0.58) * (std::f64::consts::PI * 0.5)).cos();
        }
        return 0.0;
    }
    kin.stroke.unwrap_or(0.0).clamp(0.0, 1.0)
}

pub fn transform_muzzle_point(
    x: f64,
    y: f64,
    pivot_x: f64,
    pivot_y: f64,
    recoil_x: f64,
    climb_angle: f64,
) -> Point2D {
    let dx = x - pivot_x;
    let dy = y - pivot_y;
    let ang = -climb_angle;
    let cos_a = ang.cos();
    let sin_a = ang.sin();
    Point2D {
        x: pivot_x + recoil_x + dx * cos_a - dy * sin_a,
        y: pivot_y + dx * sin_a + dy * cos_a,
    }
}

pub fn build_soft_limiter_curve() -> Vec<f32> {
    let mut curve = vec![0.0f32; LIMITER_CURVE_SIZE];
    let mid = (LIMITER_CURVE_SIZE - 1) / 2;
    let ceiling = LIMITER_CEILING;
    for (i, slot) in curve.iter_mut().enumerate() {
        if i == mid {
            *slot = 0.0;
        } else {
            let u = (2.0 * (i as f64)) / ((LIMITER_CURVE_SIZE - 1) as f64) - 1.0;
            let x = u * DRIVE_HEADROOM;
            *slot = (ceiling * (x / ceiling).tanh()) as f32;
        }
    }
    curve
}
