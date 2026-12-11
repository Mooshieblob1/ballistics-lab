pub mod fluid;
pub mod physics;
pub mod types;
pub mod weapons;

pub use fluid::FluidSim;

#[cfg(test)]
mod tests;

use serde::{Deserialize, Serialize};
use serde::de::value::{Error as DeError, StrDeserializer};
use serde::de::IntoDeserializer;
use wasm_bindgen::prelude::*;

use crate::types::{
    ActiveCycleKinematics, AmmoMode, BurstOptions, CycleEvent, SuppressorMode, WeaponId,
    WipeWetMode,
};

fn to_js_value<T: Serialize>(value: &T) -> Result<JsValue, JsValue> {
    let serializer = serde_wasm_bindgen::Serializer::new().serialize_maps_as_objects(true);
    value
        .serialize(&serializer)
        .map_err(|err| JsValue::from_str(&err.to_string()))
}

fn from_js_value<T: for<'de> Deserialize<'de>>(val: JsValue) -> Result<T, JsValue> {
    serde_wasm_bindgen::from_value(val).map_err(|err| JsValue::from_str(&err.to_string()))
}

fn parse_str_enum<T: for<'de> Deserialize<'de>>(raw: &str) -> Result<T, JsValue> {
    let de: StrDeserializer<'_, DeError> = raw.into_deserializer();
    T::deserialize(de).map_err(|err| JsValue::from_str(&err.to_string()))
}

#[wasm_bindgen]
pub fn get_weapon_catalog() -> Result<JsValue, JsValue> {
    to_js_value(weapons::catalog())
}

#[wasm_bindgen]
pub fn get_sim_constants() -> Result<JsValue, JsValue> {
    to_js_value(&physics::sim_constants())
}

#[wasm_bindgen]
pub fn clamp_rpm(val: f64) -> f64 {
    physics::clamp_rpm(val)
}

#[wasm_bindgen]
pub fn clamp_volume(val: f64) -> f64 {
    physics::clamp_volume(val)
}

#[wasm_bindgen]
pub fn clamp_wipe_integrity(val: f64) -> f64 {
    physics::clamp_wipe_integrity(val)
}

#[wasm_bindgen]
pub fn slider_to_rpm(slider_val: f64) -> f64 {
    physics::slider_to_rpm(slider_val)
}

#[wasm_bindgen]
pub fn rpm_to_slider(rpm: f64) -> f64 {
    physics::rpm_to_slider(rpm)
}

#[wasm_bindgen]
pub fn get_gun_scale_for_range(range_meters: u32, canvas_width: f64) -> f64 {
    physics::get_gun_scale_for_range(range_meters, canvas_width)
}

#[wasm_bindgen]
pub fn is_wipe_incompatible_ammo(
    weapon_id: &str,
    ammo_id: Option<String>,
) -> Result<bool, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let weapon = weapons::get_weapon(wid);
    Ok(physics::resolve_ammo_type(weapon, ammo_id.as_deref())
        .map(physics::is_wipe_incompatible_ammo)
        .unwrap_or(false))
}

#[wasm_bindgen]
pub fn resolve_suppressor_mode(
    weapon_id: &str,
    requested_mode: &str,
    ammo_id: Option<String>,
) -> Result<String, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let req: SuppressorMode = parse_str_enum(requested_mode).unwrap_or(SuppressorMode::None);
    let weapon = weapons::get_weapon(wid);
    let resolved = physics::resolve_suppressor_mode(weapon, req, ammo_id.as_deref());
    serde_json::to_string(&resolved)
        .map(|s| s.trim_matches('"').to_string())
        .map_err(|err| JsValue::from_str(&err.to_string()))
}

#[wasm_bindgen]
pub fn is_inherently_subsonic(weapon_id: &str, ammo_id: Option<String>) -> Result<bool, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let weapon = weapons::get_weapon(wid);
    Ok(physics::is_inherently_subsonic(weapon, ammo_id.as_deref()))
}

#[wasm_bindgen]
pub fn resolve_ammo_mode(
    weapon_id: &str,
    requested_mode: &str,
    ammo_id: Option<String>,
) -> Result<String, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let req: AmmoMode = parse_str_enum(requested_mode).unwrap_or(AmmoMode::Super);
    let weapon = weapons::get_weapon(wid);
    let resolved = physics::resolve_ammo_mode(weapon, req, ammo_id.as_deref());
    serde_json::to_string(&resolved)
        .map(|s| s.trim_matches('"').to_string())
        .map_err(|err| JsValue::from_str(&err.to_string()))
}

