use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum WeaponId {
    Flintlock,
    Sharps,
    Win1894,
    Luger,
    G19,
    M1911,
    Mp5,
    Vector,
    M4a1,
    Ak47,
    BenelliM4,
    Aa12,
    Mg42,
    M134,
    G3,
    Famas,
    Welrod,
    Kar98k,
    LeeEnfield,
    K31,
    Maxim,
    BrowningM2,
    M249,
    Pkm,
    Ppk,
    RugerMk4,
    SwM29,
    NagantM1895,
    ThompsonM1a1,
    Mp40,
    Uzi,
    P90,
    RemModel8,
    JohnsonM1941,
    M1Garand,
    G11,
    An94,
    Auto5,
    Chauchat,
    Mg34,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ActionType {
    MuzzleLoader,
    FallingBlock,
    LeverAction,
    ToggleLock,
    ShortRecoilTilt,
    RollerDelayed,
    SuperV,
    DirectImpingement,
    LongStrokePiston,
    GasShotgun,
    RollerLockedRecoil,
    RotaryDelinker,
    LeverDelayed,
    BoltActionPistol,
    TurnBoltMauser,
    TurnBoltRearLug,
    StraightPullBolt,
    MaximToggleRecoil,
    BrowningShortRecoil,
    OpenBoltPistonMg,
    PkmTwoStageFeed,
    SimpleBlowbackPistol,
    TubularBlowbackPistol,
    RevolverDa,
    RevolverGasSeal,
    OpenBoltBlowback,
    TelescopingOpenBolt,
    StraightBlowbackP90,
    LongRecoilRifle,
    ShortRecoilRotaryMag,
    GarandEnblocPiston,
    RotaryCaseless,
    PulleyHyperburst,
    LongRecoilShotgun,
    ShortRecoilRotaryMg,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum CanStyle {
    None,
    Rifle,
    Pistol,
    Smg,
    Pbs1,
    Shotgun,
    Welrod,
    Heavy50,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum EjectStyle {
    None,
    Brass762,
    Brass9,
    Brass45,
    Brass556,
    Hull12,
    Shell12,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum SuppressorMode {
    None,
    Baffles,
    BafflesWipes,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum WipeWetMode {
    Dry,
    Wet,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum FluidBoundaryMode {
    Open,
    Box,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum AmmoMode {
    Super,
    Sub,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum BulletProfile {
    FmjRn,
    Fn,
    Spitzer,
    SoftPoint,
    MatchOtm,
    Ap,
    Tracer,
    Wadcutter,
    Jhp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum PayloadKind {
    Bullet,
    Buckshot,
    Slug,
    Birdshot,
    Flechette,
    Ball,
    BuckAndBall,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum CaseStyle {
    Brass,
    Nickel,
    Steel,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct BallisticLoadSpec {
    pub vel: f64,
    pub mass_g: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct AmmoTypeSpec {
    pub id: String,
    pub name: String,
    pub short_label: String,
    pub profile: BulletProfile,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub payload_kind: Option<PayloadKind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub case_style: Option<CaseStyle>,
    #[serde(default, rename = "super", skip_serializing_if = "Option::is_none")]
    #[ts(rename = "super", optional)]
    pub super_spec: Option<BallisticLoadSpec>,
    #[serde(default, rename = "sub", skip_serializing_if = "Option::is_none")]
    #[ts(rename = "sub", optional)]
    pub sub_spec: Option<BallisticLoadSpec>,
    #[serde(default)]
    pub lead_nose: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub tip_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub tip_band: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub k_drag_mult: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub k_drag: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub vel_delta_super: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub vel_delta_sub: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub mass_super: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub mass_sub: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub gas_mult: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub recoil_mult: Option<f64>,
    #[serde(default)]
    pub subsonic_only: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub subsonic_reason: Option<String>,
    #[serde(default)]
    pub is_tracer: bool,
    #[serde(default)]
    pub no_wipes: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub hull_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub hull_light: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub caliber_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub case_len_scale: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct AmmoVisualSpec {
    pub profile: BulletProfile,
    pub case_style: CaseStyle,
    pub case_len_scale: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub tip_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub tip_band: Option<String>,
    pub lead_nose: bool,
    pub hull_color: String,
    pub hull_light: String,
    pub payload_kind: PayloadKind,
    pub is_tracer: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct WeaponSpec {
    pub id: WeaponId,
    pub name: String,
    pub caliber: String,
    pub action_type: ActionType,
    pub action_label: String,
    pub default_rpm: f64,
    #[serde(rename = "super")]
    #[ts(rename = "super")]
    pub super_spec: BallisticLoadSpec,
    #[serde(rename = "sub")]
    #[ts(rename = "sub")]
    pub sub_spec: BallisticLoadSpec,
    #[serde(default)]
    pub can_suppress: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub no_suppress_reason: Option<String>,
    #[serde(default)]
    pub allow_wipes: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub no_wipes_reason: Option<String>,
    #[serde(default)]
    pub integral_suppressor: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub integral_reason: Option<String>,
    #[serde(default)]
    pub subsonic_only: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub subsonic_reason: Option<String>,
    #[serde(default)]
    pub is_shotgun: bool,
    #[serde(default)]
    pub is_rotary: bool,
    #[serde(default)]
    pub is_flintlock: bool,
    #[serde(default)]
    pub is_black_powder: bool,
    #[serde(default)]
    pub is_bolt_action: bool,
    #[serde(default)]
    pub has_manual_bolt_sound: bool,
    #[serde(default)]
    pub has_water_jacket: bool,
    #[serde(default)]
    pub is_belt_fed: bool,
    #[serde(default)]
    pub is_revolver: bool,
    #[serde(default)]
    pub has_cylinder_gap: bool,
    #[serde(default)]
    pub eject_down: bool,
    #[serde(default)]
    pub has_garand_ping: bool,
    #[serde(default)]
    pub is_caseless: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub burst_rpm: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub burst_count: Option<u32>,
    pub gas_pressure: f64,
    #[serde(default)]
    pub has_brake: bool,
    pub eject_style: EjectStyle,
    pub can_style: CanStyle,
    pub recoil_impulse: f64,
    pub climb_impulse: f64,
    pub k_drag: f64,
    pub thump_base_hz: f64,
    pub tail_dur: f64,
    pub caliber_mm: f64,
    pub default_bullet_profile: BulletProfile,
    #[serde(default)]
    pub ammo_types: Vec<AmmoTypeSpec>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct WeaponGroupSpec {
    pub label: String,
    pub ids: Vec<WeaponId>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct WeaponCatalog {
    pub weapons: BTreeMap<WeaponId, WeaponSpec>,
    pub groups: Vec<WeaponGroupSpec>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SuppressionMetrics {
    pub mode: SuppressorMode,
    pub blast_atten: f64,
    pub db_reduction: u32,
    pub gas_escape: f64,
    pub wipe_yaw_boost: f64,
    pub wet_frac: f64,
    pub frp_quench: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct DropSolution {
    pub drop_m: f64,
    pub final_vel_ms: f64,
    pub flight_time_sec: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct BallisticsSolution {
    pub ammo_mode: AmmoMode,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub ammo_type: Option<AmmoTypeSpec>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub ammo_type_id: Option<String>,
    pub caliber_label: String,
    pub bullet_profile: BulletProfile,
    pub bullet_profile_label: String,
    pub payload_kind: PayloadKind,
    pub gas_mult: f64,
    pub recoil_mult: f64,
    pub is_tracer: bool,
    pub visual: AmmoVisualSpec,
    pub vel_ms: f64,
    pub mass_g: f64,
    pub k_drag: f64,
    pub mach: f64,
    pub is_supersonic: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub mach_angle_rad: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub mach_angle_deg: Option<f64>,
    pub energy_j: f64,
    pub drop_at_range_m: f64,
    pub final_vel_ms: f64,
    pub flight_time_sec: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct RateScaling {
    pub dt: f64,
    pub rate_norm: f64,
    pub tail_scale: f64,
    pub body_scale: f64,
    pub effective_tail: f64,
    pub overlap: f64,
    pub crack_scale: f64,
    pub body_scale_gain: f64,
    pub mech_scale: f64,
    pub low_mud_db: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct BurstOptions {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub ammo_type_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub acoustic_rpm: Option<f64>,
    #[serde(default)]
    pub is_hyperburst: bool,
    #[serde(default)]
    pub burst_step: u32,
    #[serde(default)]
    pub burst_total: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ShotAudioParams {
    pub supp: SuppressionMetrics,
    pub ball: BallisticsSolution,
    pub scale: RateScaling,
    pub acoustic_rpm: f64,
    pub pitch_factor: f64,
    pub sub_charge_factor: f64,
    pub frp_boost: f64,
    pub n_wave_peak: f64,
    pub air_rip_peak: f64,
    pub air_rip_dur: f64,
    pub crack_delay: f64,
    pub muzzle_snap_peak: f64,
    pub muzzle_snap_start_hz: f64,
    pub muzzle_snap_end_hz: f64,
    pub muzzle_snap_dur: f64,
    pub thump_peak: f64,
    pub thump_dur: f64,
    pub tail_peak: f64,
    pub tail_dur: f64,
    pub tail_start_hz: f64,
    pub tail_end_hz: f64,
    pub bleed_peak: f64,
    pub bleed_dur: f64,
    pub wet_steam_peak: f64,
    pub wet_steam_dur: f64,
    pub mech_rear_peak: f64,
    pub mech_fwd_peak: f64,
    pub bolt_cycle_peak: f64,
    pub garand_ping_peak: f64,
    pub ignition_delay: f64,
    pub pan_spark_peak: f64,
    pub pan_fizz_peak: f64,
    pub pan_dur: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CycleEvent {
    pub start_sim_sec: f64,
    pub dur_sim: f64,
    pub end_sim_sec: f64,
    #[serde(default)]
    pub burst_step: u32,
    #[serde(default)]
    pub burst_total: u32,
    #[serde(default)]
    pub is_hyperburst: bool,
    #[serde(default)]
    pub is_rechamber: bool,
    #[serde(default)]
    pub rechamber_label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub prev_ammo: Option<AmmoVisualSpec>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub next_ammo: Option<AmmoVisualSpec>,
    #[serde(default)]
    pub active_rpm: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CycleReadiness {
    pub ready: bool,
    pub rem_sim: f64,
    pub rem_real: f64,
    pub next_real_time: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ActiveCycleKinematics {
    pub active: bool,
    pub prog: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub start_sim_sec: Option<f64>,
    pub dur_sim: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub end_sim_sec: Option<f64>,
    pub burst_step: u32,
    pub burst_total: u32,
    pub is_hyperburst: bool,
    pub is_rechamber: bool,
    pub rechamber_label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub prev_ammo: Option<AmmoVisualSpec>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub next_ammo: Option<AmmoVisualSpec>,
    pub active_rpm: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub stroke: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Point2D {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SimConstants {
    pub min_rpm: f64,
    pub max_rpm: f64,
    pub speed_of_sound: f64,
    pub gravity_ms2: f64,
    pub max_voices: u32,
    pub lookahead_sec: f64,
    pub scheduler_interval_ms: u32,
    pub limiter_curve_size: u32,
    pub drive_headroom: f64,
    pub limiter_ceiling: f64,
    pub time_scales: Vec<f64>,
    pub range_scales: Vec<u32>,
    pub suppressor_modes: Vec<SuppressorMode>,
    pub wet_modes: Vec<WipeWetMode>,
    pub ammo_modes: Vec<AmmoMode>,
    pub bullet_profile_wear: BTreeMap<BulletProfile, f64>,
    pub bullet_profile_labels: BTreeMap<BulletProfile, String>,
}