#[wasm_bindgen]
pub fn compute_suppression_metrics(
    weapon_id: &str,
    requested_mode: &str,
    wipe_integrity: f64,
    wipe_wet_mode: &str,
    wet_fluid: Option<f64>,
    ammo_id: Option<String>,
) -> Result<JsValue, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let req: SuppressorMode = parse_str_enum(requested_mode).unwrap_or(SuppressorMode::None);
    let wet: WipeWetMode = parse_str_enum(wipe_wet_mode).unwrap_or(WipeWetMode::Dry);
    let weapon = weapons::get_weapon(wid);
    let metrics = physics::compute_suppression_metrics(
        weapon,
        req,
        wipe_integrity,
        wet,
        wet_fluid,
        ammo_id.as_deref(),
    );
    to_js_value(&metrics)
}

#[wasm_bindgen]
pub fn deplete_wet_fluid(current_fluid: f64, is_supersonic: bool) -> f64 {
    physics::deplete_wet_fluid(current_fluid, is_supersonic)
}

#[wasm_bindgen]
pub fn compute_wipe_wear_per_shot(
    weapon_id: &str,
    ammo_mode: &str,
    ammo_id: Option<String>,
    suppressor_mode: &str,
    wipe_integrity: f64,
    wipe_wet_mode: &str,
    wet_fluid: Option<f64>,
) -> Result<f64, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let am: AmmoMode = parse_str_enum(ammo_mode).unwrap_or(AmmoMode::Super);
    let sm: SuppressorMode = parse_str_enum(suppressor_mode).unwrap_or(SuppressorMode::None);
    let wm: WipeWetMode = parse_str_enum(wipe_wet_mode).unwrap_or(WipeWetMode::Dry);
    let weapon = weapons::get_weapon(wid);
    let ball = physics::compute_ballistics(weapon, am, ammo_id.as_deref(), Some(50));
    let supp = physics::compute_suppression_metrics(
        weapon,
        sm,
        wipe_integrity,
        wm,
        wet_fluid,
        ammo_id.as_deref(),
    );
    Ok(physics::compute_wipe_wear_per_shot(weapon, &ball, &supp))
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn erode_wipe_integrity(
    current_integrity: f64,
    weapon_id: &str,
    ammo_mode: &str,
    ammo_id: Option<String>,
    suppressor_mode: &str,
    wipe_wet_mode: &str,
    wet_fluid: Option<f64>,
) -> Result<f64, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let am: AmmoMode = parse_str_enum(ammo_mode).unwrap_or(AmmoMode::Super);
    let sm: SuppressorMode = parse_str_enum(suppressor_mode).unwrap_or(SuppressorMode::None);
    let wm: WipeWetMode = parse_str_enum(wipe_wet_mode).unwrap_or(WipeWetMode::Dry);
    let weapon = weapons::get_weapon(wid);
    let ball = physics::compute_ballistics(weapon, am, ammo_id.as_deref(), Some(50));
    let supp = physics::compute_suppression_metrics(
        weapon,
        sm,
        current_integrity,
        wm,
        wet_fluid,
        ammo_id.as_deref(),
    );
    Ok(physics::erode_wipe_integrity(
        current_integrity,
        weapon,
        &ball,
        &supp,
    ))
}

#[wasm_bindgen]
pub fn compute_ballistics(
    weapon_id: &str,
    ammo_mode: &str,
    ammo_type_or_payload: Option<String>,
    range_meters: Option<u32>,
) -> Result<JsValue, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let am: AmmoMode = parse_str_enum(ammo_mode).unwrap_or(AmmoMode::Super);
    let weapon = weapons::get_weapon(wid);
    let sol = physics::compute_ballistics(
        weapon,
        am,
        ammo_type_or_payload.as_deref(),
        range_meters,
    );
    to_js_value(&sol)
}

#[wasm_bindgen]
pub fn compute_rate_scaling(effective_rpm: f64, base_tail_dur: f64) -> Result<JsValue, JsValue> {
    to_js_value(&physics::compute_rate_scaling(effective_rpm, base_tail_dur))
}

#[wasm_bindgen]
pub fn compute_acoustic_rpm(
    gap_real: f64,
    nominal_eff_rpm: f64,
    shot_streak: u32,
    is_single_click: bool,
) -> f64 {
    physics::compute_acoustic_rpm(gap_real, nominal_eff_rpm, shot_streak, is_single_click)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn compute_shot_audio_params(
    weapon_id: &str,
    suppressor_mode: &str,
    wipe_integrity: f64,
    ammo_mode: &str,
    effective_rpm: f64,
    time_scale: f64,
    can_oxygen: f64,
    wipe_wet_mode: &str,
    wet_fluid: Option<f64>,
    burst_opts: JsValue,
) -> Result<JsValue, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let sm: SuppressorMode = parse_str_enum(suppressor_mode).unwrap_or(SuppressorMode::None);
    let am: AmmoMode = parse_str_enum(ammo_mode).unwrap_or(AmmoMode::Super);
    let wm: WipeWetMode = parse_str_enum(wipe_wet_mode).unwrap_or(WipeWetMode::Dry);
    let parsed_burst: Option<BurstOptions> = if burst_opts.is_null() || burst_opts.is_undefined() {
        None
    } else {
        Some(from_js_value(burst_opts)?)
    };
    let weapon = weapons::get_weapon(wid);
    let params = physics::compute_shot_audio_params(
        weapon,
        sm,
        wipe_integrity,
        am,
        effective_rpm,
        time_scale,
        can_oxygen,
        wm,
        wet_fluid,
        parsed_burst.as_ref(),
    );
    to_js_value(&params)
}

#[wasm_bindgen]
pub fn compute_next_ready_time(now: f64, last_shot_time: f64, eff_rpm: f64) -> f64 {
    physics::compute_next_ready_time(now, last_shot_time, eff_rpm)
}

#[wasm_bindgen]
pub fn compute_cycle_readiness(
    sim_clock_sec: f64,
    next_ready_sim_sec: f64,
    time_scale: f64,
    now_real: f64,
) -> Result<JsValue, JsValue> {
    let next_opt = Some(next_ready_sim_sec).filter(|v| v.is_finite());
    to_js_value(&physics::compute_cycle_readiness(
        sim_clock_sec,
        next_opt,
        time_scale,
        now_real,
    ))
}

#[wasm_bindgen]
pub fn compute_burst_step_rpm(weapon_id: &str, base_rpm: f64) -> Result<f64, JsValue> {
    let wid: WeaponId = parse_str_enum(weapon_id)?;
    let weapon = weapons::get_weapon(wid);
    Ok(physics::compute_burst_step_rpm(weapon, base_rpm))
}

#[wasm_bindgen]
pub fn resolve_active_cycle(
    sim_clock_sec: f64,
    cycle_events: JsValue,
    fallback_last_sim: f64,
    fallback_dur_sim: f64,
    fallback_next_ready_sim: f64,
) -> Result<JsValue, JsValue> {
    let events: Vec<CycleEvent> = if cycle_events.is_null() || cycle_events.is_undefined() {
        Vec::new()
    } else {
        from_js_value(cycle_events)?
    };
    let res = physics::resolve_active_cycle(
        sim_clock_sec,
        &events,
        Some(fallback_last_sim).filter(|v| v.is_finite()),
        Some(fallback_dur_sim).filter(|v| v.is_finite()),
        Some(fallback_next_ready_sim).filter(|v| v.is_finite()),
    );
    to_js_value(&res)
}

#[wasm_bindgen]
pub fn compute_floating_carriage_frac(kinematics: JsValue) -> Result<f64, JsValue> {
    if kinematics.is_null() || kinematics.is_undefined() {
        return Ok(0.0);
    }
    let kin: ActiveCycleKinematics = from_js_value(kinematics)?;
    Ok(physics::compute_floating_carriage_frac(&kin))
}

#[wasm_bindgen]
pub fn transform_muzzle_point(
    x: f64,
    y: f64,
    pivot_x: f64,
    pivot_y: f64,
    recoil_x: f64,
    climb_angle: f64,
) -> Result<JsValue, JsValue> {
    to_js_value(&physics::transform_muzzle_point(
        x,
        y,
        pivot_x,
        pivot_y,
        recoil_x,
        climb_angle,
    ))
}

#[wasm_bindgen]
pub fn build_soft_limiter_curve() -> Vec<f32> {
    physics::build_soft_limiter_curve()
}
