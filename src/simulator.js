export function initBallisticsLab(exposeForTest) {

  // --- Pure Constants, Weapons & Ballistics/DSP Helpers ---
  const MIN_RPM = 6;
  const MAX_RPM = 6000;
  const SPEED_OF_SOUND = 343; // m/s at sea level
  const GRAVITY_MS2 = 9.80665; // m/s^2 standard gravity
  const MAX_VOICES = 20;
  const LOOKAHEAD_SEC = 0.06;
  const SCHEDULER_INTERVAL_MS = 20;

  // Anti-clipping WaveShaper soft-limiter parameters
  const LIMITER_CURVE_SIZE = 4097;
  const DRIVE_HEADROOM = 4.0;
  const LIMITER_CEILING = 0.89125; // -1.0 dBFS

  const SUPPRESSOR_MODES = ['none', 'baffles', 'baffles_wipes'];
  const WET_MODES = ['dry', 'wet'];
  const AMMO_MODES = ['super', 'sub'];
  const SHOTGUN_PAYLOADS = ['buckshot', 'slug', 'birdshot', 'flechette'];
  const BULLET_PROFILE_WEAR = {
    fmj_rn: 1.00,
    fn: 1.45,
    spitzer: 1.65,
    soft_point: 1.75,
    match_otm: 1.85,
    ap: 2.25,
    tracer: 2.45,
    wadcutter: 2.70,
    jhp: 3.10
  };
  const BULLET_PROFILE_LABELS = {
    fmj_rn: 'FMJ / Round-Nose',
    fn: 'Flat-Nose',
    spitzer: 'Spitzer FMJ',
    soft_point: 'Soft-Point (JSP)',
    match_otm: 'Open-Tip Match',
    ap: 'Armor-Piercing',
    tracer: 'Tracer',
    wadcutter: 'Wadcutter',
    jhp: 'Hollow-Point (JHP)'
  };
  const TIME_SCALES = [1, 0.5, 0.25, 0.1, 0.05, 0.01, 0.002];
  const RANGE_SCALES = [5, 50, 300];

  const WEAPON_GROUPS = [
    { label: 'Historic & Manual', ids: ['flintlock', 'sharps', 'win1894'] },
    { label: 'Bolt-Action Rifles', ids: ['kar98k', 'lee_enfield', 'k31'] },
    { label: 'Pistols & Revolvers', ids: ['welrod', 'ppk', 'ruger_mk4', 'luger', 'g19', 'm1911', 'sw_m29', 'nagant_m1895'] },
    { label: 'Simple Blowback SMGs & PDWs', ids: ['thompson_m1a1', 'mp40', 'uzi', 'p90'] },
    { label: 'Delayed Blowback', ids: ['mp5', 'g3', 'famas'] },
    { label: 'Recoil & Service Rifles', ids: ['rem_model8', 'johnson_m1941', 'm1_garand', 'm4a1', 'ak47', 'vector'] },
    { label: 'Hyperburst & Caseless', ids: ['g11', 'an94'] },
    { label: 'Shotguns', ids: ['auto5', 'benelli_m4', 'aa12'] },
    { label: 'Machine Guns & Rotary', ids: ['chauchat', 'maxim', 'mg34', 'mg42', 'browning_m2', 'm249', 'pkm', 'm134'] }
  ];

  const WEAPONS = {
    flintlock: {
      id: 'flintlock',
      name: 'Flintlock Musket',
      caliber: '.69 Lead Ball',
      actionType: 'muzzle_loader',
      actionLabel: 'Flintlock Muzzle-Loader',
      defaultRpm: 6,
      super: { vel: 390, massG: 28.0 },
      sub: { vel: 275, massG: 28.0 },
      canSuppress: false,
      noSuppressReason: 'Smoothbore muzzle-loader cannot mount suppressor',
      allowWipes: false,
      isShotgun: false,
      isRotary: false,
      isFlintlock: true,
      isBlackPowder: true,
      gasPressure: 1.22,
      hasBrake: false,
      ejectStyle: 'none',
      canStyle: 'none',
      recoilImpulse: 9.2,
      climbImpulse: 0.042,
      kDrag: 0.00460,
      thumpBaseHz: 96,
      tailDur: 0.42
    },
    sharps: {
      id: 'sharps',
      name: 'Sharps 1874',
      caliber: '.45-70 Govt',
      actionType: 'falling_block',
      actionLabel: 'Falling-Block Breech',
      defaultRpm: 24,
      super: { vel: 425, massG: 26.2 },
      sub: { vel: 315, massG: 32.4 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.92,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 8.4,
      climbImpulse: 0.032,
      kDrag: 0.00145,
      thumpBaseHz: 118,
      tailDur: 0.30
    },
    win1894: {
      id: 'win1894',
      name: 'Winchester 1894',
      caliber: '.30-30 Win',
      actionType: 'lever_action',
      actionLabel: 'Lever-Action Link',
      defaultRpm: 75,
      super: { vel: 728, massG: 9.7 },
      sub: { vel: 320, massG: 11.7 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.95,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 6.4,
      climbImpulse: 0.025,
      kDrag: 0.00118,
      thumpBaseHz: 144,
      tailDur: 0.25
    },
    luger: {
      id: 'luger',
      name: 'Luger P08',
      caliber: '9x19mm',
      actionType: 'toggle_lock',
      actionLabel: 'Toggle-Lock Knee',
      defaultRpm: 360,
      super: { vel: 375, massG: 8.0 },
      sub: { vel: 300, massG: 9.5 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.60,
      hasBrake: false,
      ejectStyle: 'brass9',
      canStyle: 'pistol',
      recoilImpulse: 5.0,
      climbImpulse: 0.026,
      kDrag: 0.00210,
      thumpBaseHz: 192,
      tailDur: 0.17
    },
    g19: {
      id: 'g19',
      name: 'Glock 19 / 18C',
      caliber: '9x19mm',
      defaultRpm: 1200,
      super: { vel: 380, massG: 7.5 },
      sub: { vel: 300, massG: 9.5 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.62,
      hasBrake: false,
      ejectStyle: 'brass9',
      canStyle: 'pistol',
      recoilImpulse: 5.2,
      climbImpulse: 0.028,
      kDrag: 0.00210,
      thumpBaseHz: 195,
      tailDur: 0.17
    },
    m1911: {
      id: 'm1911',
      name: 'M1911A1 (.45)',
      caliber: '.45 ACP',
      defaultRpm: 450,
      super: { vel: 255, massG: 14.9 },
      sub: { vel: 255, massG: 14.9 },
      subsonicOnly: true,
      subsonicReason: 'Standard .45 ACP 230gr ball is inherently subsonic (< 343 m/s)',
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.58,
      hasBrake: false,
      ejectStyle: 'brass45',
      canStyle: 'pistol',
      recoilImpulse: 6.4,
      climbImpulse: 0.035,
      kDrag: 0.00165,
      thumpBaseHz: 158,
      tailDur: 0.19
    },
    mp5: {
      id: 'mp5',
      name: 'HK MP5A3',
      caliber: '9x19mm',
      defaultRpm: 800,
      super: { vel: 400, massG: 7.5 },
      sub: { vel: 305, massG: 9.5 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.66,
      hasBrake: false,
      ejectStyle: 'brass9',
      canStyle: 'smg',
      recoilImpulse: 4.5,
      climbImpulse: 0.015,
      kDrag: 0.00210,
      thumpBaseHz: 205,
      tailDur: 0.18
    },
    vector: {
      id: 'vector',
      name: 'KRISS Vector',
      caliber: '.45 ACP',
      defaultRpm: 1200,
      super: { vel: 265, massG: 14.9 },
      sub: { vel: 265, massG: 14.9 },
      subsonicOnly: true,
      subsonicReason: 'Standard .45 ACP 230gr ball is inherently subsonic (< 343 m/s)',
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.60,
      hasBrake: false,
      ejectStyle: 'brass45',
      canStyle: 'smg',
      recoilImpulse: 3.4,
      climbImpulse: 0.007,
      kDrag: 0.00165,
      thumpBaseHz: 165,
      tailDur: 0.17
    },
    m4a1: {
      id: 'm4a1',
      name: 'M4A1 Carbine',
      caliber: '5.56x45mm',
      defaultRpm: 800,
      super: { vel: 910, massG: 4.0 },
      sub: { vel: 315, massG: 5.0 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.0,
      hasBrake: true,
      ejectStyle: 'brass556',
      canStyle: 'rifle',
      recoilImpulse: 6.8,
      climbImpulse: 0.020,
      kDrag: 0.00105,
      thumpBaseHz: 185,
      tailDur: 0.24
    },
    ak47: {
      id: 'ak47',
      name: 'AK-47 / AKM',
      caliber: '7.62x39mm',
      defaultRpm: 600,
      super: { vel: 715, massG: 8.0 },
      sub: { vel: 310, massG: 12.7 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.12,
      hasBrake: true,
      ejectStyle: 'brass762',
      canStyle: 'pbs1',
      recoilImpulse: 8.4,
      climbImpulse: 0.028,
      kDrag: 0.00115,
      thumpBaseHz: 152,
      tailDur: 0.28
    },
    benelli_m4: {
      id: 'benelli_m4',
      name: 'Benelli M4',
      caliber: '12-Gauge',
      defaultRpm: 300,
      super: { vel: 405, massG: 32.0 },
      sub: { vel: 295, massG: 32.0 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: 'Shot wad requires baffle guide rails (no wipes)',
      isShotgun: true,
      isRotary: false,
      gasPressure: 1.15,
      hasBrake: false,
      ejectStyle: 'hull12',
      canStyle: 'shotgun',
      recoilImpulse: 12.0,
      climbImpulse: 0.044,
      kDrag: 0.0082,
      thumpBaseHz: 95,
      tailDur: 0.34
    },
    aa12: {
      id: 'aa12',
      name: 'AA-12 Auto Shotgun',
      caliber: '12-Gauge',
      defaultRpm: 300,
      super: { vel: 395, massG: 32.0 },
      sub: { vel: 290, massG: 32.0 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: 'Shot wad requires baffle guide rails (no wipes)',
      isShotgun: true,
      isRotary: false,
      gasPressure: 1.12,
      hasBrake: false,
      ejectStyle: 'hull12',
      canStyle: 'shotgun',
      recoilImpulse: 5.5,
      climbImpulse: 0.012,
      kDrag: 0.0082,
      thumpBaseHz: 98,
      tailDur: 0.32
    },
    mg42: {
      id: 'mg42',
      name: 'MG 42',
      caliber: '7.92x57mm',
      defaultRpm: 1500,
      super: { vel: 755, massG: 12.8 },
      sub: { vel: 315, massG: 14.5 },
      canSuppress: false,
      noSuppressReason: 'Muzzle recoil booster cannot mount suppressor',
      allowWipes: false,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.25,
      hasBrake: true,
      ejectStyle: 'brass762',
      canStyle: 'none',
      recoilImpulse: 7.4,
      climbImpulse: 0.018,
      kDrag: 0.00080,
      thumpBaseHz: 148,
      tailDur: 0.27
    },
    m134: {
      id: 'm134',
      name: 'M134 Minigun',
      caliber: '7.62x51mm',
      defaultRpm: 3000,
      super: { vel: 853, massG: 9.5 },
      sub: { vel: 315, massG: 13.0 },
      canSuppress: false,
      noSuppressReason: '6 spinning rotary barrels cannot mount suppressor',
      allowWipes: false,
      isShotgun: false,
      isRotary: true,
      gasPressure: 1.30,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'none',
      recoilImpulse: 4.0,
      climbImpulse: 0.008,
      kDrag: 0.00080,
      thumpBaseHz: 168,
      tailDur: 0.20
    },
    g3: {
      id: 'g3',
      name: 'HK G3A3',
      caliber: '7.62x51mm',
      actionType: 'roller_delayed',
      actionLabel: 'Roller-Delayed Fluted Chamber',
      defaultRpm: 550,
      super: { vel: 800, massG: 9.5 },
      sub: { vel: 320, massG: 13.0 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.18,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 7.8,
      climbImpulse: 0.032,
      kDrag: 0.00080,
      thumpBaseHz: 136,
      tailDur: 0.28
    },
    famas: {
      id: 'famas',
      name: 'FAMAS F1',
      caliber: '5.56x45mm',
      actionType: 'lever_delayed',
      actionLabel: 'Lever-Delayed Blowback',
      defaultRpm: 1000,
      super: { vel: 930, massG: 3.6 },
      sub: { vel: 315, massG: 4.5 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.04,
      hasBrake: false,
      ejectStyle: 'brass556',
      canStyle: 'rifle',
      recoilImpulse: 4.6,
      climbImpulse: 0.017,
      kDrag: 0.00095,
      thumpBaseHz: 172,
      tailDur: 0.23
    },
    welrod: {
      id: 'welrod',
      name: 'Welrod Mk IIA',
      caliber: '.32 ACP (7.65mm)',
      actionType: 'bolt_action_pistol',
      actionLabel: 'Locked Bolt-Action Integral Can',
      defaultRpm: 30,
      super: { vel: 235, massG: 4.7 },
      sub: { vel: 235, massG: 4.7 },
      subsonicOnly: true,
      subsonicReason: '.32 ACP through the ported Welrod barrel is inherently subsonic',
      canSuppress: true,
      allowWipes: true,
      integralSuppressor: true,
      integralReason: 'Integral suppressor tube (permanent baffles + 3 rubber wipes)',
      isBoltAction: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.34,
      hasBrake: false,
      ejectStyle: 'brass9',
      canStyle: 'welrod',
      recoilImpulse: 2.2,
      climbImpulse: 0.008,
      kDrag: 0.00290,
      thumpBaseHz: 215,
      tailDur: 0.14
    },
    kar98k: {
      id: 'kar98k',
      name: 'Mauser Kar98k',
      caliber: '7.92x57mm',
      actionType: 'turn_bolt_mauser',
      actionLabel: '90° Front-Lug Controlled-Feed Bolt',
      defaultRpm: 25,
      super: { vel: 760, massG: 12.8 },
      sub: { vel: 320, massG: 14.5 },
      canSuppress: true,
      allowWipes: true,
      isBoltAction: true,
      hasManualBoltSound: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.12,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 8.2,
      climbImpulse: 0.030,
      kDrag: 0.00078,
      thumpBaseHz: 138,
      tailDur: 0.28
    },
    lee_enfield: {
      id: 'lee_enfield',
      name: 'Lee-Enfield SMLE',
      caliber: '.303 British',
      actionType: 'turn_bolt_rear_lug',
      actionLabel: '60° Rear-Lug Cock-on-Close Bolt',
      defaultRpm: 40,
      super: { vel: 744, massG: 11.3 },
      sub: { vel: 315, massG: 13.5 },
      canSuppress: true,
      allowWipes: true,
      isBoltAction: true,
      hasManualBoltSound: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.06,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 7.6,
      climbImpulse: 0.028,
      kDrag: 0.00084,
      thumpBaseHz: 142,
      tailDur: 0.27
    },
    k31: {
      id: 'k31',
      name: 'Schmidt-Rubin K31',
      caliber: '7.5x55mm Swiss',
      actionType: 'straight_pull_bolt',
      actionLabel: 'Helical-Cam Straight-Pull Bolt',
      defaultRpm: 50,
      super: { vel: 780, massG: 11.3 },
      sub: { vel: 315, massG: 13.0 },
      canSuppress: true,
      allowWipes: true,
      isBoltAction: true,
      hasManualBoltSound: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.10,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 7.8,
      climbImpulse: 0.027,
      kDrag: 0.00074,
      thumpBaseHz: 140,
      tailDur: 0.27
    },
    maxim: {
      id: 'maxim',
      name: 'Maxim M1910 / MG 08',
      caliber: '7.62x54mmR',
      actionType: 'maxim_toggle_recoil',
      actionLabel: 'Water-Cooled Toggle-Lock Recoil',
      defaultRpm: 600,
      super: { vel: 820, massG: 9.6 },
      sub: { vel: 320, massG: 13.0 },
      canSuppress: false,
      noSuppressReason: 'Water-cooled jacket & recoil booster cannot mount suppressor',
      allowWipes: false,
      hasWaterJacket: true,
      isBeltFed: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.24,
      hasBrake: true,
      ejectStyle: 'brass762',
      canStyle: 'none',
      recoilImpulse: 4.5,
      climbImpulse: 0.008,
      kDrag: 0.00078,
      thumpBaseHz: 132,
      tailDur: 0.28
    },
    browning_m2: {
      id: 'browning_m2',
      name: 'Browning M2HB .50',
      caliber: '12.7x99mm NATO',
      actionType: 'browning_short_recoil',
      actionLabel: 'Short-Recoil Breech-Lock + Accelerator',
      defaultRpm: 500,
      super: { vel: 890, massG: 42.8 },
      sub: { vel: 315, massG: 48.0 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: '.50 BMG blast pressure shreds rubber wipes',
      isBeltFed: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.55,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'heavy50',
      recoilImpulse: 9.8,
      climbImpulse: 0.014,
      kDrag: 0.00052,
      thumpBaseHz: 84,
      tailDur: 0.36
    },
    m249: {
      id: 'm249',
      name: 'FN M249 SAW',
      caliber: '5.56x45mm NATO',
      actionType: 'open_bolt_piston_mg',
      actionLabel: 'Open-Bolt Under-Barrel Gas Piston',
      defaultRpm: 800,
      super: { vel: 915, massG: 4.0 },
      sub: { vel: 315, massG: 4.5 },
      canSuppress: true,
      allowWipes: true,
      isBeltFed: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.06,
      hasBrake: false,
      ejectStyle: 'brass556',
      canStyle: 'rifle',
      recoilImpulse: 4.8,
      climbImpulse: 0.015,
      kDrag: 0.00095,
      thumpBaseHz: 164,
      tailDur: 0.24
    },
    pkm: {
      id: 'pkm',
      name: 'PKM',
      caliber: '7.62x54mmR',
      actionType: 'pkm_two_stage_feed',
      actionLabel: 'Inverted Piston + 2-Stage Belt Pull',
      defaultRpm: 650,
      super: { vel: 825, massG: 9.6 },
      sub: { vel: 320, massG: 13.0 },
      canSuppress: true,
      allowWipes: true,
      isBeltFed: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.20,
      hasBrake: true,
      ejectStyle: 'brass762',
      canStyle: 'pbs1',
      recoilImpulse: 6.2,
      climbImpulse: 0.019,
      kDrag: 0.00078,
      thumpBaseHz: 140,
      tailDur: 0.28
    },
    ppk: {
      id: 'ppk',
      name: 'Walther PPK',
      caliber: '.380 ACP',
      defaultRpm: 360,
      super: { vel: 295, massG: 6.2 },
      sub: { vel: 295, massG: 6.2 },
      subsonicOnly: true,
      subsonicReason: '.380 ACP from a compact pistol barrel is inherently subsonic',
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.44,
      hasBrake: false,
      ejectStyle: 'brass9',
      canStyle: 'pistol',
      recoilImpulse: 3.6,
      climbImpulse: 0.022,
      kDrag: 0.00220,
      thumpBaseHz: 215,
      tailDur: 0.14
    },
    ruger_mk4: {
      id: 'ruger_mk4',
      name: 'Ruger Mark IV',
      caliber: '.22 LR',
      defaultRpm: 420,
      super: { vel: 315, massG: 2.6 },
      sub: { vel: 315, massG: 2.6 },
      subsonicOnly: true,
      subsonicReason: 'Standard .22 LR from a pistol barrel is inherently subsonic',
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.28,
      hasBrake: false,
      ejectStyle: 'brass9',
      canStyle: 'pistol',
      recoilImpulse: 1.8,
      climbImpulse: 0.010,
      kDrag: 0.00260,
      thumpBaseHz: 265,
      tailDur: 0.12
    },
    sw_m29: {
      id: 'sw_m29',
      name: 'S&W Model 29',
      caliber: '.44 Magnum',
      defaultRpm: 180,
      super: { vel: 445, massG: 15.6 },
      sub: { vel: 305, massG: 19.4 },
      canSuppress: false,
      noSuppressReason: 'Revolver cylinder-barrel gap vents high-pressure blast',
      allowWipes: false,
      isRevolver: true,
      hasCylinderGap: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.08,
      hasBrake: false,
      ejectStyle: 'none',
      canStyle: 'none',
      recoilImpulse: 9.4,
      climbImpulse: 0.056,
      kDrag: 0.00180,
      thumpBaseHz: 112,
      tailDur: 0.29
    },
    nagant_m1895: {
      id: 'nagant_m1895',
      name: 'Nagant M1895',
      caliber: '7.62x38mmR',
      defaultRpm: 150,
      super: { vel: 278, massG: 6.9 },
      sub: { vel: 278, massG: 6.9 },
      subsonicOnly: true,
      subsonicReason: '7.62x38mmR service load is inherently subsonic (< 343 m/s)',
      canSuppress: true,
      allowWipes: true,
      isRevolver: true,
      hasCylinderGap: false,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.42,
      hasBrake: false,
      ejectStyle: 'none',
      canStyle: 'pistol',
      recoilImpulse: 3.4,
      climbImpulse: 0.020,
      kDrag: 0.00235,
      thumpBaseHz: 208,
      tailDur: 0.16
    },
    thompson_m1a1: {
      id: 'thompson_m1a1',
      name: 'M1A1 Thompson',
      caliber: '.45 ACP',
      defaultRpm: 700,
      super: { vel: 285, massG: 14.9 },
      sub: { vel: 285, massG: 14.9 },
      subsonicOnly: true,
      subsonicReason: 'Standard .45 ACP 230gr ball is inherently subsonic (< 343 m/s)',
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.56,
      hasBrake: false,
      ejectStyle: 'brass45',
      canStyle: 'smg',
      recoilImpulse: 4.8,
      climbImpulse: 0.017,
      kDrag: 0.00165,
      thumpBaseHz: 155,
      tailDur: 0.19
    },
    mp40: {
      id: 'mp40',
      name: 'MP 40',
      caliber: '9x19mm',
      defaultRpm: 500,
      super: { vel: 395, massG: 7.5 },
      sub: { vel: 305, massG: 9.5 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.62,
      hasBrake: false,
      ejectStyle: 'brass9',
      canStyle: 'smg',
      recoilImpulse: 4.2,
      climbImpulse: 0.014,
      kDrag: 0.00205,
      thumpBaseHz: 198,
      tailDur: 0.18
    },
    uzi: {
      id: 'uzi',
      name: 'IMI Uzi',
      caliber: '9x19mm',
      defaultRpm: 600,
      super: { vel: 400, massG: 7.5 },
      sub: { vel: 305, massG: 9.5 },
      canSuppress: true,
      allowWipes: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.64,
      hasBrake: false,
      ejectStyle: 'brass9',
      canStyle: 'smg',
      recoilImpulse: 4.3,
      climbImpulse: 0.015,
      kDrag: 0.00205,
      thumpBaseHz: 196,
      tailDur: 0.18
    },
    p90: {
      id: 'p90',
      name: 'FN P90',
      caliber: '5.7x28mm',
      defaultRpm: 900,
      super: { vel: 715, massG: 2.0 },
      sub: { vel: 315, massG: 3.6 },
      canSuppress: true,
      allowWipes: true,
      ejectDown: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.72,
      hasBrake: true,
      ejectStyle: 'brass556',
      canStyle: 'smg',
      recoilImpulse: 3.2,
      climbImpulse: 0.009,
      kDrag: 0.00118,
      thumpBaseHz: 225,
      tailDur: 0.19
    },
    rem_model8: {
      id: 'rem_model8',
      name: 'Remington Model 8',
      caliber: '.35 Remington',
      defaultRpm: 260,
      super: { vel: 665, massG: 13.0 },
      sub: { vel: 315, massG: 14.3 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: 'Reciprocating long-recoil .35 barrel requires rigid baffles only',
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.96,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 7.2,
      climbImpulse: 0.024,
      kDrag: 0.00122,
      thumpBaseHz: 138,
      tailDur: 0.26
    },
    johnson_m1941: {
      id: 'johnson_m1941',
      name: 'M1941 Johnson Rifle',
      caliber: '.30-06 Springfield',
      defaultRpm: 300,
      super: { vel: 855, massG: 9.7 },
      sub: { vel: 320, massG: 14.3 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: 'Short-recoil .30-06 barrel shreds wipes (baffles only)',
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.18,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 8.6,
      climbImpulse: 0.028,
      kDrag: 0.00072,
      thumpBaseHz: 128,
      tailDur: 0.29
    },
    m1_garand: {
      id: 'm1_garand',
      name: 'M1 Garand',
      caliber: '.30-06 Springfield',
      defaultRpm: 300,
      super: { vel: 853, massG: 9.7 },
      sub: { vel: 320, massG: 14.3 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: 'Full-power .30-06 rifle blast shreds wipes',
      hasGarandPing: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.18,
      hasBrake: false,
      ejectStyle: 'brass762',
      canStyle: 'rifle',
      recoilImpulse: 8.8,
      climbImpulse: 0.030,
      kDrag: 0.00072,
      thumpBaseHz: 126,
      tailDur: 0.29
    },
    g11: {
      id: 'g11',
      name: 'HK G11 K2',
      caliber: '4.73x33mm Caseless',
      defaultRpm: 460,
      burstRpm: 2100,
      burstCount: 3,
      super: { vel: 930, massG: 3.4 },
      sub: { vel: 315, massG: 4.5 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: '4.73mm caseless hyperburst pressure shreds wipes',
      isCaseless: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.02,
      hasBrake: false,
      ejectStyle: 'none',
      canStyle: 'rifle',
      recoilImpulse: 3.9,
      climbImpulse: 0.010,
      kDrag: 0.00090,
      thumpBaseHz: 188,
      tailDur: 0.21
    },
    an94: {
      id: 'an94',
      name: 'AN-94 Abakan',
      caliber: '5.45x39mm',
      defaultRpm: 600,
      burstRpm: 1800,
      burstCount: 2,
      super: { vel: 900, massG: 3.4 },
      sub: { vel: 315, massG: 4.8 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: 'High-velocity 5.45mm hyperburst shreds wipes',
      isShotgun: false,
      isRotary: false,
      gasPressure: 0.98,
      hasBrake: true,
      ejectStyle: 'brass556',
      canStyle: 'pbs1',
      recoilImpulse: 4.4,
      climbImpulse: 0.011,
      kDrag: 0.00092,
      thumpBaseHz: 178,
      tailDur: 0.23
    },
    auto5: {
      id: 'auto5',
      name: 'Browning Auto-5',
      caliber: '12 Gauge',
      defaultRpm: 240,
      super: { vel: 404, massG: 32.0 },
      sub: { vel: 290, massG: 35.0 },
      canSuppress: true,
      allowWipes: false,
      noWipesReason: '12ga buckshot & heavy-load long-recoil setting require baffles only',
      isShotgun: true,
      isRotary: false,
      gasPressure: 1.24,
      hasBrake: false,
      ejectStyle: 'shell12',
      canStyle: 'shotgun',
      recoilImpulse: 10.6,
      climbImpulse: 0.044,
      kDrag: 0.01350,
      thumpBaseHz: 78,
      tailDur: 0.34
    },
    chauchat: {
      id: 'chauchat',
      name: 'Chauchat CSRG 1915',
      caliber: '8mm Lebel',
      defaultRpm: 240,
      super: { vel: 710, massG: 12.8 },
      sub: { vel: 315, massG: 14.0 },
      canSuppress: false,
      noSuppressReason: 'Long-recoil flash-cone radiator muzzle cannot mount suppressor',
      allowWipes: false,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.12,
      hasBrake: true,
      ejectStyle: 'brass762',
      canStyle: 'none',
      recoilImpulse: 7.4,
      climbImpulse: 0.022,
      kDrag: 0.00078,
      thumpBaseHz: 130,
      tailDur: 0.29
    },
    mg34: {
      id: 'mg34',
      name: 'MG 34',
      caliber: '7.92x57mm',
      defaultRpm: 850,
      super: { vel: 755, massG: 12.8 },
      sub: { vel: 315, massG: 14.5 },
      canSuppress: false,
      noSuppressReason: 'Reciprocating short-recoil barrel booster cannot mount suppressor',
      allowWipes: false,
      isBeltFed: true,
      isShotgun: false,
      isRotary: false,
      gasPressure: 1.24,
      hasBrake: true,
      ejectStyle: 'brass762',
      canStyle: 'none',
      recoilImpulse: 6.8,
      climbImpulse: 0.017,
      kDrag: 0.00080,
      thumpBaseHz: 142,
      tailDur: 0.28
    }
  };

  const WEAPON_ACTION_META = {
    flintlock: ['muzzle_loader', 'Flintlock Muzzle-Loader'],
    sharps: ['falling_block', 'Falling-Block Breech'],
    win1894: ['lever_action', 'Lever-Action Link'],
    kar98k: ['turn_bolt_mauser', '90° Front-Lug Controlled-Feed Bolt'],
    lee_enfield: ['turn_bolt_rear_lug', '60° Rear-Lug Cock-on-Close Bolt'],
    k31: ['straight_pull_bolt', 'Helical-Cam Straight-Pull Bolt'],
    welrod: ['bolt_action_pistol', 'Locked Bolt-Action Integral Can'],
    ppk: ['simple_blowback_pistol', 'Fixed-Barrel Simple Blowback'],
    ruger_mk4: ['tubular_blowback_pistol', 'Tubular Fixed-Barrel Blowback'],
    luger: ['toggle_lock', 'Toggle-Lock Knee'],
    g19: ['short_recoil_tilt', 'Short-Recoil Browning Tilt'],
    m1911: ['short_recoil_tilt', 'Short-Recoil Swinging Link'],
    sw_m29: ['revolver_da', 'Double-Action Cylinder Revolver'],
    nagant_m1895: ['revolver_gas_seal', 'Forward Gas-Seal Cylinder'],
    thompson_m1a1: ['open_bolt_blowback', 'Open-Bolt Straight Blowback'],
    mp40: ['open_bolt_blowback', 'Open-Bolt Telescoping Guide'],
    uzi: ['telescoping_open_bolt', 'Telescoping Overhung Open Bolt'],
    p90: ['straight_blowback_p90', '90° Spiral Feed + Bottom Eject Blowback'],
    mp5: ['roller_delayed', 'Roller-Delayed Blowback'],
    g3: ['roller_delayed', 'Roller-Delayed Fluted Chamber'],
    famas: ['lever_delayed', 'Lever-Delayed Blowback'],
    rem_model8: ['long_recoil_rifle', 'Long-Recoil Shrouded Barrel'],
    johnson_m1941: ['short_recoil_rotary_mag', 'Short-Recoil 8-Lug + Rotary Drum'],
    m1_garand: ['garand_enbloc_piston', 'Long-Stroke Op-Rod + 8rd En-Bloc'],
    vector: ['super_v', 'Super-V Off-Axis Slider'],
    m4a1: ['direct_impingement', 'DI Gas / Rotating Bolt'],
    ak47: ['long_stroke_piston', 'Long-Stroke Gas Piston'],
    g11: ['rotary_caseless', '90° Rotary Caseless Cradle'],
    an94: ['pulley_hyperburst', 'Cable-Pulley Shifted-Pulse Hyperburst'],
    auto5: ['long_recoil_shotgun', 'Long-Recoil Barrel & Friction Ring'],
    benelli_m4: ['gas_shotgun', 'ARGO Twin-Piston Rotary Bolt'],
    aa12: ['gas_shotgun', 'API Open-Bolt Long Stroke'],
    chauchat: ['long_recoil_rifle', 'Long-Recoil Rotating Bolt + Radiator'],
    maxim: ['maxim_toggle_recoil', 'Water-Cooled Toggle-Lock Recoil'],
    mg34: ['short_recoil_rotary_mg', 'Short-Recoil Cammed Rotating Bolt'],
    browning_m2: ['browning_short_recoil', 'Short-Recoil Breech-Lock + Accelerator'],
    mg42: ['roller_locked_recoil', 'Roller-Locked Short Recoil'],
    m249: ['open_bolt_piston_mg', 'Open-Bolt Under-Barrel Gas Piston'],
    pkm: ['pkm_two_stage_feed', 'Inverted Piston + 2-Stage Belt Pull'],
    m134: ['rotary_delinker', 'Electric Rotary Delinker + Bolts']
  };
  Object.keys(WEAPONS).forEach(function (wid) {
    const meta = WEAPON_ACTION_META[wid];
    if (meta) {
      WEAPONS[wid].actionType = meta[0];
      WEAPONS[wid].actionLabel = meta[1];
    }
  });

  const AMMO_PRESETS = {
    shotgun_12ga: [
      { id: 'buckshot', name: '00 Buckshot', shortLabel: '00 Buck', profile: 'fn', payloadKind: 'buckshot', hullColor: '#dc2626', hullLight: '#f87171' },
      { id: 'slug', name: '1oz Rifled Slug', shortLabel: '1oz Slug', profile: 'fn', payloadKind: 'slug', super: { vel: 440, massG: 28.4 }, sub: { vel: 300, massG: 28.4 }, kDrag: 0.0052, hullColor: '#15803d', hullLight: '#4ade80' },
      { id: 'birdshot', name: 'Birdshot #7.5', shortLabel: 'Birdshot', profile: 'fmj_rn', payloadKind: 'birdshot', super: { vel: 390, massG: 28.0 }, sub: { vel: 285, massG: 28.0 }, kDrag: 0.0145, hullColor: '#ca8a04', hullLight: '#facc15' },
      { id: 'flechette', name: 'Flechette Sabot', shortLabel: 'Flechette', profile: 'ap', payloadKind: 'flechette', super: { vel: 435, massG: 24.0 }, sub: { vel: 305, massG: 24.0 }, kDrag: 0.0042, hullColor: '#334155', hullLight: '#94a3b8' }
    ],
    pistol_9x19: [
      { id: '9mm_fmj', name: '124gr FMJ RN', shortLabel: 'FMJ RN', profile: 'fmj_rn' },
      { id: '9mm_jhp', name: '124gr JHP', shortLabel: 'JHP', profile: 'jhp', caseStyle: 'nickel', kDragMult: 1.08 },
      { id: '9mm_ap', name: '7N21 Steel AP', shortLabel: '7N21 AP', profile: 'ap', tipColor: '#111827', velDeltaSuper: 45, massSuper: 5.4, gasMult: 1.10 }
    ],
    pistol_45acp: [
      { id: '45_fmj', name: '230gr FMJ Ball', shortLabel: 'FMJ Ball', profile: 'fmj_rn', subsonicOnly: true },
      { id: '45_jhp', name: '230gr JHP', shortLabel: 'JHP', profile: 'jhp', caseStyle: 'nickel', subsonicOnly: true },
      { id: '45_swc', name: '200gr Wadcutter', shortLabel: 'LSWC', profile: 'wadcutter', leadNose: true, massSub: 13.0, velDeltaSub: -10, subsonicOnly: true }
    ],
    rifle_308: [
      { id: '308_m80', name: 'M80 147gr Ball', shortLabel: 'M80 Ball', profile: 'spitzer' },
      { id: '308_m993', name: 'M993 Tungsten AP', shortLabel: 'M993 AP', profile: 'ap', tipColor: '#111827', velDeltaSuper: 65, massSuper: 8.2 },
      { id: '308_m62', name: 'M62 Tracer', shortLabel: 'M62 Tracer', profile: 'tracer', tipColor: '#ef4444', isTracer: true, massSuper: 9.2 }
    ]
  };

  const WEAPON_AMMO_META = {
    flintlock: {
      mm: 17.5, prof: 'fmj_rn',
      types: [
        { id: '69_ball', name: '.69 Round Ball', shortLabel: 'Round Ball', profile: 'fmj_rn', payloadKind: 'ball' },
        { id: '69_buckball', name: 'Buck & Ball', shortLabel: 'Buck & Ball', profile: 'fmj_rn', payloadKind: 'buck_and_ball', super: { vel: 370, massG: 34.0 }, sub: { vel: 265, massG: 34.0 } }
      ]
    },
    sharps: {
      mm: 11.6, prof: 'fn',
      types: [
        { id: '4570_405', name: '405gr Lead FN', shortLabel: '405gr Lead', profile: 'fn', leadNose: true },
        { id: '4570_300', name: '300gr JHP', shortLabel: '300gr JHP', profile: 'jhp', super: { vel: 525, massG: 19.4 } }
      ]
    },
    win1894: {
      mm: 7.8, prof: 'soft_point',
      types: [
        { id: '3030_fn', name: '150gr Flat-Nose', shortLabel: 'Flat-Nose', profile: 'soft_point', leadNose: true },
        { id: '3030_ftx', name: '160gr LeverEvol', shortLabel: 'LeverEvol', profile: 'spitzer', tipColor: '#ef4444', super: { vel: 740, massG: 10.4 }, kDragMult: 0.78 }
      ]
    },
    luger: {
      mm: 9.0, prof: 'fmj_rn',
      types: [
        { id: '9mm_fmj', name: '124gr FMJ RN', shortLabel: 'FMJ RN', profile: 'fmj_rn' },
        { id: '9mm_tc', name: '1902 Truncated', shortLabel: '1902 TC', profile: 'fn', kDragMult: 1.06 },
        { id: '9mm_jhp', name: '124gr JHP', shortLabel: 'JHP', profile: 'jhp', caseStyle: 'nickel' }
      ]
    },
    g19: { mm: 9.0, prof: 'fmj_rn', types: AMMO_PRESETS.pistol_9x19 },
    m1911: { mm: 11.5, prof: 'fmj_rn', types: AMMO_PRESETS.pistol_45acp },
    mp5: { mm: 9.0, prof: 'fmj_rn', types: AMMO_PRESETS.pistol_9x19 },
    vector: { mm: 11.5, prof: 'fmj_rn', types: AMMO_PRESETS.pistol_45acp },
    m4a1: {
      mm: 5.56, prof: 'spitzer',
      types: [
        { id: '556_m193', name: 'M193 55gr FMJ', shortLabel: 'M193 FMJ', profile: 'spitzer', super: { vel: 910, massG: 3.6 }, sub: { vel: 315, massG: 5.0 } },
        { id: '556_m855a1', name: 'M855A1 EPR (AP)', shortLabel: 'M855A1 AP', profile: 'ap', tipColor: '#cbd5e1', super: { vel: 935, massG: 4.0 }, sub: { vel: 320, massG: 5.0 }, gasMult: 1.06 },
        { id: '556_mk262', name: 'Mk 262 77gr OTM', shortLabel: 'Mk 262 OTM', profile: 'match_otm', super: { vel: 835, massG: 5.0 }, sub: { vel: 315, massG: 5.0 }, kDragMult: 0.84 },
        { id: '556_jhp', name: '62gr Hollow-Pt', shortLabel: '62gr JHP', profile: 'jhp', super: { vel: 865, massG: 4.0 }, sub: { vel: 310, massG: 4.5 } }
      ]
    },
    ak47: {
      mm: 7.62, prof: 'spitzer',
      types: [
        { id: '762_m43', name: 'M43 123gr FMJ', shortLabel: 'M43 FMJ', profile: 'spitzer', caseStyle: 'steel' },
        { id: '762_bz', name: 'BZ API (AP)', shortLabel: 'BZ API', profile: 'ap', caseStyle: 'steel', tipColor: '#111827', tipBand: '#ef4444', super: { vel: 735, massG: 7.7 }, sub: { vel: 315, massG: 12.7 } },
        { id: '762_jhp', name: '123gr JHP', shortLabel: '123gr JHP', profile: 'jhp', caseStyle: 'steel', super: { vel: 710, massG: 8.0 }, sub: { vel: 305, massG: 12.7 } },
        { id: '762_us', name: 'US 196gr Sub', shortLabel: 'US Sub', profile: 'fmj_rn', caseStyle: 'steel', tipColor: '#22c55e', subsonicOnly: true, subsonicReason: '7.62x39mm US 196gr is a dedicated PBS-1 subsonic round (< 343 m/s)', super: { vel: 300, massG: 12.7 }, sub: { vel: 300, massG: 12.7 }, gasMult: 0.78, recoilMult: 0.78 }
      ]
    },
    benelli_m4: { mm: 18.5, prof: 'fn', types: AMMO_PRESETS.shotgun_12ga },
    aa12: { mm: 18.5, prof: 'fn', types: AMMO_PRESETS.shotgun_12ga },
    mg42: { mm: 7.92, prof: 'spitzer' },
    m134: { mm: 7.62, prof: 'spitzer', types: AMMO_PRESETS.rifle_308 },
    g3: { mm: 7.62, prof: 'spitzer', types: AMMO_PRESETS.rifle_308 },
    famas: { mm: 5.56, prof: 'spitzer' },
    welrod: {
      mm: 7.65, prof: 'fmj_rn',
      types: [
        { id: '32_fmj', name: '71gr FMJ RN', shortLabel: 'FMJ RN', profile: 'fmj_rn', subsonicOnly: true },
        { id: '32_lfn', name: '73gr Lead FN', shortLabel: 'Lead FN', profile: 'fn', leadNose: true, super: { vel: 225, massG: 4.7 }, sub: { vel: 225, massG: 4.7 }, subsonicOnly: true },
        { id: '32_wc', name: '73gr Wadcutter', shortLabel: 'Wadcutter', profile: 'wadcutter', leadNose: true, super: { vel: 218, massG: 4.7 }, sub: { vel: 218, massG: 4.7 }, subsonicOnly: true }
      ]
    },
    kar98k: { mm: 7.92, prof: 'spitzer' },
    lee_enfield: { mm: 7.7, prof: 'spitzer' },
    k31: { mm: 7.5, prof: 'spitzer' },
    maxim: { mm: 7.62, prof: 'spitzer' },
    browning_m2: {
      mm: 12.7, prof: 'spitzer',
      types: [
        { id: '50_m33', name: 'M33 Ball', shortLabel: 'M33 Ball', profile: 'spitzer' },
        { id: '50_m2ap', name: 'M2 Black-Tip AP', shortLabel: 'M2 AP', profile: 'ap', tipColor: '#111827', super: { vel: 895, massG: 45.9 } },
        { id: '50_m17', name: 'M17 Tracer', shortLabel: 'M17 Tracer', profile: 'tracer', tipColor: '#ef4444', isTracer: true, super: { vel: 885, massG: 41.7 } },
        { id: '50_mk211', name: 'Mk 211 Raufoss', shortLabel: 'Mk 211', profile: 'ap', tipColor: '#22c55e', tipBand: '#e2e8f0', super: { vel: 900, massG: 43.5 }, gasMult: 1.08 }
      ]
    },
    m249: { mm: 5.56, prof: 'spitzer' },
    pkm: { mm: 7.62, prof: 'spitzer' },
    ppk: {
      mm: 9.0, prof: 'fmj_rn',
      types: [
        { id: '380_fmj', name: '95gr FMJ RN', shortLabel: 'FMJ RN', profile: 'fmj_rn', subsonicOnly: true },
        { id: '380_fn', name: '95gr Flat-Nose', shortLabel: 'Flat-Nose', profile: 'fn', leadNose: true, super: { vel: 282, massG: 6.2 }, sub: { vel: 282, massG: 6.2 }, subsonicOnly: true },
        { id: '380_jhp', name: '90gr JHP', shortLabel: 'JHP', profile: 'jhp', caseStyle: 'nickel', super: { vel: 302, massG: 5.8 }, sub: { vel: 302, massG: 5.8 }, subsonicOnly: true }
      ]
    },
    ruger_mk4: {
      mm: 5.6, prof: 'fmj_rn',
      types: [
        { id: '22_lrn', name: '40gr Lead RN', shortLabel: 'Lead RN', profile: 'fmj_rn', leadNose: true, subsonicOnly: true },
        { id: '22_jhp', name: '36gr Copper JHP', shortLabel: 'Copper JHP', profile: 'jhp', super: { vel: 325, massG: 2.3 }, sub: { vel: 325, massG: 2.3 }, subsonicOnly: true },
        { id: '22_quiet', name: '45gr Quiet Sub', shortLabel: 'Quiet Sub', profile: 'fn', leadNose: true, super: { vel: 220, massG: 2.9 }, sub: { vel: 220, massG: 2.9 }, gasMult: 0.65, recoilMult: 0.72, subsonicOnly: true }
      ]
    },
    sw_m29: {
      mm: 10.9, prof: 'soft_point',
      types: [
        { id: '44mag_jsp', name: '.44 Mag JSP', shortLabel: '.44 Mag JSP', caliberLabel: '.44 Magnum', profile: 'soft_point', super: { vel: 445, massG: 15.6 }, sub: { vel: 305, massG: 19.4 } },
        { id: '44mag_jhp', name: '.44 Mag JHP', shortLabel: '.44 Mag JHP', caliberLabel: '.44 Magnum', profile: 'jhp', caseStyle: 'nickel', super: { vel: 435, massG: 15.6 }, sub: { vel: 300, massG: 19.4 } },
        { id: '44spl_lrn', name: '.44 Special LRN', shortLabel: '.44 Special', caliberLabel: '.44 Special', profile: 'fmj_rn', leadNose: true, caseLenScale: 0.80, subsonicOnly: true, subsonicReason: '.44 Special 246gr LRN is inherently subsonic (< 343 m/s)', super: { vel: 245, massG: 15.9 }, sub: { vel: 245, massG: 15.9 }, gasMult: 0.65, recoilMult: 0.62 }
      ]
    },
    nagant_m1895: {
      mm: 7.62, prof: 'fn',
      types: [
        { id: '762r_fn', name: 'Service Flat-Nose', shortLabel: '7.62R FN', profile: 'fn', subsonicOnly: true, super: { vel: 278, massG: 6.9 }, sub: { vel: 278, massG: 6.9 } },
        { id: '762r_wc', name: 'Target Wadcutter', shortLabel: 'Wadcutter', profile: 'wadcutter', leadNose: true, subsonicOnly: true, super: { vel: 245, massG: 7.5 }, sub: { vel: 245, massG: 7.5 }, gasMult: 0.88 }
      ]
    },
    thompson_m1a1: { mm: 11.5, prof: 'fmj_rn', types: AMMO_PRESETS.pistol_45acp },
    mp40: { mm: 9.0, prof: 'fmj_rn', types: AMMO_PRESETS.pistol_9x19 },
    uzi: { mm: 9.0, prof: 'fmj_rn', types: AMMO_PRESETS.pistol_9x19 },
    p90: {
      mm: 5.7, prof: 'ap',
      types: [
        { id: '57_ss190', name: 'SS190 Duty AP', shortLabel: 'SS190 AP', profile: 'ap', tipColor: '#111827' },
        { id: '57_ss197', name: 'SS197SR V-Max', shortLabel: 'SS197 V-Max', profile: 'jhp', tipColor: '#38bdf8', super: { vel: 610, massG: 2.6 }, sub: { vel: 305, massG: 3.4 } },
        { id: '57_sb193', name: 'SB193 Subsonic', shortLabel: 'SB193 Sub', profile: 'fmj_rn', tipColor: '#f8fafc', subsonicOnly: true, subsonicReason: '5.7x28mm SB193 55gr is a dedicated subsonic load (< 343 m/s)', super: { vel: 305, massG: 3.6 }, sub: { vel: 305, massG: 3.6 }, gasMult: 0.72 }
      ]
    },
    rem_model8: { mm: 9.1, prof: 'soft_point' },
    johnson_m1941: { mm: 7.62, prof: 'spitzer' },
    m1_garand: { mm: 7.62, prof: 'spitzer' },
    g11: { mm: 4.73, prof: 'spitzer' },
    an94: { mm: 5.45, prof: 'spitzer' },
    auto5: { mm: 18.5, prof: 'fn', types: AMMO_PRESETS.shotgun_12ga },
    chauchat: { mm: 8.0, prof: 'spitzer' },
    mg34: { mm: 7.92, prof: 'spitzer' }
  };

  Object.keys(WEAPONS).forEach(function (wid) {
    const am = WEAPON_AMMO_META[wid];
    if (am) {
      WEAPONS[wid].caliberMm = am.mm;
      WEAPONS[wid].defaultBulletProfile = am.prof;
      if (am.types) WEAPONS[wid].ammoTypes = am.types;
    }
  });

  function clampRpm(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 800;
    return Math.min(MAX_RPM, Math.max(MIN_RPM, Math.round(n)));
  }

  function clampVolume(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0.78;
    return Math.min(1, Math.max(0, n));
  }

  function clampWipeIntegrity(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 100;
    return Math.min(100, Math.max(0, n));
  }

  function sliderToRpm(sliderVal) {
    const v = Math.min(1000, Math.max(0, Number(sliderVal) || 0));
    return clampRpm(MIN_RPM * Math.pow(MAX_RPM / MIN_RPM, v / 1000));
  }

  function rpmToSlider(rpm) {
    const r = clampRpm(rpm);
    return Math.round(1000 * Math.log(r / MIN_RPM) / Math.log(MAX_RPM / MIN_RPM));
  }

  function getGunScaleForRange(rangeMeters, canvasWidth) {
    const w = Math.max(320, Number(canvasWidth) || 800);
    const widthFactor = Math.min(1.08, Math.max(0.62, w / 820));
    if (rangeMeters === 5) return Number((1.06 * widthFactor).toFixed(4));
    if (rangeMeters === 300) return Number((0.40 * widthFactor).toFixed(4));
    return Number((0.60 * widthFactor).toFixed(4));
  }

  function isWipeIncompatibleAmmo(ammoType) {
    if (!ammoType) return false;
    return ammoType.profile === 'jhp' || Boolean(ammoType.noWipes);
  }

  function resolveSuppressorMode(weapon, requestedMode, ammoType) {
    const mode = SUPPRESSOR_MODES.indexOf(requestedMode) >= 0 ? requestedMode : 'none';
    if (!weapon.canSuppress) return 'none';
    const activeAmmo = ammoType && typeof ammoType === 'object'
      ? ammoType
      : (typeof ammoType === 'string' ? resolveAmmoType(weapon, ammoType) : null);
    const wipeBlockedByAmmo = isWipeIncompatibleAmmo(activeAmmo);
    if (weapon.integralSuppressor && mode === 'none') {
      return wipeBlockedByAmmo ? 'baffles' : 'baffles_wipes';
    }
    if (mode === 'baffles_wipes' && (!weapon.allowWipes || wipeBlockedByAmmo)) return 'baffles';
    return mode;
  }

  function resolveAmmoType(weapon, requestedId) {
    if (!weapon || !Array.isArray(weapon.ammoTypes) || weapon.ammoTypes.length === 0) return null;
    if (requestedId) {
      for (let i = 0; i < weapon.ammoTypes.length; i++) {
        if (weapon.ammoTypes[i].id === requestedId) return weapon.ammoTypes[i];
      }
    }
    return weapon.ammoTypes[0];
  }

  function isInherentlySubsonic(weapon, ammoType) {
    if (!weapon || !weapon.super) return false;
    const active = ammoType || resolveAmmoType(weapon, null);
    if (active && active.subsonicOnly) return true;
    const superVel = active && active.super && Number.isFinite(active.super.vel)
      ? active.super.vel
      : (weapon.super.vel + ((active && active.velDeltaSuper) || 0));
    return Boolean(weapon.subsonicOnly) || (Number(superVel) <= SPEED_OF_SOUND);
  }

  function resolveAmmoMode(weapon, requestedMode, ammoType) {
    const mode = AMMO_MODES.indexOf(requestedMode) >= 0 ? requestedMode : 'super';
    if (isInherentlySubsonic(weapon, ammoType)) return 'sub';
    return mode;
  }

  function computeSuppressionMetrics(weapon, requestedMode, wipeIntegrity, wipeWetMode, wetFluid, ammoType) {
    const mode = resolveSuppressorMode(weapon, requestedMode, ammoType);
    const wetMode = WET_MODES.indexOf(wipeWetMode) >= 0 ? wipeWetMode : 'dry';
    const wetLevel = wetFluid === undefined ? 100 : wetFluid;
    const wetFrac = (mode === 'baffles_wipes' && wetMode === 'wet') ? (clampWipeIntegrity(wetLevel) / 100) : 0;

    if (mode === 'none') {
      return {
        mode: 'none',
        blastAtten: 1.0,
        dbReduction: 0,
        gasEscape: 1.0,
        wipeYawBoost: 0,
        wetFrac: 0,
        frpQuench: 0
      };
    }
    if (mode === 'baffles') {
      const isWelrod = weapon.canStyle === 'welrod';
      return {
        mode: 'baffles',
        blastAtten: isWelrod ? 0.19 : 0.24,
        dbReduction: isWelrod ? 20 : 16,
        gasEscape: isWelrod ? 0.22 : 0.28,
        wipeYawBoost: 0,
        wetFrac: 0,
        frpQuench: 0
      };
    }
    const w = clampWipeIntegrity(wipeIntegrity) / 100;
    const isWelrod = weapon.canStyle === 'welrod';
    // Wiped cans trade baffle count/length for front wipe disks: fresh wipes beat full baffles,
    // but fully degraded (0%) dry wipes are louder than a same-length dedicated baffle stack.
    const baseAtten = isWelrod ? (0.25 - 0.195 * w) : (0.31 - 0.22 * w);
    const baseDb = isWelrod ? (16 + 15 * w) : (12 + 13 * w);
    const baseGas = isWelrod ? (0.29 - 0.25 * w) : (0.36 - 0.30 * w);
    return {
      mode: 'baffles_wipes',
      blastAtten: baseAtten * (1 - 0.40 * wetFrac),
      dbReduction: Math.round(baseDb + 5 * wetFrac),
      gasEscape: baseGas * (1 - 0.35 * wetFrac),
      wipeYawBoost: (isWelrod ? 0.018 : 0.025) * w,
      wetFrac: wetFrac,
      frpQuench: 0.85 * wetFrac
    };
  }

  function depleteWetFluid(currentFluid, isSupersonic) {
    const loss = isSupersonic ? 14 : 9;
    return clampWipeIntegrity(currentFluid - loss);
  }

  function computeWipeWearPerShot(weapon, ball, supp) {
    const profile = (ball && ball.bulletProfile) || (weapon && weapon.defaultBulletProfile) || 'fmj_rn';
    const profileMult = BULLET_PROFILE_WEAR[profile] || 1.0;
    const mm = (weapon && weapon.caliberMm) || 7.62;
    const diamFactor = mm >= 11 ? 1.25 : mm >= 9 ? 1.05 : mm <= 6 ? 0.78 : 1.0;
    const gasP = ((weapon && weapon.gasPressure) || 0.7) * ((ball && ball.gasMult) || 1);
    const boreFactor = Math.max(0.55, Math.min(2.1, 0.52 + 0.88 * gasP)) * diamFactor;
    const velFactor = (ball && ball.isSupersonic)
      ? (1.35 + 0.18 * Math.min(2.0, Math.max(0, ball.mach - 1.0)))
      : 0.92;
    const wetLubrication = (supp && (supp.wetFrac || 0) > 0.10) ? (1 - 0.18 * supp.wetFrac) : 1.0;
    const raw = 2.25 * boreFactor * velFactor * profileMult * wetLubrication;
    return Math.max(0.8, Math.min(22.0, Number(raw.toFixed(1))));
  }

  function erodeWipeIntegrity(currentIntegrity, isSupersonicOrWear, weapon, ball, supp) {
    let wear = 2.0;
    if (weapon && ball) {
      wear = computeWipeWearPerShot(weapon, ball, supp);
    } else if (typeof isSupersonicOrWear === 'number' && Number.isFinite(isSupersonicOrWear)) {
      wear = isSupersonicOrWear;
    } else {
      wear = isSupersonicOrWear ? 3.5 : 2.0;
    }
    return clampWipeIntegrity(Number((currentIntegrity - wear).toFixed(1)));
  }

  function computeDropAtDistance(velMs, kDrag, distM) {
    const steps = 60;
    const dx = distM / steps;
    let v = Math.max(20, Number(velMs) || 300);
    let vy = 0;
    let dropM = 0;
    let timeSec = 0;
    for (let i = 0; i < steps; i++) {
      const vNext = Math.max(20, v * Math.exp(-kDrag * dx));
      const vAvg = 0.5 * (v + vNext);
      const dt = dx / vAvg;
      dropM += (vy + 0.5 * GRAVITY_MS2 * dt) * dt;
      vy += GRAVITY_MS2 * dt;
      timeSec += dt;
      v = vNext;
    }
    return {
      dropM: dropM,
      finalVelMs: v,
      flightTimeSec: timeSec
    };
  }

  function computeBallistics(weapon, ammoMode, ammoTypeOrPayload, rangeMeters) {
    const ammoType = resolveAmmoType(weapon, ammoTypeOrPayload);
    const mode = resolveAmmoMode(weapon, ammoMode, ammoType);
    const baseSpec = mode === 'sub' ? weapon.sub : weapon.super;
    const overSpec = ammoType && (mode === 'sub' ? ammoType.sub : ammoType.super);
    let velMs = overSpec && Number.isFinite(overSpec.vel) ? overSpec.vel : baseSpec.vel;
    let massG = overSpec && Number.isFinite(overSpec.massG) ? overSpec.massG : baseSpec.massG;
    if (ammoType) {
      if (mode === 'super') {
        if (Number.isFinite(ammoType.velDeltaSuper)) velMs += ammoType.velDeltaSuper;
        if (Number.isFinite(ammoType.massSuper)) massG = ammoType.massSuper;
      } else {
        if (Number.isFinite(ammoType.velDeltaSub)) velMs += ammoType.velDeltaSub;
        if (Number.isFinite(ammoType.massSub)) massG = ammoType.massSub;
      }
    }
    let kDrag = (ammoType && Number.isFinite(ammoType.kDrag))
      ? ammoType.kDrag
      : (weapon.kDrag || 0.0012);
    if (ammoType && Number.isFinite(ammoType.kDragMult)) {
      kDrag *= ammoType.kDragMult;
    }
    if (!ammoType && weapon.isShotgun && ammoTypeOrPayload === 'slug') {
      massG = 28.4; // 1oz Foster slug
      kDrag = 0.0052;
    }
    const bulletProfile = (ammoType && ammoType.profile) || weapon.defaultBulletProfile || 'fmj_rn';
    const bulletProfileLabel = BULLET_PROFILE_LABELS[bulletProfile] || 'FMJ';
    const payloadKind = (ammoType && ammoType.payloadKind)
      || (weapon.isShotgun ? (ammoTypeOrPayload || 'buckshot') : (weapon.isFlintlock ? 'ball' : 'bullet'));
    const visual = {
      profile: bulletProfile,
      caseStyle: (ammoType && ammoType.caseStyle) || 'brass',
      caseLenScale: (ammoType && Number.isFinite(ammoType.caseLenScale)) ? ammoType.caseLenScale : 1.0,
      tipColor: (ammoType && ammoType.tipColor) || null,
      tipBand: (ammoType && ammoType.tipBand) || null,
      leadNose: Boolean(ammoType && ammoType.leadNose),
      hullColor: (ammoType && ammoType.hullColor) || '#b91c1c',
      hullLight: (ammoType && ammoType.hullLight) || '#ef4444',
      payloadKind: payloadKind,
      isTracer: Boolean(ammoType && ammoType.isTracer)
    };
    const mach = velMs / SPEED_OF_SOUND;
    const isSupersonic = mach > 1.0;
    const machAngleRad = isSupersonic ? Math.asin(1 / mach) : null;
    const machAngleDeg = machAngleRad !== null ? (machAngleRad * 180) / Math.PI : null;
    const energyJ = 0.5 * (massG / 1000) * velMs * velMs;
    const targetRange = RANGE_SCALES.indexOf(rangeMeters) >= 0 ? rangeMeters : 50;
    const dropInfo = computeDropAtDistance(velMs, kDrag, targetRange);
    return {
      ammoMode: mode,
      ammoType: ammoType,
      ammoTypeId: ammoType ? ammoType.id : null,
      caliberLabel: (ammoType && ammoType.caliberLabel) || weapon.caliber,
      bulletProfile: bulletProfile,
      bulletProfileLabel: bulletProfileLabel,
      payloadKind: payloadKind,
      gasMult: (ammoType && Number.isFinite(ammoType.gasMult)) ? ammoType.gasMult : 1.0,
      recoilMult: (ammoType && Number.isFinite(ammoType.recoilMult)) ? ammoType.recoilMult : 1.0,
      isTracer: Boolean(ammoType && ammoType.isTracer),
      visual: visual,
      velMs: velMs,
      massG: massG,
      kDrag: kDrag,
      mach: mach,
      isSupersonic: isSupersonic,
      machAngleRad: machAngleRad,
      machAngleDeg: machAngleDeg,
      energyJ: energyJ,
      dropAtRangeM: dropInfo.dropM,
      finalVelMs: dropInfo.finalVelMs,
      flightTimeSec: dropInfo.flightTimeSec
    };
  }

  function computeRateScaling(effectiveRpm, baseTailDur) {
    const rpm = Math.max(0.1, Math.min(MAX_RPM, Number(effectiveRpm) || 800));
    const dt = 60 / rpm;
    const rateNorm = Math.min(1, Math.max(0, (rpm - 300) / 3700));
    const tailScale = 1.0 - 0.72 * Math.pow(rateNorm, 0.75);
    const bodyScale = 1.0 - 0.52 * Math.pow(rateNorm, 0.8);
    const effectiveTail = baseTailDur * tailScale;
    const overlap = Math.max(1, effectiveTail / dt);
    const crackScale = 1 / Math.pow(overlap, 0.45);
    const bodyScaleGain = 1 / Math.pow(overlap, 0.62);
    const mechScale = Math.max(0, 1 - Math.max(0, (rpm - 900) / 1500));
    const lowMudDb = rateNorm === 0 ? 0 : -5.5 * rateNorm;
    return {
      dt: dt,
      rateNorm: rateNorm,
      tailScale: tailScale,
      bodyScale: bodyScale,
      effectiveTail: effectiveTail,
      overlap: overlap,
      crackScale: crackScale,
      bodyScaleGain: bodyScaleGain,
      mechScale: mechScale,
      lowMudDb: lowMudDb
    };
  }

  function computeAcousticRpm(gapReal, nominalEffRpm, shotStreak, isSingleClick) {
    const nom = Math.max(0.1, Math.min(MAX_RPM, Number(nominalEffRpm) || 800));
    const singleFloor = Math.min(nom, 60);
    if (!Number.isFinite(gapReal) || gapReal >= 0.45 || shotStreak <= 1) {
      return singleFloor;
    }
    const actualRpm = Math.min(nom, 60 / Math.max(0.005, gapReal));
    if (isSingleClick && actualRpm <= 300) {
      return singleFloor;
    }
    if (actualRpm <= singleFloor) {
      return singleFloor;
    }
    const streakBlend = shotStreak === 2 ? 0.55 : 1.0;
    return singleFloor + (actualRpm - singleFloor) * streakBlend;
  }

  function computeShotAudioParams(weapon, suppressorMode, wipeIntegrity, ammoMode, effectiveRpm, timeScale, canOxygen, wipeWetMode, wetFluid, burstOpts) {
    const ammoTypeId = (burstOpts && burstOpts.ammoTypeId) || 'buckshot';
    const ball = computeBallistics(weapon, ammoMode, ammoTypeId);
    const supp = computeSuppressionMetrics(weapon, suppressorMode, wipeIntegrity, wipeWetMode, wetFluid, ball.ammoType);
    const effectiveGas = weapon.gasPressure * (ball.gasMult || 1);
    const isSuppressed = supp.mode !== 'none';
    const baseTail = isSuppressed
      ? Math.max(0.065, weapon.tailDur * (0.34 + 0.22 * (supp.blastAtten / 0.24)))
      : weapon.tailDur;
    const acousticRpm = (burstOpts && Number.isFinite(burstOpts.acousticRpm) && burstOpts.acousticRpm > 0)
      ? burstOpts.acousticRpm
      : effectiveRpm;
    const scale = computeRateScaling(acousticRpm, baseTail);
    const ts = Math.max(0.002, Number(timeScale) || 1);
    const pitchFactor = ts >= 1 ? 1.0 : Math.max(0.55, 1.0 - 0.14 * Math.log10(1 / ts));

    // Propellant charge scaling & suppressor First-Round Pop (FRP) quenched by wet ablative coolant
    const subChargeFactor = ball.isSupersonic
      ? 1.0
      : (weapon.canStyle === 'pistol' || weapon.canStyle === 'smg' || weapon.canStyle === 'welrod' ? 0.88 : weapon.isShotgun ? 0.84 : 0.74);
    const o2 = Math.min(1, Math.max(0, Number(canOxygen) || 0));
    const effectiveO2 = o2 * (1 - (supp.frpQuench || 0));
    const wipeSeal = supp.mode === 'baffles_wipes' ? (clampWipeIntegrity(wipeIntegrity) / 100) : 0;
    const frpModeScale = supp.mode === 'baffles_wipes' ? (1.08 - 0.43 * wipeSeal) : 1.0;
    const frpBoost = isSuppressed
      ? (1.0 + 0.55 * effectiveO2 * frpModeScale)
      : 1.0;

    // 1. Supersonic Sonic Boom / Ballistic Crack (N-Wave shock + broadband air-rip tail; supersonic ONLY)
    const machExcess = ball.isSupersonic ? Math.min(1.0, (ball.mach - 1.0) / 1.4) : 0;
    const machStrength = ball.isSupersonic ? (0.48 + 0.52 * machExcess) : 0;
    const nWavePeak = ball.isSupersonic ? Math.max(0.01, 0.78 * machStrength * scale.crackScale) : 0;
    const airRipPeak = ball.isSupersonic ? Math.max(0.01, 0.52 * machStrength * scale.crackScale) : 0;
    const airRipDur = ball.isSupersonic
      ? Math.max(0.022, (0.048 + 0.032 * machExcess) * (0.45 + 0.55 * scale.tailScale))
      : 0;
    const crackDelay = isSuppressed ? 0.011 : 0.002;

    // 2. Muzzle Uncorking Blast Transient + Chamber Thump (fires on BOTH supersonic & subsonic!)
    const wipeLeak = 1 - clampWipeIntegrity(wipeIntegrity) / 100;
    const wetDamp = 1 - 0.34 * (supp.wetFrac || 0);
    const suppSnapBase = supp.mode === 'baffles'
      ? 0.30
      : ((weapon.canStyle === 'welrod' ? 0.11 + 0.25 * wipeLeak : 0.15 + 0.22 * wipeLeak));
    const muzzleSnapPeak = isSuppressed
      ? Math.max(0.012, suppSnapBase * frpBoost * wetDamp * Math.min(1.1, Math.pow(effectiveGas * subChargeFactor, 0.72)) * scale.crackScale)
      : Math.max(0.02, 0.82 * Math.min(1.15, Math.pow(effectiveGas * subChargeFactor, 0.72)) * scale.crackScale);
    const muzzleSnapStartHz = (isSuppressed ? (supp.mode === 'baffles' ? 2300 : (1650 + 950 * wipeLeak)) * frpBoost : 6200) * pitchFactor;
    const muzzleSnapEndHz = (isSuppressed ? 340 : 480) * pitchFactor;
    const muzzleSnapDur = Math.max(0.018, (isSuppressed ? 0.026 : 0.044) * (0.55 + 0.45 * scale.tailScale));

    const blastFactor = supp.blastAtten * effectiveGas * subChargeFactor * frpBoost;
    const thumpPeak = Math.max(0.004, 0.68 * blastFactor * scale.bodyScaleGain);
    const thumpDur = Math.max(0.016, (isSuppressed ? 0.026 : (weapon.isShotgun ? 0.095 : 0.064)) * scale.bodyScale);
    const tailPeak = Math.max(0.004, 0.74 * Math.min(1.15, blastFactor) * scale.bodyScaleGain);
    const tailDur = Math.max(0.030, scale.effectiveTail);
    const tailStartHz = (isSuppressed ? 520 + 420 * (supp.blastAtten / 0.24) : 2400) * pitchFactor;
    const tailEndHz = (isSuppressed ? 140 : 185) * pitchFactor;

    // 3. Suppressor Gas Bleed & Wet Ablative Vapor Hiss
    const bleedPeak = isSuppressed
      ? Math.max(0.008, 0.24 * (0.50 + 0.50 * (supp.gasEscape / 0.28)) * frpBoost * scale.bodyScaleGain)
      : 0;
    const bleedDur = isSuppressed ? (0.028 + 0.022 * (supp.gasEscape / 0.28)) : 0;
    const wetSteamPeak = (supp.wetFrac || 0) > 0.05
      ? Math.max(0.01, 0.11 * supp.wetFrac * scale.bodyScaleGain)
      : 0;
    const wetSteamDur = 0.048;

    // 4. Two-Phase Metallic Steel Bolt / Slide Cycle (Welrod firing-pin tick, bolt-action rifle throw, revolver DA click, M1 Garand en-bloc PING)
    const isHyper = Boolean(burstOpts && burstOpts.isHyperburst);
    const isFinalHyper = isHyper && burstOpts.burstTotal > 1 && burstOpts.burstStep >= burstOpts.burstTotal;
    const effMechScale = isHyper ? Math.max(scale.mechScale, 0.96) : scale.mechScale;
    const effMechCrack = isHyper ? Math.max(scale.crackScale, 0.82) : scale.crackScale;
    const hasAutoMech = !weapon.isRotary && !weapon.isFlintlock && !weapon.isBoltAction && !weapon.isRevolver;
    const mechRearPeak = weapon.isBoltAction
      ? (scale.mechScale > 0.05 ? Math.max(0.005, 0.075 * scale.mechScale * scale.crackScale) : 0)
      : weapon.isRevolver
        ? (scale.mechScale > 0.05 ? Math.max(0.005, 0.065 * scale.mechScale * scale.crackScale) : 0)
        : (hasAutoMech && effMechScale > 0.05
          ? Math.max(
              0.006,
              (isSuppressed ? (isHyper ? 0.44 : 0.42) : (isHyper ? 0.28 : 0.20)) *
                (isFinalHyper ? 1.12 : 1.0) *
                effMechScale *
                effMechCrack
            )
          : 0);
    const mechFwdPeak = hasAutoMech && (isHyper || acousticRpm <= 1050) && effMechScale > 0.05
      ? mechRearPeak * (isFinalHyper ? 0.85 : 0.75)
      : 0;
    const boltCyclePeak = (weapon.hasManualBoltSound && effectiveRpm <= 120)
      ? Math.max(0.015, 0.22 * scale.crackScale)
      : 0;
    const garandPingPeak = (weapon.hasGarandPing && effectiveRpm <= 600)
      ? Math.max(0.02, 0.11 * scale.crackScale)
      : 0;

    // 5. Two-Stage Flintlock Pan Spark & Priming Powder Hiss -> +22ms Black-Powder Boom
    const ignitionDelay = weapon.isFlintlock ? (effectiveRpm > 900 ? 0.006 : 0.022) : 0;
    const panSparkPeak = weapon.isFlintlock ? Math.max(0.02, 0.24 * scale.crackScale) : 0;
    const panFizzPeak = weapon.isFlintlock ? Math.max(0.015, 0.19 * scale.crackScale) : 0;
    const panDur = weapon.isFlintlock ? Math.max(0.008, ignitionDelay + 0.006) : 0;

    return {
      supp: supp,
      ball: ball,
      scale: scale,
      acousticRpm: acousticRpm,
      pitchFactor: pitchFactor,
      subChargeFactor: subChargeFactor,
      frpBoost: frpBoost,
      nWavePeak: nWavePeak,
      airRipPeak: airRipPeak,
      airRipDur: airRipDur,
      crackDelay: crackDelay,
      muzzleSnapPeak: muzzleSnapPeak,
      muzzleSnapStartHz: muzzleSnapStartHz,
      muzzleSnapEndHz: muzzleSnapEndHz,
      muzzleSnapDur: muzzleSnapDur,
      thumpPeak: thumpPeak,
      thumpDur: thumpDur,
      tailPeak: tailPeak,
      tailDur: tailDur,
      tailStartHz: tailStartHz,
      tailEndHz: tailEndHz,
      bleedPeak: bleedPeak,
      bleedDur: bleedDur,
      wetSteamPeak: wetSteamPeak,
      wetSteamDur: wetSteamDur,
      mechRearPeak: mechRearPeak,
      mechFwdPeak: mechFwdPeak,
      boltCyclePeak: boltCyclePeak,
      garandPingPeak: garandPingPeak,
      ignitionDelay: ignitionDelay,
      panSparkPeak: panSparkPeak,
      panFizzPeak: panFizzPeak,
      panDur: panDur
    };
  }

  function computeNextReadyTime(now, lastShotTime, effRpm) {
    const dt = 60 / Math.max(0.1, effRpm);
    const minStart = now + 0.004;
    if (!Number.isFinite(lastShotTime)) return minStart;
    return Math.max(minStart, lastShotTime + dt);
  }

  function computeCycleReadiness(simClockSec, nextReadySimSec, timeScale, nowReal) {
    const ts = Math.max(0.0005, Number(timeScale) || 1);
    const remSim = Number.isFinite(nextReadySimSec) ? Math.max(0, nextReadySimSec - simClockSec) : 0;
    const remReal = remSim / ts;
    return {
      ready: remSim <= 1e-6,
      remSim: remSim,
      remReal: remReal,
      nextRealTime: nowReal + Math.max(0.004, remReal)
    };
  }

  function computeBurstStepRpm(weapon, baseRpm) {
    if (!weapon || !Number.isFinite(weapon.burstRpm) || weapon.burstRpm <= 0) {
      return clampRpm(baseRpm);
    }
    const baseDef = Math.max(1, Number(weapon.defaultRpm) || 600);
    const scaled = Math.round(weapon.burstRpm * (clampRpm(baseRpm) / baseDef));
    return clampRpm(scaled);
  }

  function resolveActiveCycle(simClockSec, cycleEvents, fallbackLastSim, fallbackDurSim, fallbackNextReadySim) {
    const inactive = {
      active: false,
      prog: 0,
      startSimSec: -Infinity,
      durSim: 0,
      endSimSec: -Infinity,
      burstStep: 0,
      burstTotal: 0,
      isHyperburst: false,
      isRechamber: false,
      rechamberLabel: '',
      prevAmmo: null,
      nextAmmo: null,
      activeRpm: 0
    };
    if (Array.isArray(cycleEvents) && cycleEvents.length > 0) {
      for (let i = cycleEvents.length - 1; i >= 0; i--) {
        const ev = cycleEvents[i];
        if (ev && ev.startSimSec <= simClockSec) {
          if (simClockSec < ev.endSimSec && ev.durSim > 0) {
            const prog = Math.min(1, Math.max(0, (simClockSec - ev.startSimSec) / ev.durSim));
            const active = (ev.burstStep > 1 || ev.isRechamber ? prog >= 0 : prog > 0) && prog < 0.999;
            return {
              active: active,
              prog: prog,
              startSimSec: ev.startSimSec,
              durSim: ev.durSim,
              endSimSec: ev.endSimSec,
              burstStep: ev.burstStep || 0,
              burstTotal: ev.burstTotal || 0,
              isHyperburst: Boolean(ev.isHyperburst),
              isRechamber: Boolean(ev.isRechamber),
              rechamberLabel: ev.rechamberLabel || '',
              prevAmmo: ev.prevAmmo || null,
              nextAmmo: ev.nextAmmo || null,
              activeRpm: ev.activeRpm || 0
            };
          }
          return inactive;
        }
      }
      return inactive;
    }
    if (
      Number.isFinite(fallbackLastSim) &&
      Number.isFinite(fallbackNextReadySim) &&
      fallbackNextReadySim > simClockSec &&
      simClockSec >= fallbackLastSim
    ) {
      const dur = Math.max(0.001, fallbackDurSim || (fallbackNextReadySim - fallbackLastSim));
      const prog = Math.min(1, Math.max(0, (simClockSec - fallbackLastSim) / dur));
      return {
        active: prog > 0 && prog < 0.999,
        prog: prog,
        startSimSec: fallbackLastSim,
        durSim: dur,
        endSimSec: fallbackNextReadySim,
        burstStep: 0,
        burstTotal: 0,
        isHyperburst: false,
        isRechamber: false,
        rechamberLabel: '',
        prevAmmo: null,
        nextAmmo: null,
        activeRpm: 0
      };
    }
    return inactive;
  }

  function computeFloatingCarriageFrac(kin) {
    if (!kin || !kin.active) return 0;
    if (kin.isHyperburst && kin.burstTotal > 1 && kin.burstStep >= 1) {
      const total = kin.burstTotal;
      const step = Math.min(total, kin.burstStep);
      const p = Math.min(1, Math.max(0, kin.prog || 0));
      const base = (step - 1) / total;
      if (step < total) {
        const next = step / total;
        const ramp = p < 0.12
          ? (p / 0.12) * 0.15
          : 0.15 + 0.85 * Math.sin(Math.min(1, (p - 0.12) / 0.88) * (Math.PI * 0.5));
        return base + (next - base) * ramp;
      }
      if (p < 0.28) {
        return base + (1 - base) * Math.sin((p / 0.28) * (Math.PI * 0.5));
      }
      if (p < 0.36) return 1.0;
      if (p < 0.94) {
        return Math.cos(((p - 0.36) / 0.58) * (Math.PI * 0.5));
      }
      return 0;
    }
    return Math.max(0, Math.min(1, kin.stroke || 0));
  }

  function transformMuzzlePoint(x, y, pivotX, pivotY, recoilX, climbAngle) {
    const dx = x - pivotX;
    const dy = y - pivotY;
    const ang = -climbAngle;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    return {
      x: pivotX + recoilX + dx * cosA - dy * sinA,
      y: pivotY + dx * sinA + dy * cosA
    };
  }

  function buildSoftLimiterCurve() {
    const curve = new Float32Array(LIMITER_CURVE_SIZE);
    const mid = (LIMITER_CURVE_SIZE - 1) / 2;
    for (let i = 0; i < LIMITER_CURVE_SIZE; i++) {
      if (i === mid) {
        curve[i] = 0;
      } else {
        const u = (2 * i) / (LIMITER_CURVE_SIZE - 1) - 1;
        const x = u * DRIVE_HEADROOM;
        curve[i] = LIMITER_CEILING * Math.tanh(x / LIMITER_CEILING);
      }
    }
    return curve;
  }

  // --- Anti-Clipping Physically Coupled Web Audio Engine ---
  class BallisticsAudioEngine {
    constructor() {
      this.ctx = null;
      this.voiceMixBus = null;
      this.dcBlocker = null;
      this.lowMudFilter = null;
      this.busCompressor = null;
      this.preLimitAtten = null;
      this.softLimiter = null;
      this.masterGain = null;
      this.analyser = null;

      this.rotaryOsc = null;
      this.rotaryGain = null;

      this.whiteNoiseBuf = null;
      this.pinkNoiseBuf = null;
      this.nWaveBuf = null;
      this.activeVoices = [];
      this.timeDomainData = null;

      this.volume = 0.78;
      this.muted = false;
      this.lastPeakLinear = 0;
      this.lastPeakDb = -Infinity;
      this.clipHoldTimer = 0;
      this.garandShotCounter = 0;
      this._coldStartLeadPending = false;
    }

    ensureStarted() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      let coldStart = false;
      if (!this.ctx) {
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        this._buildMasterBus();
        this._buildNoiseBuffers();
        this._buildRotaryWhine();
        coldStart = true;
      }

      if (this.ctx.state !== 'running') {
        coldStart = true;
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(function () {});
        }
      } else if (this.ctx.currentTime < 0.04) {
        coldStart = true;
      }

      if (coldStart) {
        this._coldStartLeadPending = true;
      }
      return this.ctx;
    }

    consumeStartLeadSec() {
      if (this._coldStartLeadPending) {
        this._coldStartLeadPending = false;
        return 0.030;
      }
      return 0.004;
    }

    _buildMasterBus() {
      const ctx = this.ctx;
      this.voiceMixBus = ctx.createGain();
      this.voiceMixBus.gain.value = 1.0;

      this.dcBlocker = ctx.createBiquadFilter();
      this.dcBlocker.type = 'highpass';
      this.dcBlocker.frequency.value = 34;
      this.dcBlocker.Q.value = 0.707;

      this.lowMudFilter = ctx.createBiquadFilter();
      this.lowMudFilter.type = 'lowshelf';
      this.lowMudFilter.frequency.value = 120;
      this.lowMudFilter.gain.value = 0;

      this.busCompressor = ctx.createDynamicsCompressor();
      this.busCompressor.threshold.value = -10;
      this.busCompressor.knee.value = 10;
      this.busCompressor.ratio.value = 4.5;
      this.busCompressor.attack.value = 0.004;
      this.busCompressor.release.value = 0.045;

      this.preLimitAtten = ctx.createGain();
      this.preLimitAtten.gain.value = 1 / DRIVE_HEADROOM;

      this.softLimiter = ctx.createWaveShaper();
      this.softLimiter.curve = buildSoftLimiterCurve();
      this.softLimiter.oversample = '4x';

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.45;
      this.timeDomainData = new Float32Array(this.analyser.fftSize);

      this.voiceMixBus.connect(this.dcBlocker);
      this.dcBlocker.connect(this.lowMudFilter);
      this.lowMudFilter.connect(this.busCompressor);
      this.busCompressor.connect(this.preLimitAtten);
      this.preLimitAtten.connect(this.softLimiter);
      this.softLimiter.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(ctx.destination);
    }

    _buildNoiseBuffers() {
      const ctx = this.ctx;
      const sr = ctx.sampleRate;
      const length = Math.floor(sr * 2.0);

      const whiteBuf = ctx.createBuffer(1, length, sr);
      const white = whiteBuf.getChannelData(0);
      let sumW = 0;
      for (let i = 0; i < length; i++) {
        const v = Math.random() * 2 - 1;
        white[i] = v;
        sumW += v;
      }
      const meanW = sumW / length;
      let maxW = 0;
      for (let i = 0; i < length; i++) {
        white[i] -= meanW;
        const a = Math.abs(white[i]);
        if (a > maxW) maxW = a;
      }
      const normW = maxW > 0 ? 0.95 / maxW : 1;
      for (let i = 0; i < length; i++) white[i] *= normW;
      this.whiteNoiseBuf = whiteBuf;

      const pinkBuf = ctx.createBuffer(1, length, sr);
      const pink = pinkBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      let sumP = 0;
      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
        b6 = w * 0.115926;
        pink[i] = out;
        sumP += out;
      }
      const meanP = sumP / length;
      let maxP = 0;
      for (let i = 0; i < length; i++) {
        pink[i] -= meanP;
        const a = Math.abs(pink[i]);
        if (a > maxP) maxP = a;
      }
      const normP = maxP > 0 ? 0.95 / maxP : 1;
      for (let i = 0; i < length; i++) pink[i] *= normP;
      this.pinkNoiseBuf = pinkBuf;

      // Physical bipolar N-Wave shock pulse buffer (~12 ms, zero-DC, peak 0.95)
      const nLen = Math.max(256, Math.floor(sr * 0.012));
      const nBuf = ctx.createBuffer(1, nLen, sr);
      const nData = nBuf.getChannelData(0);
      let sumN = 0;
      for (let i = 0; i < nLen; i++) {
        const t = i / sr;
        let v = 0;
        if (t < 0.00008) {
          v = t / 0.00008;
        } else if (t < 0.00068) {
          v = 1.0 - 2.0 * ((t - 0.00008) / 0.00060);
        } else if (t < 0.00078) {
          v = -1.0 + 1.12 * ((t - 0.00068) / 0.00010);
        } else if (t < 0.0048) {
          const dtAir = t - 0.00078;
          const fade = Math.max(0, 1 - dtAir / 0.00402);
          v = 0.12 * Math.exp(-950 * dtAir) * Math.cos(2 * Math.PI * 1650 * dtAir) * fade;
        }
        nData[i] = v;
        sumN += v;
      }
      const meanN = sumN / nLen;
      let maxN = 0;
      for (let i = 0; i < nLen; i++) {
        nData[i] -= meanN;
        const a = Math.abs(nData[i]);
        if (a > maxN) maxN = a;
      }
      const normN = maxN > 0 ? 0.95 / maxN : 1;
      for (let i = 0; i < nLen; i++) nData[i] *= normN;
      this.nWaveBuf = nBuf;
    }

    _buildRotaryWhine() {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 180;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 600;
      lp.Q.value = 1.2;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.voiceMixBus);
      osc.start();

      this.rotaryOsc = osc;
      this.rotaryGain = gain;
    }

    updateRotaryDrive(isRotary, spinSpeed, timeScale) {
      if (!this.ctx || !this.rotaryOsc || !this.rotaryGain) return;
      const now = this.ctx.currentTime;
      if (!isRotary || spinSpeed < 0.5) {
        this.rotaryGain.gain.setTargetAtTime(0, now, 0.05);
        return;
      }
      const normSpin = Math.min(1, spinSpeed / 55);
      const freq = (180 + normSpin * 340) * (timeScale < 1 ? 0.72 : 1.0);
      const targetGain = 0.012 + normSpin * 0.024;
      this.rotaryOsc.frequency.setTargetAtTime(freq, now, 0.03);
      this.rotaryGain.gain.setTargetAtTime(targetGain, now, 0.04);
    }

    setVolume(val) {
      this.volume = clampVolume(val);
      this._syncMasterGain();
    }

    setMuted(isMuted) {
      this.muted = Boolean(isMuted);
      this._syncMasterGain();
    }

    _syncMasterGain() {
      if (!this.ctx || !this.masterGain) return;
      const target = this.muted ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.012);
    }

    updateRateFilter(acousticRpm, atTime) {
      if (!this.ctx || !this.lowMudFilter) return;
      const now = Number.isFinite(atTime) ? Math.max(this.ctx.currentTime, atTime) : this.ctx.currentTime;
      const rateNorm = Math.min(1, Math.max(0, ((Number(acousticRpm) || 0) - 300) / 3700));
      const targetDb = -5.5 * rateNorm;
      if (rateNorm === 0) {
        this.lowMudFilter.gain.cancelScheduledValues(now);
        this.lowMudFilter.gain.setTargetAtTime(0, now, 0.005);
      } else {
        this.lowMudFilter.gain.setTargetAtTime(targetDb, now, 0.015);
      }
    }

    getActiveVoiceCount() {
      if (!this.ctx) return 0;
      const now = this.ctx.currentTime;
      let count = 0;
      for (let i = 0; i < this.activeVoices.length; i++) {
        if (this.activeVoices[i].endTime > now) count++;
      }
      return count;
    }

    _pruneAndStealVoices(when) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      while (this.activeVoices.length > 0 && this.activeVoices[0].endTime <= now - 0.02) {
        this.activeVoices.shift();
      }

      while (this.activeVoices.length >= MAX_VOICES) {
        const oldest = this.activeVoices.shift();
        const stealTime = Math.max(now, Math.min(when, now + 0.02));
        try {
          oldest.voiceGain.gain.cancelScheduledValues(stealTime);
          oldest.voiceGain.gain.setValueAtTime(
            Math.max(0.0001, oldest.voiceGain.gain.value || 0.2),
            stealTime
          );
          oldest.voiceGain.gain.setTargetAtTime(0.0001, stealTime, 0.002);
          for (let i = 0; i < oldest.stopNodes.length; i++) {
            try {
              oldest.stopNodes[i].stop(stealTime + 0.015);
            } catch (_) {}
          }
        } catch (_) {}
      }
    }

    triggerShot(when, params) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const t0 = Math.max(when, ctx.currentTime + 0.001);
      const weapon = params.weapon;
    const hasAcoustic = Number.isFinite(params.acousticRpm) && params.acousticRpm > 0;
      const hasAmmoType = Boolean(params.ammoTypeId);
      const burstOpts = (params.isHyperburst || hasAcoustic || hasAmmoType)
        ? {
            isHyperburst: Boolean(params.isHyperburst),
            burstStep: params.burstStep || 0,
            burstTotal: params.burstTotal || 0,
            cycleDurReal: params.cycleDurReal || 0,
            acousticRpm: hasAcoustic ? params.acousticRpm : undefined,
            ammoTypeId: params.ammoTypeId || undefined
          }
        : null;
      const ap = computeShotAudioParams(
        weapon,
        params.suppressorMode,
        params.wipeIntegrity,
        params.ammoMode,
        params.effectiveRpm,
        params.timeScale,
        params.canOxygen,
        params.wipeWetMode,
        params.wetFluid,
        burstOpts
      );

      this._pruneAndStealVoices(t0);

      const jitter = function (spread) {
        return 1 + (Math.random() * 2 - 1) * spread;
      };

      const voiceGain = ctx.createGain();
      voiceGain.gain.value = 0.48 * jitter(0.05);

      let outputNode = voiceGain;
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.value = (Math.random() * 2 - 1) * 0.06;
        voiceGain.connect(panner);
        panner.connect(this.voiceMixBus);
        outputNode = panner;
      } else {
        voiceGain.connect(this.voiceMixBus);
      }

      const stopNodes = [];
      const nodesToDisconnect = [voiceGain];
      if (outputNode !== voiceGain) nodesToDisconnect.push(outputNode);

      const tFire = t0 + (ap.ignitionDelay || 0);
      let voiceEndTime = tFire + 0.05;
      let longestSource = null;
      const trackEnd = function (src, endTime) {
        if (!longestSource || endTime > voiceEndTime) {
          voiceEndTime = endTime;
          longestSource = src;
        }
      };

      // Layer 0 (Flintlock only): Pan Spark + Priming Powder Fizz at t0 before tFire boom
      if (ap.panSparkPeak > 0) {
        this._triggerMetallicClack(
          ctx,
          t0,
          ap.panSparkPeak * jitter(0.05),
          4150 * ap.pitchFactor * jitter(0.04),
          7900 * ap.pitchFactor * jitter(0.04),
          0.006,
          voiceGain,
          stopNodes,
          trackEnd
        );
        const panSrc = ctx.createBufferSource();
        panSrc.buffer = this.whiteNoiseBuf;
        const panBp = ctx.createBiquadFilter();
        panBp.type = 'bandpass';
        panBp.frequency.setValueAtTime(3800 * ap.pitchFactor, t0);
        panBp.frequency.exponentialRampToValueAtTime(2100 * ap.pitchFactor, t0 + ap.panDur);
        panBp.Q.value = 0.9;
        const panGain = ctx.createGain();
        panGain.gain.setValueAtTime(0.0001, t0 + 0.001);
        panGain.gain.linearRampToValueAtTime(ap.panFizzPeak * jitter(0.06), t0 + 0.004);
        panGain.gain.exponentialRampToValueAtTime(0.0001, t0 + ap.panDur);
        panGain.gain.linearRampToValueAtTime(0, t0 + ap.panDur + 0.003);
        panSrc.connect(panBp);
        panBp.connect(panGain);
        panGain.connect(voiceGain);
        panSrc.start(t0 + 0.001, Math.random() * 1.4, ap.panDur + 0.006);
        panSrc.stop(t0 + ap.panDur + 0.005);
        stopNodes.push(panSrc);
        trackEnd(panSrc, t0 + ap.panDur + 0.005);
      }

      // Layer 1a & 1b: Supersonic Sonic Boom (Bipolar N-Wave shock + Broadband Air-Rip whip tail)
      if (ap.nWavePeak > 0 && this.nWaveBuf) {
        const tCrack = tFire + ap.crackDelay + Math.random() * 0.002;
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = this.nWaveBuf;
        nSrc.playbackRate.value = (0.76 + 0.26 * Math.min(2.8, ap.ball.mach)) * ap.pitchFactor * jitter(0.06);

        const nHp = ctx.createBiquadFilter();
        nHp.type = 'highpass';
        nHp.frequency.value = 260;
        nHp.Q.value = 0.7;

        const nPresence = ctx.createBiquadFilter();
        nPresence.type = 'peaking';
        nPresence.frequency.value = 2200 * ap.pitchFactor;
        nPresence.Q.value = 0.8;
        nPresence.gain.value = 3.0;

        const nGain = ctx.createGain();
        const nDur = 0.011;
        nGain.gain.setValueAtTime(0.0001, tCrack);
        nGain.gain.linearRampToValueAtTime(ap.nWavePeak * jitter(0.05), tCrack + 0.0004);
        nGain.gain.setValueAtTime(ap.nWavePeak * 0.9, tCrack + 0.004);
        nGain.gain.linearRampToValueAtTime(0, tCrack + nDur);

        nSrc.connect(nHp);
        nHp.connect(nPresence);
        nPresence.connect(nGain);
        nGain.connect(voiceGain);
        nSrc.start(tCrack);
        nSrc.stop(tCrack + nDur + 0.002);
        stopNodes.push(nSrc);
        trackEnd(nSrc, tCrack + nDur + 0.002);

        // Broadband sweeping air-rip whip tail
        const ripSrc = ctx.createBufferSource();
        ripSrc.buffer = this.whiteNoiseBuf;

        const ripFilter = ctx.createBiquadFilter();
        ripFilter.type = 'bandpass';
        ripFilter.Q.value = 0.55;
        ripFilter.frequency.setValueAtTime(3600 * ap.pitchFactor * jitter(0.05), tCrack);
        ripFilter.frequency.exponentialRampToValueAtTime(
          Math.max(400, 950 * ap.pitchFactor),
          tCrack + ap.airRipDur
        );

        const ripGain = ctx.createGain();
        ripGain.gain.setValueAtTime(0.0001, tCrack);
        ripGain.gain.linearRampToValueAtTime(ap.airRipPeak * jitter(0.05), tCrack + 0.001);
        ripGain.gain.exponentialRampToValueAtTime(0.0001, tCrack + ap.airRipDur);
        ripGain.gain.linearRampToValueAtTime(0, tCrack + ap.airRipDur + 0.004);

        ripSrc.connect(ripFilter);
        ripFilter.connect(ripGain);
        ripGain.connect(voiceGain);
        ripSrc.start(tCrack, Math.random() * 1.4, ap.airRipDur + 0.008);
        ripSrc.stop(tCrack + ap.airRipDur + 0.006);
        stopNodes.push(ripSrc);
        trackEnd(ripSrc, tCrack + ap.airRipDur + 0.006);
      }

      // Layer 2c: Muzzle Uncorking Shock Transient (fires on BOTH Supersonic & Subsonic!)
      if (ap.muzzleSnapPeak > 0) {
        const snapSrc = ctx.createBufferSource();
        snapSrc.buffer = this.whiteNoiseBuf;

        const snapHp = ctx.createBiquadFilter();
        snapHp.type = 'highpass';
        snapHp.frequency.value = 320 * ap.pitchFactor;
        snapHp.Q.value = 0.7;

        const snapLp = ctx.createBiquadFilter();
        snapLp.type = 'lowpass';
        snapLp.Q.value = 0.85;
        snapLp.frequency.setValueAtTime(ap.muzzleSnapStartHz * jitter(0.06), tFire);
        snapLp.frequency.exponentialRampToValueAtTime(
          Math.max(120, ap.muzzleSnapEndHz * jitter(0.05)),
          tFire + ap.muzzleSnapDur
        );

        const snapGain = ctx.createGain();
        snapGain.gain.setValueAtTime(0.0001, tFire);
        snapGain.gain.linearRampToValueAtTime(ap.muzzleSnapPeak * jitter(0.05), tFire + 0.0005);
        snapGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.muzzleSnapDur);
        snapGain.gain.linearRampToValueAtTime(0, tFire + ap.muzzleSnapDur + 0.004);

        snapSrc.connect(snapHp);
        snapHp.connect(snapLp);
        snapLp.connect(snapGain);
        snapGain.connect(voiceGain);
        snapSrc.start(tFire, Math.random() * 1.4, ap.muzzleSnapDur + 0.008);
        snapSrc.stop(tFire + ap.muzzleSnapDur + 0.006);
        stopNodes.push(snapSrc);
        trackEnd(snapSrc, tFire + ap.muzzleSnapDur + 0.006);
      }

      // Layer 2a: Chamber Blast Thump (pitch-swept oscillator, attenuated proportionally when suppressed)
      const thumpOsc = ctx.createOscillator();
      thumpOsc.type = weapon.isRotary ? 'sawtooth' : 'triangle';
      const startHz = weapon.thumpBaseHz * ap.pitchFactor * jitter(0.06);
      const endHz = (weapon.isShotgun ? 32 : weapon.isBlackPowder ? 28 : 42) * ap.pitchFactor * jitter(0.05);
      thumpOsc.frequency.setValueAtTime(startHz, tFire);
      thumpOsc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), tFire + ap.thumpDur);

      let thumpNode = thumpOsc;
      if (weapon.isRotary || ap.supp.mode !== 'none') {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = ap.supp.mode !== 'none' ? 230 : 280;
        lp.Q.value = 0.8;
        thumpOsc.connect(lp);
        thumpNode = lp;
      }

      const thumpGain = ctx.createGain();
      thumpGain.gain.setValueAtTime(0.0001, tFire);
      thumpGain.gain.linearRampToValueAtTime(ap.thumpPeak * jitter(0.05), tFire + 0.0022);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.thumpDur);
      thumpGain.gain.linearRampToValueAtTime(0, tFire + ap.thumpDur + 0.004);

      thumpNode.connect(thumpGain);
      thumpGain.connect(voiceGain);
      thumpOsc.start(tFire);
      thumpOsc.stop(tFire + ap.thumpDur + 0.006);
      stopNodes.push(thumpOsc);
      trackEnd(thumpOsc, tFire + ap.thumpDur + 0.006);

      // Layer 2b: Muzzle Blast Body & Outdoor Tail
      const tailSrc = ctx.createBufferSource();
      tailSrc.buffer = this.pinkNoiseBuf;

      const tailFilter = ctx.createBiquadFilter();
      tailFilter.type = 'lowpass';
      tailFilter.Q.value = 0.7;
      tailFilter.frequency.setValueAtTime(ap.tailStartHz * jitter(0.06), tFire);
      tailFilter.frequency.exponentialRampToValueAtTime(
        Math.max(80, ap.tailEndHz * jitter(0.05)),
        tFire + ap.tailDur
      );

      const tailGain = ctx.createGain();
      tailGain.gain.setValueAtTime(0.0001, tFire);
      tailGain.gain.linearRampToValueAtTime(ap.tailPeak * jitter(0.05), tFire + 0.0025);
      tailGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.tailDur);
      tailGain.gain.linearRampToValueAtTime(0, tFire + ap.tailDur + 0.004);

      tailSrc.connect(tailFilter);
      tailFilter.connect(tailGain);
      tailGain.connect(voiceGain);
      tailSrc.start(tFire, Math.random() * 1.4, ap.tailDur + 0.008);
      tailSrc.stop(tFire + ap.tailDur + 0.006);
      stopNodes.push(tailSrc);
      trackEnd(tailSrc, tFire + ap.tailDur + 0.006);

      // Layer 3: Suppressor Baffle Gas Bleed (airy high-passed puff)
      if (ap.bleedPeak > 0) {
        const bleedSrc = ctx.createBufferSource();
        bleedSrc.buffer = this.pinkNoiseBuf;

        const bleedHp = ctx.createBiquadFilter();
        bleedHp.type = 'highpass';
        bleedHp.frequency.value = 1200 * ap.pitchFactor;
        bleedHp.Q.value = 0.7;

        const bleedBp = ctx.createBiquadFilter();
        bleedBp.type = 'bandpass';
        bleedBp.frequency.value = (1950 + 350 * (ap.supp.gasEscape / 0.28)) * ap.pitchFactor;
        bleedBp.Q.value = 1.05;

        const bleedGain = ctx.createGain();
        bleedGain.gain.setValueAtTime(0.0001, tFire + 0.002);
        bleedGain.gain.linearRampToValueAtTime(ap.bleedPeak * jitter(0.06), tFire + 0.005);
        bleedGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.bleedDur);
        bleedGain.gain.linearRampToValueAtTime(0, tFire + ap.bleedDur + 0.004);

        bleedSrc.connect(bleedHp);
        bleedHp.connect(bleedBp);
        bleedBp.connect(bleedGain);
        bleedGain.connect(voiceGain);
        bleedSrc.start(tFire + 0.002, Math.random() * 1.4, ap.bleedDur + 0.008);
        bleedSrc.stop(tFire + ap.bleedDur + 0.006);
        stopNodes.push(bleedSrc);
        trackEnd(bleedSrc, tFire + ap.bleedDur + 0.006);
      }

      // Layer 3b: Wet Wipe Ablative Vapor Steam Hiss (cool evaporative whisper)
      if (ap.wetSteamPeak > 0) {
        const stmSrc = ctx.createBufferSource();
        stmSrc.buffer = this.whiteNoiseBuf;

        const stmBp = ctx.createBiquadFilter();
        stmBp.type = 'bandpass';
        stmBp.frequency.setValueAtTime(5200 * ap.pitchFactor, tFire);
        stmBp.frequency.exponentialRampToValueAtTime(2600 * ap.pitchFactor, tFire + ap.wetSteamDur);
        stmBp.Q.value = 0.85;

        const stmGain = ctx.createGain();
        stmGain.gain.setValueAtTime(0.0001, tFire + 0.003);
        stmGain.gain.linearRampToValueAtTime(ap.wetSteamPeak * jitter(0.05), tFire + 0.008);
        stmGain.gain.exponentialRampToValueAtTime(0.0001, tFire + ap.wetSteamDur);
        stmGain.gain.linearRampToValueAtTime(0, tFire + ap.wetSteamDur + 0.004);

        stmSrc.connect(stmBp);
        stmBp.connect(stmGain);
        stmGain.connect(voiceGain);
        stmSrc.start(tFire + 0.003, Math.random() * 1.4, ap.wetSteamDur + 0.008);
        stmSrc.stop(tFire + ap.wetSteamDur + 0.006);
        stopNodes.push(stmSrc);
        trackEnd(stmSrc, tFire + ap.wetSteamDur + 0.006);
      }

      // Layer 4: Two-Phase Metallic Steel Bolt / Slide Cycle (Welrod firing-pin tick + bolt-action rifle throw)
      if (ap.mechRearPeak > 0) {
        if (weapon.isBoltAction) {
          this._triggerMetallicClack(
            ctx,
            tFire,
            ap.mechRearPeak * jitter(0.05),
            4900 * ap.pitchFactor * jitter(0.03),
            8200 * ap.pitchFactor * jitter(0.03),
            0.004,
            voiceGain,
            stopNodes,
            trackEnd
          );
          if (ap.boltCyclePeak > 0) {
            const cycleDt = (Number.isFinite(params.cycleDurReal) && params.cycleDurReal > 0)
              ? params.cycleDurReal
              : (60 / Math.max(0.1, Number(params.effectiveRpm) || 60));
            const tLift = tFire + Math.min(0.22, cycleDt * 0.28);
            const tLock = tFire + Math.min(0.46, cycleDt * 0.62);
            this._triggerMetallicClack(
              ctx,
              tLift,
              ap.boltCyclePeak * jitter(0.05),
              2950 * ap.pitchFactor * jitter(0.04),
              5800 * ap.pitchFactor * jitter(0.04),
              0.011,
              voiceGain,
              stopNodes,
              trackEnd
            );
            this._triggerMetallicClack(
              ctx,
              tLock,
              ap.boltCyclePeak * 0.85 * jitter(0.05),
              3500 * ap.pitchFactor * jitter(0.04),
              6700 * ap.pitchFactor * jitter(0.04),
              0.010,
              voiceGain,
              stopNodes,
              trackEnd
            );
          }
        } else {
          const isHyper = Boolean(params.isHyperburst);
          const isFinalHyper = isHyper && (params.burstTotal || 0) > 1 && (params.burstStep || 0) >= (params.burstTotal || 0);
          const mechDt = (Number.isFinite(params.cycleDurReal) && params.cycleDurReal > 0)
            ? params.cycleDurReal
            : (60 / Math.max(0.1, Number(params.effectiveRpm) || 800));
          const baseA = (weapon.actionType === 'rotary_caseless'
            ? 3300
            : weapon.actionType === 'pulley_hyperburst'
              ? 2850
              : weapon.canStyle === 'pistol'
                ? 3150
                : weapon.isShotgun
                  ? 1980
                  : 2650) * ap.pitchFactor;
          const baseB = (weapon.actionType === 'rotary_caseless'
            ? 6400
            : weapon.actionType === 'pulley_hyperburst'
              ? 5650
              : weapon.canStyle === 'pistol'
                ? 6200
                : weapon.isShotgun
                  ? 3850
                  : 5180) * ap.pitchFactor;
          const rearCap = isFinalHyper ? (weapon.actionType === 'rotary_caseless' ? 0.024 : 0.022) : 0.015;
          const rearDelay = Math.min(rearCap, mechDt * 0.24);
          this._triggerMetallicClack(
            ctx,
            tFire + rearDelay,
            ap.mechRearPeak * jitter(0.06),
            baseA * jitter(0.04),
            baseB * jitter(0.04),
            isFinalHyper ? 0.011 : 0.009,
            voiceGain,
            stopNodes,
            trackEnd
          );

          if (ap.mechFwdPeak > 0) {
            const fwdCap = isFinalHyper ? (weapon.actionType === 'rotary_caseless' ? 0.074 : 0.064) : 0.042;
            const fwdDelay = Math.min(fwdCap, mechDt * (isFinalHyper ? 0.60 : 0.58));
            this._triggerMetallicClack(
              ctx,
              tFire + fwdDelay,
              ap.mechFwdPeak * jitter(0.06),
              baseA * 1.22 * jitter(0.04),
              baseB * 1.22 * jitter(0.04),
              isFinalHyper ? 0.010 : 0.008,
              voiceGain,
              stopNodes,
              trackEnd
            );
          }
        }
      }

      // Layer 4b (M1 Garand): Signature 8th-shot en-bloc clip metallic PING!
      if (weapon.hasGarandPing) {
        this.garandShotCounter = (this.garandShotCounter || 0) + 1;
        if (this.garandShotCounter % 8 === 0 && ap.garandPingPeak > 0) {
          const tPing = tFire + 0.032;
          const pingPartials = [
            { freq: 3920 * ap.pitchFactor * jitter(0.015), amp: ap.garandPingPeak },
            { freq: 7380 * ap.pitchFactor * jitter(0.015), amp: ap.garandPingPeak * 0.45 }
          ];
          for (let gp = 0; gp < pingPartials.length; gp++) {
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = pingPartials[gp].freq;
            const pGain = ctx.createGain();
            pGain.gain.setValueAtTime(0.0001, tPing);
            pGain.gain.linearRampToValueAtTime(pingPartials[gp].amp, tPing + 0.002);
            pGain.gain.exponentialRampToValueAtTime(0.0001, tPing + 0.42);
            pGain.gain.linearRampToValueAtTime(0, tPing + 0.425);
            osc.connect(pGain);
            pGain.connect(voiceGain);
            osc.start(tPing);
            osc.stop(tPing + 0.428);
            stopNodes.push(osc);
            trackEnd(osc, tPing + 0.428);
          }
        }
      }

      if (longestSource) {
        longestSource.onended = function () {
          for (let i = 0; i < nodesToDisconnect.length; i++) {
            try {
              nodesToDisconnect[i].disconnect();
            } catch (_) {}
          }
        };
      }

      this.activeVoices.push({
        voiceGain: voiceGain,
        stopNodes: stopNodes,
        endTime: voiceEndTime
      });
    }

    _triggerMetallicClack(ctx, tStart, peak, freqA, freqB, durSec, voiceGain, stopNodes, trackEnd) {
      // 1. High-passed steel impact snap (>= 2400 Hz)
      const snapSrc = ctx.createBufferSource();
      snapSrc.buffer = this.whiteNoiseBuf;

      const snapHp = ctx.createBiquadFilter();
      snapHp.type = 'highpass';
      snapHp.frequency.value = 2400;
      snapHp.Q.value = 0.7;

      const snapPeak = ctx.createBiquadFilter();
      snapPeak.type = 'peaking';
      snapPeak.frequency.value = freqB;
      snapPeak.Q.value = 2.2;
      snapPeak.gain.value = 5.0;

      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.0001, tStart);
      snapGain.gain.linearRampToValueAtTime(peak, tStart + 0.0007);
      snapGain.gain.exponentialRampToValueAtTime(0.0001, tStart + durSec);
      snapGain.gain.linearRampToValueAtTime(0, tStart + durSec + 0.003);

      snapSrc.connect(snapHp);
      snapHp.connect(snapPeak);
      snapPeak.connect(snapGain);
      snapGain.connect(voiceGain);
      snapSrc.start(tStart, Math.random() * 1.4, durSec + 0.005);
      snapSrc.stop(tStart + durSec + 0.004);
      stopNodes.push(snapSrc);
      trackEnd(snapSrc, tStart + durSec + 0.004);

      // 2. Dual inharmonic steel ring modes (triangle partials)
      const modes = [freqA, freqB];
      const ringEnd = tStart + durSec * 1.1;
      for (let i = 0; i < modes.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = modes[i];

        const oGain = ctx.createGain();
        oGain.gain.setValueAtTime(0.0001, tStart);
        oGain.gain.linearRampToValueAtTime(peak * (i === 0 ? 0.36 : 0.24), tStart + 0.0006);
        oGain.gain.exponentialRampToValueAtTime(0.0001, ringEnd);
        oGain.gain.linearRampToValueAtTime(0, ringEnd + 0.003);

        osc.connect(oGain);
        oGain.connect(voiceGain);
        osc.start(tStart);
        osc.stop(ringEnd + 0.004);
        stopNodes.push(osc);
        trackEnd(osc, ringEnd + 0.004);
      }
    }

    playRechamberSound(weapon) {
      if (!weapon || this.muted) return;
      const ctx = this.ensureStarted();
      if (!ctx || !this.voiceMixBus || !this.whiteNoiseBuf) return;

      const t0 = ctx.currentTime + 0.01;
      const voiceGain = ctx.createGain();
      voiceGain.gain.value = 0.26;
      voiceGain.connect(this.voiceMixBus);
      const stopNodes = [];
      let voiceEnd = t0 + 0.35;
      let longestSrc = null;
      const trackEnd = function (src, endTime) {
        if (!longestSrc || endTime > voiceEnd) {
          voiceEnd = endTime;
          longestSrc = src;
        }
      };

      if (weapon.isFlintlock) {
        this._triggerMetallicClack(ctx, t0 + 0.08, 0.14, 1800, 3100, 0.012, voiceGain, stopNodes, trackEnd);
        this._triggerMetallicClack(ctx, t0 + 0.24, 0.18, 2100, 3500, 0.014, voiceGain, stopNodes, trackEnd);
      } else if (weapon.isRevolver) {
        this._triggerMetallicClack(ctx, t0 + 0.03, 0.18, 3600, 6800, 0.008, voiceGain, stopNodes, trackEnd);
        this._triggerMetallicClack(ctx, t0 + 0.15, 0.22, 3100, 5900, 0.010, voiceGain, stopNodes, trackEnd);
        this._triggerMetallicClack(ctx, t0 + 0.29, 0.20, 3900, 7200, 0.009, voiceGain, stopNodes, trackEnd);
      } else {
        const baseA = weapon.canStyle === 'pistol' ? 3200 : weapon.isShotgun ? 2100 : 2750;
        const baseB = weapon.canStyle === 'pistol' ? 6300 : weapon.isShotgun ? 4100 : 5400;
        this._triggerMetallicClack(ctx, t0 + 0.03, 0.24, baseA, baseB, 0.011, voiceGain, stopNodes, trackEnd);
        this._triggerMetallicClack(ctx, t0 + 0.24, 0.21, baseA * 1.18, baseB * 1.15, 0.010, voiceGain, stopNodes, trackEnd);
      }

      if (longestSrc) {
        longestSrc.onended = function () {
          try { voiceGain.disconnect(); } catch (_) {}
        };
      }
      this.activeVoices.push({
        voiceGain: voiceGain,
        stopNodes: stopNodes,
        endTime: voiceEnd
      });
    }

    sampleOutputMonitor(dt) {
      if (!this.analyser || !this.timeDomainData) {
        return { waveform: null, peakLinear: 0, peakDb: -Infinity, clipped: false };
      }
      this.analyser.getFloatTimeDomainData(this.timeDomainData);
      let peak = 0;
      for (let i = 0; i < this.timeDomainData.length; i++) {
        const a = Math.abs(this.timeDomainData[i]);
        if (a > peak) peak = a;
      }

      if (peak >= this.lastPeakLinear) {
        this.lastPeakLinear = peak;
      } else {
        this.lastPeakLinear = Math.max(peak, this.lastPeakLinear * Math.exp(-dt * 8.5));
      }

      const db = this.lastPeakLinear > 0.00003 ? 20 * Math.log10(this.lastPeakLinear) : -Infinity;
      this.lastPeakDb = db;

      if (peak >= 0.995) {
        this.clipHoldTimer = 1.2;
      } else if (this.clipHoldTimer > 0) {
        this.clipHoldTimer = Math.max(0, this.clipHoldTimer - dt);
      }

      return {
        waveform: this.timeDomainData,
        peakLinear: this.lastPeakLinear,
        peakDb: db,
        clipped: this.clipHoldTimer > 0
      };
    }
  }

  // --- Theme Palette Resolver for Canvas ---
  function getThemePalette() {
    const root = document.documentElement;
    const styles = getComputedStyle(root);
    const isLight = root.classList.contains('light');
    const readVar = function (name, fallback) {
      const v = styles.getPropertyValue(name);
      return v && v.trim() ? v.trim() : fallback;
    };

    return {
      isLight: isLight,
      bg: readVar('--card', isLight ? '#f8fafc' : '#11161d'),
      canvasBg: readVar('--card', isLight ? '#f8fafc' : '#0f141c'),
      xrayBg: isLight ? '#f1f5f9' : '#0b1017',
      border: readVar('--card-border', isLight ? '#cbd5e1' : '#26303d'),
      fg: readVar('--foreground', isLight ? '#0f172a' : '#e2e8f0'),
      muted: readVar('--muted-foreground', isLight ? '#475569' : '#94a3b8'),
      primary: readVar('--primary', isLight ? '#0284c7' : '#38bdf8'),
      accent: readVar('--accent', '#f59e0b'),
      amber: readVar('--warning', '#f59e0b'),
      success: readVar('--success', isLight ? '#15803d' : '#22c55e'),
      warning: readVar('--warning', '#f59e0b'),
      error: readVar('--error', isLight ? '#dc2626' : '#ef4444'),
      gridLine: isLight ? 'rgba(15, 23, 42, 0.07)' : 'rgba(226, 232, 240, 0.06)',
      rulerLine: isLight ? 'rgba(15, 23, 42, 0.18)' : 'rgba(226, 232, 240, 0.18)',
      hudBg: isLight ? 'rgba(255, 255, 255, 0.82)' : 'rgba(15, 23, 42, 0.76)',
      gunDark: isLight ? '#1e293b' : '#1f2937',
      gunMid: isLight ? '#334155' : '#334155',
      gunLight: isLight ? '#475569' : '#4b5a6c',
      gunRim: isLight ? 'rgba(255, 255, 255, 0.32)' : 'rgba(226, 232, 240, 0.22)',
      gunShadow: isLight ? 'rgba(15, 23, 42, 0.28)' : 'rgba(2, 6, 23, 0.58)',
      wood: isLight ? '#7c3f1d' : '#854d27',
      woodLight: isLight ? '#a1582d' : '#a86538',
      woodDark: isLight ? '#5c2d14' : '#5e3418',
      polymer: isLight ? '#273140' : '#28313e',
      polymerLight: isLight ? '#3b485c' : '#3d495b',
      oliveDrab: isLight ? '#434f3c' : '#4a5743',
      steelSilver: isLight ? '#94a3b8' : '#a1b0c2',
      steelBright: isLight ? '#cbd5e1' : '#d8e1ec',
      steelDark: isLight ? '#475569' : '#526275',
      brass: '#d9a32a',
      brassLight: '#f4cf6a',
      brassDark: '#8c6212',
      copper: '#c87544',
      copperLight: '#e8a272',
      hullRed: '#b91c1c',
      hullRedLight: '#ef4444',
      hatchStroke: isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(148, 163, 184, 0.18)',
      cyanGlow: isLight ? '#0284c7' : '#38bdf8',
      waterBlue: isLight ? 'rgba(14, 165, 233, 0.34)' : 'rgba(56, 189, 248, 0.28)',
      steamCyan: isLight ? 'rgba(14, 165, 233, 0.35)' : 'rgba(186, 230, 253, 0.52)',
      canShell: isLight ? 'rgba(51, 65, 85, 0.82)' : 'rgba(71, 85, 105, 0.75)',
      baffleSteel: isLight ? '#64748b' : '#94a3b8',
      wipeRubber: '#111827'
    };
  }

  // --- Ballistics & Gas Dynamics Canvas Visualizer ---
  class BallisticsVisualizer {
    constructor(canvas, audioEngine, getState) {
      this.canvas = canvas;
      this.ctx2d = canvas.getContext('2d');
      this.audio = audioEngine;
      this.getState = getState;
      this.palette = getThemePalette();

      this.width = 760;
      this.height = 360;
      this.dpr = window.devicePixelRatio || 1;

      // Particle & projectile pools
      this.bullets = [];
      this.wads = [];
      this.casings = [];
      this.gasParticles = [];
      this.blastWaves = [];
      this.muzzleJets = [];

      // 6 suppressor baffle chambers
      this.chambers = [];
      for (let i = 0; i < 6; i++) {
        this.chambers.push({ pressure: 0, temp: 0, swirl: 0 });
      }
      this.wipeFlex = 0;
      this.wipeFlexVel = 0;

      // Weapon kinematics
      this.recoilX = 0;
      this.recoilVelX = 0;
      this.climbAngle = 0;
      this.climbVel = 0;
      this.boltOffset = 0;
      this.cycleProg = 0;
      this.carriageFrac = 0;
      this.activeCycle = null;
      this.hammerCock = 0;
      this.barrelHeat = 0;
      this.canHeat = 0;
      this.barrelSpinAngle = 0;
      this.barrelSpinSpeed = 0;
      this.beltJitter = 0;

      this.lastAudioTime = 0;
      this.lastRafMs = performance.now();
      this.pendingShots = [];
      this.shotsFired = 0;

      this._resizeObserver = null;
      this._setupResize();
    }

    _setupResize() {
      const self = this;
      const measure = function () {
        const rect = self.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        self.width = rect.width;
        self.height = rect.height;
        self.dpr = Math.min(2.5, window.devicePixelRatio || 1);
        self.canvas.width = Math.round(self.width * self.dpr);
        self.canvas.height = Math.round(self.height * self.dpr);
        self.draw(0);
      };

      if (typeof ResizeObserver === 'function') {
        this._resizeObserver = new ResizeObserver(measure);
        this._resizeObserver.observe(this.canvas);
      }
      window.addEventListener('resize', measure);
      measure();
    }

    refreshTheme() {
      this.palette = getThemePalette();
    }

    enqueueShot(ev) {
      this.pendingShots.push(ev);
    }

    triggerRechamberEffect(weapon, prevBall, st) {
      if (!weapon || weapon.ejectStyle === 'none' || weapon.isRevolver || weapon.isFlintlock || weapon.isCaseless) {
        return;
      }
      const suppMode = resolveSuppressorMode(weapon, st ? st.suppressorMode : 'none', st ? st.ammoTypeId : null);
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

    clearPending() {
      this.pendingShots.length = 0;
    }

    resetRecoil() {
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

    resetStats() {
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

    _getPivot(weapon, geom) {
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

    _getBarrelPose(weapon, geom) {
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

    _getGeometry(weapon, suppMode, rangeMeters) {
      const w = this.width;
      const h = this.height;
      const rm = RANGE_SCALES.indexOf(rangeMeters) >= 0 ? rangeMeters : 50;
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

    _emitMuzzleExitEffects(weapon, supp, ball, exitX, exitY, geom, simAge, timeScale, boreAngle, canOxygen) {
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
      const cVisual = SPEED_OF_SOUND * geom.pxPerMeter;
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

    _spawnVisualShot(ev, ageSec) {
      const weapon = WEAPONS[ev.weaponId] || WEAPONS.m4a1;
      const supp = computeSuppressionMetrics(weapon, ev.suppressorMode, ev.wipeIntegrity, ev.wipeWetMode, ev.wetFluid, ev.ammoTypeId || ev.shotgunPayload);
      const rangeMeters = ev.rangeMeters || this.getState().rangeMeters || 50;
      const ball = computeBallistics(weapon, ev.ammoMode, ev.ammoTypeId || ev.shotgunPayload, rangeMeters);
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
            machAngleRad: ball.machAngleRad,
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
          machAngleRad: ball.machAngleRad,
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
              machAngleRad: ball.machAngleRad, yaw: 0, yawVel: 0, spinPhase: 0,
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

    _stepBulletKinematics(b, geom, dt, isSuppressed, emitEffects) {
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
            b.dropM += (b.vyMs + 0.5 * GRAVITY_MS2 * dtPhys) * dtPhys;
            b.vyMs += GRAVITY_MS2 * dtPhys;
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
        b.mach = totalVelMs / SPEED_OF_SOUND;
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

    _stepWadKinematics(wd, geom, dt) {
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
          wd.dropM += (wd.vyMs + 0.5 * GRAVITY_MS2 * dtPhys) * dtPhys;
          wd.vyMs += GRAVITY_MS2 * dtPhys;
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

    _processBulletSuppressorTraversal(b, geom, isSuppressed, emitEffects) {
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

    step(nowMs) {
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
          const age = Math.max(0, audioTime - ev.time);
          this._spawnVisualShot(ev, age);
        }
      } else {
        this._advancePhysics(stepDt * timeScale, stepDt, state);
      }

      this.audio.updateRotaryDrive(state.weapon.isRotary, this.barrelSpinSpeed, timeScale);
      this.draw(stepDt);
    }

    _advancePhysics(simDt, realDt, state) {
      const weapon = state.weapon;
      const supp = computeSuppressionMetrics(weapon, state.suppressorMode, state.wipeIntegrity, state.wipeWetMode, state.wetFluid, state.ammoTypeId || state.shotgunPayload);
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
          prog: prog,
          stroke: stroke,
          burstStep: cyc.burstStep,
          burstTotal: cyc.burstTotal,
          isHyperburst: cyc.isHyperburst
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

    draw(dt) {
      const ctx = this.ctx2d;
      if (!ctx) return;
      const w = this.width;
      const h = this.height;
      const p = this.palette;
      const state = this.getState();
      const weapon = state.weapon;
      const supp = computeSuppressionMetrics(weapon, state.suppressorMode, state.wipeIntegrity, state.wipeWetMode, state.wetFluid, state.ammoTypeId || state.shotgunPayload);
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

    _drawDistanceRuler(ctx, w, h, geom, p, schlieren) {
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

    _drawBlastWaves(ctx, schlieren) {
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

    _drawGasPlume(ctx, p, schlieren) {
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

    _drawMuzzleJets(ctx, geom, schlieren) {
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

    _drawBulletsAndWads(ctx, p, schlieren) {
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

    _cylGrad(ctx, y0, y1, topC, midC, botC) {
      const endY = Math.abs(y1 - y0) < 0.5 ? y0 + 0.5 : y1;
      const g = ctx.createLinearGradient(0, y0, 0, endY);
      g.addColorStop(0, midC);
      g.addColorStop(0.24, topC);
      g.addColorStop(0.58, midC);
      g.addColorStop(1, botC);
      return g;
    }

    _drawBarrelTube(ctx, x, my, len, halfH, p, heat) {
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

    _drawWoodStock(ctx, pts, p, s) {
      let minX = pts[0][0], maxX = pts[0][0], minY = pts[0][1], maxY = pts[0][1];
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

    _drawPicatinnyRail(ctx, x, y, len, h, s, p) {
      ctx.fillStyle = p.gunDark;
      ctx.fillRect(x, y, len, h);
      const step = Math.max(2.2, 3.8 * s);
      const toothW = step * 0.52;
      ctx.fillStyle = p.gunLight;
      for (let rx = x + 1; rx < x + len - toothW; rx += step) {
        ctx.fillRect(rx, y, toothW, h * 0.65);
      }
    }

    _drawPin(ctx, x, y, r, p) {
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

    _drawSerrations(ctx, x, y, count, step, h, col) {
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

    _drawOptic(ctx, kind, x, y, s, p) {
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

    _drawTriggerGuard(ctx, x0, y0, w, h, s, p, strokeC) {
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

    _drawWeaponModel(ctx, weapon, geom, p, schlieren) {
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

    _drawWelrod(ctx, mx, my, s, p) {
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

    _drawPistol(ctx, id, mx, my, s, p, pose) {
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

    _drawMp5(ctx, mx, my, s, p) {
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

    _drawVector(ctx, mx, my, s, p) {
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

    _drawM4a1(ctx, mx, my, s, p, hasCan) {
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

    _drawAk47(ctx, mx, my, s, p, hasCan) {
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

    _drawBenelliM4(ctx, mx, my, s, p) {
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

    _drawAa12(ctx, mx, my, s, p) {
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

    _drawMg42(ctx, mx, my, s, p, pose) {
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

    _drawM134(ctx, mx, my, s, p) {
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
      const barrels = [];
      for (let k = 0; k < 6; k++) {
        const ang = this.barrelSpinAngle + (k * Math.PI) / 3;
        barrels.push({ depth: Math.cos(ang), yOff: Math.sin(ang) * clusterRadius });
      }
      barrels.sort(function (a, b) {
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

    _drawFlintlock(ctx, mx, my, s, p) {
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

    _drawSharps(ctx, mx, my, s, p) {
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

    _drawWin1894(ctx, mx, my, s, p) {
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

    _drawLuger(ctx, mx, my, s, p, pose) {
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

    _drawG3(ctx, mx, my, s, p, hasCan) {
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

    _drawFamas(ctx, mx, my, s, p, hasCan) {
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

    _drawKar98k(ctx, mx, my, s, p) {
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

    _drawLeeEnfield(ctx, mx, my, s, p) {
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

    _drawK31(ctx, mx, my, s, p) {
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

    _drawMaxim(ctx, mx, my, s, p, pose) {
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

    _drawBrowningM2(ctx, mx, my, s, p, hasCan, pose) {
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

    _drawM249(ctx, mx, my, s, p, hasCan) {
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

    _drawPkm(ctx, mx, my, s, p, hasCan) {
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

    _drawPpk(ctx, mx, my, s, p) {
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

    _drawRugerMk4(ctx, mx, my, s, p) {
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

    _drawSwM29(ctx, mx, my, s, p) {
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

    _drawNagantM1895(ctx, mx, my, s, p) {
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

    _drawThompsonM1a1(ctx, mx, my, s, p) {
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

    _drawMp40(ctx, mx, my, s, p) {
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

    _drawUzi(ctx, mx, my, s, p) {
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

    _drawP90(ctx, mx, my, s, p) {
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

    _drawRemModel8(ctx, mx, my, s, p, pose) {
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

    _drawJohnsonM1941(ctx, mx, my, s, p, hasCan, pose) {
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

    _drawM1Garand(ctx, mx, my, s, p, hasCan) {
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

    _drawG11(ctx, mx, my, s, p, hasCan, pose) {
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

    _drawAn94(ctx, mx, my, s, p, hasCan, pose) {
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

    _drawAuto5(ctx, mx, my, s, p, pose) {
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

    _drawChauchat(ctx, mx, my, s, p, pose) {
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

    _drawMg34(ctx, mx, my, s, p, pose) {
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

    _drawSuppressor(ctx, weapon, supp, geom, state, p, schlieren) {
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

    _drawCasings(ctx) {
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

    _drawHud(ctx, w, state, supp, monitor, p, schlieren) {
      const cyc = this.activeCycle;
      const isRechamber = Boolean(cyc && cyc.active && cyc.isRechamber);
      const isHyperActive = Boolean(cyc && cyc.active && !isRechamber && cyc.isHyperburst && cyc.activeRpm > 0);
      const displayRpm = isHyperActive ? cyc.activeRpm : state.rpm;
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
      const burstTag = isHyperActive && cyc.burstTotal > 1 ? ' [' + cyc.burstTotal + '-Rd ' + cyc.burstStep + '/' + cyc.burstTotal + ']' : '';
      const maxBoxW = Math.max(160, w - 16);
      let line1 = state.weapon.name + ' \u00B7 ' + displayRpm + ' RPM' + burstTag + ' (' + scaleLabel + ', ' + rps + ' rps)';
      if (w < 460 && ctx.measureText(line1).width + 16 > maxBoxW) {
        line1 = state.weapon.name + ' \u00B7 ' + displayRpm + ' RPM' + burstTag + ' (' + scaleLabel + ')';
      }
      const line2 = 'Voices ' + voices + '/' + MAX_VOICES + ' \u00B7 Fired ' + this.shotsFired + ' \u00B7 -' + supp.dbReduction + ' dB' + cycleSuffix;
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

    _traceRoundRect(ctx, x, y, w, h, r) {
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

    _fillRoundRect(ctx, x, y, w, h, r) {
      this._traceRoundRect(ctx, x, y, w, h, r);
      ctx.fill();
    }

    _strokeRoundRect(ctx, x, y, w, h, r) {
      this._traceRoundRect(ctx, x, y, w, h, r);
      ctx.stroke();
    }
  }

  // --- Dedicated Mechanical Action & Suppressor CAD Cross-Section Renderer ---
  class ActionXrayRenderer {
    constructor(canvas, visualizer, getState) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.visualizer = visualizer;
      this.getState = getState;
      this.width = 640;
      this.height = 250;
      this.dpr = 1;
      this.palette = getThemePalette();
      this._lastReadout = '';
      this._setupResize();
    }

    _setupResize() {
      const self = this;
      this._measure = function () {
        if (!self.canvas) return;
        const rect = self.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        self.width = rect.width;
        self.height = rect.height;
        self.dpr = Math.min(2.5, window.devicePixelRatio || 1);
        self.canvas.width = Math.round(self.width * self.dpr);
        self.canvas.height = Math.round(self.height * self.dpr);
        self.draw();
      };
      if (typeof ResizeObserver === 'function' && this.canvas) {
        this._resizeObserver = new ResizeObserver(this._measure);
        this._resizeObserver.observe(this.canvas);
      }
      window.addEventListener('resize', this._measure);
      this._measure();
    }

    forceResize() {
      if (this._measure) this._measure();
    }

    refreshTheme() {
      this.palette = getThemePalette();
      this.draw();
    }

    getCycleKinematics(st) {
      const cyc = resolveActiveCycle(
        st.simClockSec,
        st.cycleEvents,
        st.lastShotSimSec,
        st.cycleDurSim,
        st.nextReadySimSec
      );
      const prog = cyc.prog;
      const active = cyc.active;
      const burn = (!cyc.isRechamber && active && prog < 0.22) ? Math.sin((prog / 0.22) * Math.PI) : 0;
      const unlock = !active ? 0 : prog < 0.14 ? prog / 0.14 : prog < 0.56 ? 1 : Math.max(0, 1 - (prog - 0.56) / 0.44);
      const stroke = !active
        ? 0
        : prog < 0.12
          ? 0
          : prog < 0.48
            ? Math.sin(((prog - 0.12) / 0.36) * (Math.PI * 0.5))
            : prog < 0.92
              ? Math.cos(((prog - 0.48) / 0.44) * (Math.PI * 0.5))
              : 0;
      const hammer = (!cyc.isRechamber && active)
        ? (prog < 0.18 ? prog / 0.18 : prog < 0.65 ? 1 : Math.max(0, 1 - (prog - 0.65) / 0.35))
        : 0;
      return {
        prog: prog,
        active: active,
        burn: burn,
        unlock: unlock,
        stroke: stroke,
        hammer: hammer,
        burstStep: cyc.burstStep,
        burstTotal: cyc.burstTotal,
        isHyperburst: cyc.isHyperburst,
        isRechamber: Boolean(cyc.isRechamber),
        rechamberLabel: cyc.rechamberLabel || '',
        prevAmmo: cyc.prevAmmo || null,
        nextAmmo: cyc.nextAmmo || null,
        activeRpm: cyc.activeRpm
      };
    }

    getPhaseText(weapon, kin) {
      if (kin.active && kin.isRechamber) {
        const pctR = Math.round(kin.prog * 100);
        const lbl = kin.rechamberLabel || 'New Load';
        if (weapon.isFlintlock) {
          return (kin.prog < 0.38 ? 'Unload Worm & Clear Bore -> ' : 'Ramrod Seat ') + lbl + ' ' + pctR + '%';
        }
        if (weapon.isRevolver) {
          return (kin.prog < 0.44 ? 'Eject Live Cylinder -> ' : 'Load ') + lbl + ' ' + pctR + '%';
        }
        if (kin.prog < 0.44) return 'Rack & Eject Live Round ' + pctR + '%';
        if (kin.prog < 0.90) return 'Chamber ' + lbl + ' ' + pctR + '%';
        return 'Lock Breech (' + lbl + ') ' + pctR + '%';
      }
      if (!kin.active) {
        if (
          weapon.actionType === 'open_bolt_piston_mg' ||
          weapon.actionType === 'pkm_two_stage_feed' ||
          weapon.actionType === 'open_bolt_blowback' ||
          weapon.actionType === 'telescoping_open_bolt'
        ) {
          return 'Open Bolt / Held on Sear';
        }
        if (weapon.actionType === 'revolver_da' || weapon.actionType === 'revolver_gas_seal') {
          return 'Cylinder Ready / Hammer Down';
        }
        if (weapon.actionType === 'pulley_hyperburst') {
          return 'Floating Carriage Ready';
        }
        if (weapon.actionType === 'rotary_caseless') {
          return 'Caseless Breech Ready';
        }
        return 'Locked / Ready';
      }
      const pct = Math.round(kin.prog * 100);
      if (weapon.actionType === 'muzzle_loader') {
        return (kin.prog < 0.24 ? 'Pan & Bore Ignition ' : 'Manual Reload / Ramrod ') + pct + '%';
      }
      if (weapon.actionType === 'bolt_action_pistol') {
        if (kin.prog < 0.20) return 'Locked Fire -> Gas bleed ' + pct + '%';
        if (kin.prog < 0.62) return 'Manual Lift & Extract ' + pct + '%';
        return 'Feed & Turn-Lock ' + pct + '%';
      }
      if (weapon.actionType === 'simple_blowback_pistol' || weapon.actionType === 'tubular_blowback_pistol') {
        if (kin.prog < 0.14) return 'Fixed Barrel Fire ' + pct + '%';
        if (kin.prog < 0.48) return 'Inertia Blowback Extract ' + pct + '%';
        return 'Return Spring & Chamber ' + pct + '%';
      }
      if (weapon.actionType === 'revolver_da') {
        if (kin.prog < 0.22) return 'Ignition & Cylinder Gap Blast ' + pct + '%';
        if (kin.prog < 0.62) return 'DA Hammer Cock & Pawl Advance ' + pct + '%';
        return 'Ratchet Index & Lock ' + pct + '%';
      }
      if (weapon.actionType === 'revolver_gas_seal') {
        if (kin.prog < 0.22) return 'Sealed Cylinder Ignition ' + pct + '%';
        if (kin.prog < 0.60) return 'Cam Release & Cylinder Index ' + pct + '%';
        return 'Forward Cone Seal & Lock ' + pct + '%';
      }
      if (weapon.actionType === 'open_bolt_blowback' || weapon.actionType === 'telescoping_open_bolt') {
        if (kin.prog < 0.14) return (weapon.actionType === 'telescoping_open_bolt' ? 'Overhung Bolt Slam ' : 'Open-Bolt Slam & Fire ') + pct + '%';
        if (kin.prog < 0.54) return 'Straight Blowback Eject ' + pct + '%';
        return 'Spring Return -> Sear Catch ' + pct + '%';
      }
      if (weapon.actionType === 'straight_blowback_p90') {
        if (kin.prog < 0.14) return 'Spiral Feed & Fire ' + pct + '%';
        if (kin.prog < 0.50) return 'Blowback -> Bottom Eject ' + pct + '%';
        return 'Top Mag 90° Helix Index ' + pct + '%';
      }
      if (weapon.actionType === 'long_recoil_rifle' || weapon.actionType === 'long_recoil_shotgun') {
        if (kin.prog < 0.46) return 'Full-Stroke Barrel + Bolt Recoil ' + pct + '%';
        if (kin.prog < 0.66) return 'Barrel Snaps Forward -> Eject ' + pct + '%';
        return (weapon.actionType === 'long_recoil_shotgun' ? 'Friction Return -> Lifter Feed ' : 'Bolt Forward & Rotate Lock ') + pct + '%';
      }
      if (weapon.actionType === 'short_recoil_rotary_mag') {
        if (kin.prog < 0.16) return 'Barrel Recoil & 8-Lug Unlock ' + pct + '%';
        if (kin.prog < 0.52) return 'Extract & Rotary Drum Index ' + pct + '%';
        return 'Drum Feed & 8-Lug Lock ' + pct + '%';
      }
      if (weapon.actionType === 'garand_enbloc_piston') {
        if (kin.prog < 0.16) return 'Gas Port -> Bent Op-Rod Drive ' + pct + '%';
        if (kin.prog < 0.50) return 'Rotate Unlock & Eject ' + pct + '%';
        return 'En-Bloc Lift & Chamber ' + pct + '%';
      }
      if (weapon.actionType === 'rotary_caseless') {
        if (kin.isHyperburst && kin.burstTotal > 1) {
          if (kin.burstStep < kin.burstTotal) {
            if (kin.prog < 0.14) return '3-Rd [' + kin.burstStep + '/3] Rotary Breech Turn ' + pct + '%';
            if (kin.prog < 0.52) return '3-Rd [' + kin.burstStep + '/3] Caseless Fire · Cradle Float ' + pct + '%';
            return '3-Rd [' + kin.burstStep + '/3] Next 4.73mm Load ' + pct + '%';
          }
          if (kin.prog < 0.28) return '3-Rd [3/3] Final Shot -> Rear Buffer ' + pct + '%';
          if (kin.prog < 0.42) return '3-Rd [3/3] Buffer Recoil Impulse ' + pct + '%';
          return '3-Rd [3/3] Floating Cradle Return ' + pct + '%';
        }
        if (kin.prog < 0.12) return 'Auto: Vertical Load -> 90\u00B0 Turn ' + pct + '%';
        if (kin.prog < 0.36) return 'Auto: Caseless Ignition & Recoil ' + pct + '%';
        return 'Auto: Cradle Return & Index ' + pct + '%';
      }
      if (weapon.actionType === 'pulley_hyperburst') {
        if (kin.isHyperburst && kin.burstTotal > 1) {
          if (kin.burstStep < kin.burstTotal) {
            if (kin.prog < 0.22) return '2-Rd [1/2] 1st Impulse & Carriage Float ' + pct + '%';
            if (kin.prog < 0.62) return '2-Rd [1/2] Cable-Pulley Pre-Feed ' + pct + '%';
            return '2-Rd [1/2] Floating 2nd Round Chamber ' + pct + '%';
          }
          if (kin.prog < 0.28) return '2-Rd [2/2] 2nd Shot -> Rear Buffer ' + pct + '%';
          if (kin.prog < 0.52) return '2-Rd [2/2] Buffer Impulse & Eject ' + pct + '%';
          return '2-Rd [2/2] Floating Carriage Return ' + pct + '%';
        }
        if (kin.prog < 0.18) return 'Auto: Impulse & Carriage Recoil ' + pct + '%';
        if (kin.prog < 0.54) return 'Auto: Cable-Pulley Feed & Eject ' + pct + '%';
        return 'Auto: Carriage Return & Lock ' + pct + '%';
      }
      if (weapon.actionType === 'short_recoil_rotary_mg') {
        if (kin.prog < 0.16) return 'Barrel Recoil & Cam Twist Unlock ' + pct + '%';
        if (kin.prog < 0.52) return 'Accelerator Kick & Belt Index ' + pct + '%';
        return 'Belt Push & Rotary Lug Lock ' + pct + '%';
      }
      if (weapon.actionType === 'turn_bolt_mauser' || weapon.actionType === 'turn_bolt_rear_lug') {
        if (kin.prog < 0.16) return 'Ignition & Obturation ' + pct + '%';
        if (kin.prog < 0.56) return 'Bolt Lift & Manual Extract ' + pct + '%';
        return (weapon.actionType === 'turn_bolt_rear_lug' ? 'Feed & Cock-on-Close ' : 'Strip & Turn-Lock ') + pct + '%';
      }
      if (weapon.actionType === 'straight_pull_bolt') {
        if (kin.prog < 0.16) return 'Ignition & Cam Dwell ' + pct + '%';
        if (kin.prog < 0.56) return 'Straight-Pull Helical Unlock ' + pct + '%';
        return 'Forward Cam & Lug Lock ' + pct + '%';
      }
      if (weapon.actionType === 'maxim_toggle_recoil') {
        if (kin.prog < 0.16) return 'Short Recoil -> Steam Jacket ' + pct + '%';
        if (kin.prog < 0.52) return 'Toggle Fold & Belt Pull ' + pct + '%';
        return 'Fusee Return & T-Slot Lock ' + pct + '%';
      }
      if (weapon.actionType === 'browning_short_recoil') {
        if (kin.prog < 0.16) return 'Barrel Recoil & Lock Drop ' + pct + '%';
        if (kin.prog < 0.54) return 'Accelerator Kick & Oil Buffer ' + pct + '%';
        return 'Feed & Breech Lock Up ' + pct + '%';
      }
      if (weapon.actionType === 'open_bolt_piston_mg' || weapon.actionType === 'pkm_two_stage_feed') {
        if (kin.prog < 0.14) return (weapon.actionType === 'pkm_two_stage_feed' ? 'Ram 7.62R & Slam Fire ' : 'Bolt Slam & Fixed Pin ') + pct + '%';
        if (kin.prog < 0.52) return (weapon.actionType === 'pkm_two_stage_feed' ? 'Gas Piston & Two-Stage Pull ' : 'Under-Barrel Piston Recoil ') + pct + '%';
        return 'Belt Index & Sear Catch ' + pct + '%';
      }
      if (weapon.actionType === 'rotary_delinker') {
        return 'Motor Spin / Helical Cam ' + pct + '%';
      }
      if (kin.prog < 0.14) return 'Ignition & Unlock ' + pct + '%';
      if (kin.prog < 0.50) return 'Rearward Extraction ' + pct + '%';
      return 'Spring Return & Feed ' + pct + '%';
    }

    _roundRect(ctx, x, y, w, h, r) {
      this.visualizer._traceRoundRect(ctx, x, y, w, h, r);
    }

    _drawGasGlow(ctx, x, y, rX, rY, intensity, isCool) {
      if (intensity <= 0.02) return;
      const rrX = Math.max(1, rX);
      const rrY = Math.max(1, rY);
      const g = ctx.createRadialGradient(x, y, 0.5, x, y, Math.max(rrX, rrY));
      if (isCool) {
        g.addColorStop(0, 'rgba(186, 230, 253, ' + (intensity * 0.9).toFixed(3) + ')');
        g.addColorStop(0.55, 'rgba(56, 189, 248, ' + (intensity * 0.52).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else {
        g.addColorStop(0, 'rgba(254, 240, 138, ' + (intensity * 0.92).toFixed(3) + ')');
        g.addColorStop(0.55, 'rgba(249, 115, 22, ' + (intensity * 0.58).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(249, 115, 22, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, rrX, rrY, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawLabel(ctx, text, x, y, color, align) {
      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = color;
      ctx.textAlign = align || 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y);
    }

    _drawHatchedWall(ctx, x, y, w, h, p, schlieren) {
      if (w <= 0.5 || h <= 0.5) return;
      ctx.save();
      ctx.fillStyle = schlieren ? 'rgba(30, 41, 59, 0.85)' : (p.isLight ? 'rgba(100, 116, 139, 0.22)' : 'rgba(51, 65, 85, 0.52)');
      ctx.fillRect(x, y, w, h);
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.strokeStyle = p.hatchStroke;
      ctx.lineWidth = 1;
      const step = 6.5;
      for (let hx = x - h; hx < x + w + h; hx += step) {
        ctx.beginPath();
        ctx.moveTo(hx, y + h);
        ctx.lineTo(hx + h, y);
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = schlieren ? '#94a3b8' : p.gunLight;
      ctx.lineWidth = 1.25;
      ctx.strokeRect(x, y, w, h);
    }

    _drawRifledBore(ctx, x0, cy, len, boreR, wallT, chamberLen, p, schlieren) {
      ctx.fillStyle = '#070b11';
      ctx.fillRect(x0, cy - boreR, len, boreR * 2);
      // Subtle rifling groove diagonal lines in barrel
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0 + chamberLen, cy - boreR, Math.max(0, len - chamberLen), boreR * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 1;
      for (let rx = x0 + chamberLen - 10; rx < x0 + len; rx += 13) {
        ctx.beginPath();
        ctx.moveTo(rx, cy - boreR);
        ctx.lineTo(rx + boreR * 1.4, cy + boreR);
        ctx.stroke();
      }
      ctx.restore();
      this._drawHatchedWall(ctx, x0, cy - boreR - wallT, len, wallT, p, schlieren);
      this._drawHatchedWall(ctx, x0, cy + boreR, len, wallT, p, schlieren);
    }

    _drawCartridge(ctx, x, y, rawLen, r, kind, p, mode, visOpt) {
      const rr = Math.max(2, r);
      const vis = visOpt || this._cartVisOverride || this._activeAmmoVis || null;
      const lenScale = (vis && Number.isFinite(vis.caseLenScale) && mode !== 'bullet') ? vis.caseLenScale : 1.0;
      const len = rawLen * lenScale;
      const m = mode === true ? 'bullet' : (mode === 'spent' || mode === 'bullet' || mode === 'live' ? mode : 'live');
      if (kind === 'ball') {
        if (m === 'spent') return;
        const pk = vis && vis.payloadKind;
        if (m === 'live') {
          ctx.fillStyle = p.gunLight;
          for (let k = 0; k < 10; k++) {
            ctx.beginPath();
            ctx.arc(x - 16 + (k % 5) * 4, y + (k < 5 ? -3 : 2.5), Math.max(1, rr * 0.28), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        const g = ctx.createRadialGradient(x - rr * 0.28, y - rr * 0.28, 0.5, x, y, rr);
        g.addColorStop(0, p.steelBright);
        g.addColorStop(1, p.steelDark);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rr * (pk === 'buck_and_ball' ? 0.86 : 1.0), 0, Math.PI * 2);
        ctx.fill();
        if (pk === 'buck_and_ball') {
          ctx.fillStyle = p.steelSilver;
          const bOff = [[rr * 1.15, -rr * 0.48], [rr * 1.38, 0], [rr * 1.15, rr * 0.48]];
          for (let bk = 0; bk < bOff.length; bk++) {
            ctx.beginPath();
            ctx.arc(x + bOff[bk][0], y + bOff[bk][1], Math.max(1, rr * 0.34), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        return;
      }

      const noseRatio = kind === 'rifle' ? 0.36 : kind === 'rimmed' ? 0.32 : kind === 'shotgun' ? 0.22 : 0.28;
      const noseLen = len * noseRatio;
      const caseLen = len - noseLen;

      if (kind === 'shotgun') {
        const hullCol = (vis && vis.hullColor) || p.hullRed;
        const hullLt = (vis && vis.hullLight) || p.hullRedLight;
        const pk = (vis && vis.payloadKind) || 'buckshot';
        if (m === 'bullet') {
          const wadW = Math.max(4, noseLen * 0.55);
          ctx.fillStyle = p.steelSilver;
          ctx.fillRect(x, y - rr * 0.82, wadW, rr * 1.64);
          if (pk === 'slug') {
            ctx.fillStyle = p.steelBright;
            ctx.fillRect(x + wadW + 1, y - rr * 0.72, noseLen * 0.95, rr * 1.44);
          } else if (pk === 'flechette') {
            ctx.fillStyle = p.steelBright;
            for (let fl = -1; fl <= 1; fl++) {
              ctx.beginPath();
              ctx.moveTo(x + wadW + 2, y + fl * rr * 0.48 - 1.2);
              ctx.lineTo(x + wadW + noseLen * 1.25, y + fl * rr * 0.48);
              ctx.lineTo(x + wadW + 2, y + fl * rr * 0.48 + 1.2);
              ctx.closePath();
              ctx.fill();
            }
          } else {
            ctx.fillStyle = p.steelBright;
            const pelletOffsets = pk === 'birdshot'
              ? [
                  [wadW + rr * 0.5, -rr * 0.65], [wadW + rr * 1.1, -rr * 0.35],
                  [wadW + rr * 0.7, 0], [wadW + rr * 1.3, 0.25 * rr],
                  [wadW + rr * 0.6, rr * 0.62], [wadW + rr * 1.65, -rr * 0.52],
                  [wadW + rr * 1.75, rr * 0.52], [wadW + rr * 2.1, -rr * 0.1]
                ]
              : [
                  [wadW + rr * 0.65, -rr * 0.55],
                  [wadW + rr * 1.35, -rr * 0.15],
                  [wadW + rr * 0.85, rr * 0.48],
                  [wadW + rr * 1.85, -rr * 0.50],
                  [wadW + rr * 1.75, rr * 0.42]
                ];
            for (let pe = 0; pe < pelletOffsets.length; pe++) {
              ctx.beginPath();
              ctx.arc(x + pelletOffsets[pe][0], y + pelletOffsets[pe][1], Math.max(0.8, rr * (pk === 'birdshot' ? 0.18 : 0.25)), 0, Math.PI * 2);
              ctx.fill();
            }
          }
          return;
        }
        if (m === 'spent') {
          const brassW = len * 0.24;
          const hullW = len * 0.72;
          ctx.fillStyle = p.brassLight;
          ctx.fillRect(x - 1.5, y - rr * 1.12, 2.2, rr * 2.24);
          ctx.fillStyle = p.brass;
          ctx.fillRect(x, y - rr, brassW, rr * 2);
          ctx.fillStyle = hullCol;
          ctx.fillRect(x + brassW, y - rr, hullW, rr * 2);
          ctx.fillStyle = hullLt;
          ctx.fillRect(x + brassW, y - rr * 0.72, hullW, rr * 0.34);
          ctx.fillStyle = '#090d14';
          ctx.fillRect(x + len * 0.88, y - rr * 0.76, len * 0.08, rr * 1.52);
          return;
        }
        // Live shotshell: brass rim/head + colored hull + internal payload visual
        ctx.fillStyle = p.brassLight;
        ctx.fillRect(x - 1.5, y - rr * 1.12, 2.2, rr * 2.24);
        ctx.fillStyle = p.brass;
        ctx.fillRect(x, y - rr, caseLen * 0.28, rr * 2);
        ctx.fillStyle = hullCol;
        ctx.fillRect(x + caseLen * 0.28, y - rr, caseLen * 0.72 + noseLen, rr * 2);
        ctx.fillStyle = hullLt;
        ctx.fillRect(x + caseLen * 0.28, y - rr * 0.7, caseLen * 0.72 + noseLen, rr * 0.35);
        ctx.fillStyle = p.steelBright;
        if (pk === 'slug') {
          ctx.fillRect(x + len * 0.72, y - rr * 0.62, len * 0.22, rr * 1.24);
        } else if (pk === 'flechette') {
          for (let fl = -1; fl <= 1; fl++) {
            ctx.fillRect(x + len * 0.68, y + fl * rr * 0.42 - 0.8, len * 0.26, 1.6);
          }
        } else {
          const pCnt = pk === 'birdshot' ? 5 : 3;
          for (let pe = 0; pe < pCnt; pe++) {
            const oy = pk === 'birdshot' ? ((pe - 2) * rr * 0.32) : ((pe - 1) * rr * 0.48);
            ctx.beginPath();
            ctx.arc(x + len * 0.76 + (pe % 2) * rr * 0.5, y + oy, Math.max(0.8, rr * (pk === 'birdshot' ? 0.19 : 0.28)), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        return;
      }

      if (kind === 'nagant') {
        const isWc = vis && vis.profile === 'wadcutter';
        const projCol = (vis && vis.leadNose) ? p.steelSilver : p.copper;
        if (m === 'bullet') {
          const bLen = len * 0.42;
          const pr = rr * 0.68;
          ctx.fillStyle = projCol;
          ctx.beginPath();
          ctx.moveTo(x, y - pr);
          if (isWc) {
            ctx.lineTo(x + bLen, y - pr * 0.92);
            ctx.lineTo(x + bLen, y + pr * 0.92);
          } else {
            ctx.lineTo(x + bLen * 0.58, y - pr);
            ctx.lineTo(x + bLen, y - pr * 0.42);
            ctx.lineTo(x + bLen, y + pr * 0.42);
            ctx.lineTo(x + bLen * 0.58, y + pr);
          }
          ctx.lineTo(x, y + pr);
          ctx.closePath();
          ctx.fill();
          return;
        }

        // Full-length rimmed 7.62x38mmR brass case extending forward to x + len
        ctx.fillStyle = p.brassLight;
        ctx.fillRect(x - 1.5, y - rr * 1.18, 2.5, rr * 2.36);

        const isLive = m === 'live';
        const mouthH = isLive ? rr * 0.80 : rr * 0.94;
        const crimpStart = isLive ? len * 0.78 : len * 0.82;
        ctx.fillStyle = p.brass;
        ctx.beginPath();
        ctx.moveTo(x + 1, y - rr);
        ctx.lineTo(x + crimpStart, y - rr);
        ctx.lineTo(x + len, y - mouthH);
        ctx.lineTo(x + len, y + mouthH);
        ctx.lineTo(x + crimpStart, y + rr);
        ctx.lineTo(x + 1, y + rr);
        ctx.closePath();
        ctx.fill();

        // Cutaway inner chamber showing empty brass walls ahead of the recessed bullet (or hollow spent shell)
        const wallR = rr * 0.68;
        ctx.fillStyle = '#090d14';
        ctx.beginPath();
        ctx.moveTo(x + 3, y - wallR);
        ctx.lineTo(x + crimpStart, y - wallR);
        ctx.lineTo(x + len, y - mouthH * 0.72);
        ctx.lineTo(x + len, y + mouthH * 0.72);
        ctx.lineTo(x + crimpStart, y + wallR);
        ctx.lineTo(x + 3, y + wallR);
        ctx.closePath();
        ctx.fill();

        if (!isLive) {
          const sootW = Math.max(2.5, len * 0.14);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
          ctx.fillRect(x + len - sootW, y - mouthH * 0.72, sootW, mouthH * 1.44);
          return;
        }

        // Powder charge bed behind bullet + recessed projectile seated strictly inside brass mouth
        ctx.fillStyle = '#334155';
        ctx.fillRect(x + 3.5, y - rr * 0.56, Math.max(1, len * 0.36 - 3.5), rr * 1.12);

        const bX0 = x + len * 0.38;
        const bX1 = x + len * 0.82;
        const bMid = bX0 + (bX1 - bX0) * 0.58;
        const pr = rr * 0.64;
        ctx.fillStyle = projCol;
        ctx.beginPath();
        ctx.moveTo(bX0, y - pr);
        if (isWc) {
          ctx.lineTo(bX1, y - pr * 0.92);
          ctx.lineTo(bX1, y + pr * 0.92);
        } else {
          ctx.lineTo(bMid, y - pr);
          ctx.lineTo(bX1, y - pr * 0.42);
          ctx.lineTo(bX1, y + pr * 0.42);
          ctx.lineTo(bMid, y + pr);
        }
        ctx.lineTo(bX0, y + pr);
        ctx.closePath();
        ctx.fill();
        return;
      }

      const neckHalfH = kind === 'rifle' ? rr * 0.65 : kind === 'rimmed' ? rr * 0.72 : rr;
      const caseStyle = (vis && vis.caseStyle) || 'brass';
      const rimCol = caseStyle === 'steel' ? p.gunLight : caseStyle === 'nickel' ? p.steelBright : p.brassLight;
      const caseCol = caseStyle === 'steel' ? p.oliveDrab : caseStyle === 'nickel' ? p.steelSilver : p.brass;
      if (m !== 'bullet') {
        // Rim + Case body (brass, nickel, or lacquered steel)
        ctx.fillStyle = rimCol;
        ctx.fillRect(x - 1.5, y - rr * (kind === 'rimmed' ? 1.18 : 1.04), 2.5, rr * (kind === 'rimmed' ? 2.36 : 2.08));
        ctx.fillStyle = caseCol;
        if (kind === 'rifle' || kind === 'rimmed') {
          ctx.beginPath();
          ctx.moveTo(x + 1, y - rr);
          ctx.lineTo(x + caseLen * 0.74, y - rr);
          ctx.lineTo(x + caseLen, y - neckHalfH);
          ctx.lineTo(x + caseLen, y + neckHalfH);
          ctx.lineTo(x + caseLen * 0.74, y + rr);
          ctx.lineTo(x + 1, y + rr);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(x + 1, y - rr, caseLen - 1, rr * 2);
        }
        if (m === 'spent') {
          const sootW = Math.max(2.5, caseLen * 0.14);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
          ctx.fillRect(x + caseLen - sootW, y - neckHalfH, sootW, neckHalfH * 2);
          const mouthW = Math.max(2.2, len * 0.06);
          ctx.fillStyle = '#090d14';
          ctx.fillRect(x + caseLen - mouthW * 0.85, y - neckHalfH * 0.72, mouthW * 0.9, neckHalfH * 1.44);
          return;
        }
      }

      // Projectile nose ('live' seated in case neck, or 'bullet' flying down bore)
      const tipX0 = m === 'bullet' ? x : (x + caseLen);
      const pr = kind === 'rifle' ? rr * 0.65 : kind === 'rimmed' ? rr * 0.72 : rr * 0.92;
      const prof = (vis && vis.profile) || 'fmj_rn';
      const bodyCol = (vis && vis.leadNose) ? p.steelSilver : p.copper;
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      if (prof === 'wadcutter') {
        ctx.moveTo(tipX0, y - pr);
        ctx.lineTo(tipX0 + noseLen * 0.82, y - pr * 0.86);
        ctx.lineTo(tipX0 + noseLen * 0.82, y + pr * 0.86);
        ctx.lineTo(tipX0, y + pr);
      } else if (prof === 'fn' || prof === 'jhp' || prof === 'soft_point' || kind === 'rimmed') {
        ctx.moveTo(tipX0, y - pr);
        ctx.lineTo(tipX0 + noseLen * 0.94, y - pr * 0.36);
        ctx.lineTo(tipX0 + noseLen * 0.94, y + pr * 0.36);
        ctx.lineTo(tipX0, y + pr);
      } else if (kind === 'rifle' || prof === 'spitzer' || prof === 'ap' || prof === 'tracer' || prof === 'match_otm') {
        ctx.moveTo(tipX0, y - pr);
        ctx.lineTo(tipX0 + noseLen, y);
        ctx.lineTo(tipX0, y + pr);
      } else {
        ctx.moveTo(tipX0, y - pr);
        ctx.quadraticCurveTo(tipX0 + noseLen * 1.15, y, tipX0, y + pr);
      }
      ctx.closePath();
      ctx.fill();

      // Bullet-tip identification markings & hollow-point cavity
      if (prof === 'jhp') {
        ctx.fillStyle = '#090d14';
        ctx.fillRect(tipX0 + noseLen * 0.72, y - pr * 0.28, noseLen * 0.24, pr * 0.56);
      } else if (prof === 'soft_point') {
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(tipX0 + noseLen * 0.66, y - pr * 0.32, noseLen * 0.28, pr * 0.64);
      } else if (vis && vis.tipColor) {
        ctx.fillStyle = vis.tipColor;
        ctx.beginPath();
        ctx.moveTo(tipX0 + noseLen * 0.58, y - pr * 0.42);
        ctx.lineTo(tipX0 + noseLen, y);
        ctx.lineTo(tipX0 + noseLen * 0.58, y + pr * 0.42);
        ctx.closePath();
        ctx.fill();
        if (vis.tipBand) {
          ctx.fillStyle = vis.tipBand;
          ctx.fillRect(tipX0 + noseLen * 0.44, y - pr * 0.48, noseLen * 0.16, pr * 0.96);
        }
      }
    }

    _drawPhaseCartridgeCycle(ctx, kin, chX, chY, cLen, cR, kind, p, ejectDirUp, magFeedX, magFeedY, opts) {
      const cfg = opts || {};
      const sc = cfg.sc || 1;
      const feedStyle = cfg.feedStyle || 'mag_ramp';
      const exStart = cfg.exStart !== undefined ? cfg.exStart : 0.16;
      const exEnd = cfg.exEnd !== undefined ? cfg.exEnd : 0.48;
      const feedStart = cfg.feedStart !== undefined ? cfg.feedStart : 0.48;
      const feedEnd = cfg.feedEnd !== undefined ? cfg.feedEnd : 0.90;
      const beltY = cfg.beltY !== undefined ? cfg.beltY : magFeedY;

      const noseRatio = kind === 'rifle' ? 0.36 : kind === 'rimmed' ? 0.32 : kind === 'shotgun' ? 0.22 : 0.28;
      const caseLen = cLen * (1 - noseRatio);
      // Always start fed cartridges completely behind the breech face so they never slice diagonally through barrel steel
      const rearX = Math.min(magFeedX, chX - cLen - 4 * sc);

      const self = this;
      function drawRotated(cartX, cartY, rotRad, mode, visOpt) {
        if (Math.abs(rotRad) < 1e-4) {
          self._drawCartridge(ctx, cartX, cartY, cLen, cR, kind, p, mode, visOpt);
          return;
        }
        ctx.save();
        ctx.translate(cartX + cLen * 0.45, cartY);
        ctx.rotate(rotRad);
        self._drawCartridge(ctx, -cLen * 0.45, 0, cLen, cR, kind, p, mode, visOpt);
        ctx.restore();
      }

      function drawStraightExtractAndEject(exT, modeOverride, visOpt) {
        const cartMode = modeOverride || 'spent';
        // Primary axial extraction: case slides strictly horizontally out of chamber before ejector kicks it clear
        const clearX = chX - (caseLen + 5 * sc);
        if (exT <= 0.56) {
          const u = exT / 0.56;
          const exX = chX + (clearX - chX) * u;
          self._drawCartridge(ctx, exX, chY, cLen, cR, kind, p, cartMode, visOpt);
        } else {
          const k = (exT - 0.56) / 0.44;
          const exX = clearX - k * 24 * sc;
          const exY = chY + (ejectDirUp ? -k * 28 * sc : k * 24 * sc);
          const rot = ejectDirUp ? -k * 0.95 : k * 0.85;
          drawRotated(exX, exY, rot, cartMode, visOpt);
        }
      }

      if (feedStyle === 'mag_ramp' || feedStyle === 'open_bolt_mag_ramp' || feedStyle === 'long_recoil_mag') {
        // Chamfered steel feed ramp bevel guiding bullet nose safely up before chamber entry
        ctx.fillStyle = p.gunLight;
        ctx.beginPath();
        ctx.moveTo(chX - 7 * sc, chY + cR + 7 * sc);
        ctx.lineTo(chX, chY + cR + 1.5 * sc);
        ctx.lineTo(chX, chY + cR + 7 * sc);
        ctx.closePath();
        ctx.fill();
      }

      if (kin.isRechamber && kin.active) {
        const prevVis = kin.prevAmmo || this._activeAmmoVis;
        const nextVis = kin.nextAmmo || this._activeAmmoVis;
        const isOpenBolt = feedStyle === 'open_bolt_mag_ramp' || feedStyle === 'open_bolt_belt_push' || feedStyle === 'open_bolt_belt_two_stage';
        if (isOpenBolt) {
          const isBelt = feedStyle !== 'open_bolt_mag_ramp';
          const fy = isBelt ? beltY : magFeedY;
          const swapY = kin.prog < 0.44
            ? fy + (isBelt ? -12 : 12) * sc * (kin.prog / 0.44)
            : fy + (isBelt ? -12 : 12) * sc * Math.max(0, 1 - (kin.prog - 0.44) / 0.44);
          this._drawCartridge(ctx, rearX, swapY, cLen, cR, kind, p, 'live', kin.prog < 0.44 ? prevVis : nextVis);
          return;
        }
        if (kin.prog < 0.44) {
          const exT = kin.prog / 0.44;
          drawStraightExtractAndEject(exT, 'live', prevVis);
        } else if (kin.prog < 0.92) {
          const fT = (kin.prog - 0.44) / 0.48;
          if (feedStyle === 'lifter' || feedStyle === 'long_recoil_lifter' || feedStyle === 'belt_two_stage') {
            const startY = feedStyle === 'belt_two_stage' ? beltY : magFeedY;
            if (fT < 0.44) {
              const u = fT / 0.44;
              this._drawCartridge(ctx, rearX, startY + (chY - startY) * u, cLen, cR, kind, p, 'live', nextVis);
            } else {
              const u = (fT - 0.44) / 0.56;
              this._drawCartridge(ctx, rearX + (chX - rearX) * u, chY, cLen, cR, kind, p, 'live', nextVis);
            }
          } else if (feedStyle === 'breech_hand') {
            const handRearX = rearX - 10 * sc;
            this._drawCartridge(ctx, handRearX + (chX - handRearX) * fT, chY, cLen, cR, kind, p, 'live', nextVis);
          } else {
            const throatX = chX - cLen * 0.85;
            const startY = (feedStyle === 'belt_push') ? beltY : magFeedY;
            if (fT < 0.42) {
              const u = fT / 0.42;
              const fx = rearX + (throatX - rearX) * u;
              const fy = startY + (chY - startY) * u;
              drawRotated(fx, fy, (feedStyle === 'belt_push' ? 0.16 : -0.22) * Math.sin(u * Math.PI), 'live', nextVis);
            } else {
              const u = (fT - 0.42) / 0.58;
              this._drawCartridge(ctx, throatX + (chX - throatX) * u, chY, cLen, cR, kind, p, 'live', nextVis);
            }
          }
        } else {
          this._drawCartridge(ctx, chX, chY, cLen, cR, kind, p, 'live', nextVis);
        }
        return;
      }

      if (feedStyle === 'open_bolt_mag_ramp') {
        // Open-bolt blowback SMGs: sits open on sear -> slam forward & strip up ramp (0..0.14) -> ignite/bore (0.14..0.28) -> straight extract & eject (0.28..0.54) -> wait on sear
        if (!kin.active) {
          this._drawCartridge(ctx, rearX, magFeedY, cLen, cR, kind, p, 'live');
          return;
        }
        if (kin.prog < 0.14) {
          const fT = kin.prog / 0.14;
          const throatX = chX - cLen * 0.85;
          if (fT < 0.42) {
            const u = fT / 0.42;
            const fx = rearX + (throatX - rearX) * u;
            const fy = magFeedY + (chY - magFeedY) * u;
            drawRotated(fx, fy, -Math.sin(u * Math.PI) * 0.22, 'live');
          } else {
            const u = (fT - 0.42) / 0.58;
            this._drawCartridge(ctx, throatX + (chX - throatX) * u, chY, cLen, cR, kind, p, 'live');
          }
        } else if (kin.prog < 0.28) {
          this._drawCartridge(ctx, chX, chY, cLen, cR, kind, p, 'spent');
          const flyShift = ((kin.prog - 0.14) / 0.14) * 105 * sc;
          this._drawCartridge(ctx, chX + caseLen + flyShift, chY, cLen, cR, kind, p, 'bullet');
        } else if (kin.prog < 0.54) {
          const exT = (kin.prog - 0.28) / 0.26;
          drawStraightExtractAndEject(exT);
          if (exT > 0.45) this._drawCartridge(ctx, rearX, magFeedY, cLen, cR, kind, p, 'live');
        } else {
          this._drawCartridge(ctx, rearX, magFeedY, cLen, cR, kind, p, 'live');
        }
        return;
      }

      if (feedStyle === 'long_recoil_lifter' || feedStyle === 'long_recoil_mag') {
        // True long recoil: barrel + bolt travel ALL THE WAY BACK together (0.12..0.46) -> barrel snaps forward first off empty brass (0.46..0.66) -> lifter/ramp feed + bolt close (0.66..0.92)
        const barrelShift = cfg.barrelShift || 0;
        if (!kin.active || kin.prog < 0.04 || kin.prog >= 0.92) {
          this._drawCartridge(ctx, chX, chY, cLen, cR, kind, p, 'live');
          return;
        }
        if (kin.prog < 0.12) {
          this._drawCartridge(ctx, chX, chY, cLen, cR, kind, p, 'spent');
          const flyShift = ((kin.prog - 0.04) / 0.08) * 105 * sc;
          this._drawCartridge(ctx, chX + caseLen + flyShift, chY, cLen, cR, kind, p, 'bullet');
        } else if (kin.prog < 0.46) {
          // Locked barrel + bolt carrying empty spent brass straight backward horizontally inside chamber
          this._drawCartridge(ctx, chX - barrelShift, chY, cLen, cR, kind, p, 'spent');
        } else if (kin.prog < 0.66) {
          // Barrel has snapped forward uncovering spent brass held by bolt head -> straight clear -> ejector kick
          const ejectT = (kin.prog - 0.46) / 0.20;
          const clearX = chX - 44 * sc;
          if (ejectT <= 0.50) {
            this._drawCartridge(ctx, clearX, chY, cLen, cR, kind, p, 'spent');
          } else {
            const k = (ejectT - 0.50) / 0.50;
            const exX = clearX - k * 20 * sc;
            const exY = chY + (ejectDirUp ? -k * 26 * sc : k * 22 * sc);
            const rot = ejectDirUp ? -k * 0.95 : k * 0.85;
            drawRotated(exX, exY, rot, 'spent');
          }
        } else {
          const fT = (kin.prog - 0.66) / 0.26;
          if (feedStyle === 'long_recoil_lifter') {
            if (fT < 0.44) {
              const u = fT / 0.44;
              this._drawCartridge(ctx, rearX, magFeedY + (chY - magFeedY) * u, cLen, cR, kind, p, 'live');
            } else {
              const u = (fT - 0.44) / 0.56;
              this._drawCartridge(ctx, rearX + (chX - rearX) * u, chY, cLen, cR, kind, p, 'live');
            }
          } else {
            const throatX = chX - cLen * 0.85;
            if (fT < 0.42) {
              const u = fT / 0.42;
              const fx = rearX + (throatX - rearX) * u;
              const fy = magFeedY + (chY - magFeedY) * u;
              drawRotated(fx, fy, -Math.sin(u * Math.PI) * 0.22, 'live');
            } else {
              const u = (fT - 0.42) / 0.58;
              this._drawCartridge(ctx, throatX + (chX - throatX) * u, chY, cLen, cR, kind, p, 'live');
            }
          }
        }
        return;
      }

      const isOpenBeltPush = feedStyle === 'open_bolt_belt_push';
      const isOpenBeltTwoStage = feedStyle === 'open_bolt_belt_two_stage';
      if (isOpenBeltPush || isOpenBeltTwoStage) {
        // Open-bolt cycle: sits open-breech -> slam forward (0..0.14) -> ignite/bore travel (0.14..0.28) -> axial extract/eject (0.28..0.54) -> index/drop & catch on sear (0.54..1.0)
        const beltWaitX = chX - cLen * 0.55;
        if (!kin.active) {
          if (isOpenBeltPush) {
            this._drawCartridge(ctx, rearX, beltY, cLen, cR, kind, p, 'live');
          } else {
            this._drawCartridge(ctx, rearX, chY, cLen, cR, kind, p, 'live');
            this._drawCartridge(ctx, beltWaitX, beltY, cLen, cR, kind, p, 'live');
          }
          return;
        }
        if (kin.prog < 0.14) {
          const fT = kin.prog / 0.14;
          if (isOpenBeltPush) {
            if (fT < 0.42) {
              const u = fT / 0.42;
              const targetX = chX - cLen * 0.78;
              const fx = rearX + (targetX - rearX) * u;
              const fy = beltY + (chY - beltY) * u;
              drawRotated(fx, fy, Math.sin(u * Math.PI) * 0.14, 'live');
            } else {
              const u = (fT - 0.42) / 0.58;
              const startX = chX - cLen * 0.78;
              this._drawCartridge(ctx, startX + (chX - startX) * u, chY, cLen, cR, kind, p, 'live');
            }
          } else {
            const fx = rearX + (chX - rearX) * fT;
            this._drawCartridge(ctx, fx, chY, cLen, cR, kind, p, 'live');
            this._drawCartridge(ctx, beltWaitX, beltY, cLen, cR, kind, p, 'live');
          }
        } else if (kin.prog < 0.28) {
          this._drawCartridge(ctx, chX, chY, cLen, cR, kind, p, 'spent');
          const flyShift = ((kin.prog - 0.14) / 0.14) * 105 * sc;
          this._drawCartridge(ctx, chX + caseLen + flyShift, chY, cLen, cR, kind, p, 'bullet');
          if (isOpenBeltTwoStage) {
            this._drawCartridge(ctx, beltWaitX, beltY, cLen, cR, kind, p, 'live');
          }
        } else if (kin.prog < 0.54) {
          const exT = (kin.prog - 0.28) / 0.26;
          drawStraightExtractAndEject(exT);
          if (isOpenBeltTwoStage) {
            const pullX = beltWaitX + (rearX - beltWaitX) * Math.min(1, exT * 1.12);
            this._drawCartridge(ctx, pullX, beltY, cLen, cR, kind, p, 'live');
          } else if (exT > 0.45) {
            this._drawCartridge(ctx, rearX, beltY, cLen, cR, kind, p, 'live');
          }
        } else {
          if (isOpenBeltPush) {
            this._drawCartridge(ctx, rearX, beltY, cLen, cR, kind, p, 'live');
          } else {
            const dropU = Math.min(1, (kin.prog - 0.54) / 0.30);
            const fy = beltY + (chY - beltY) * dropU;
            this._drawCartridge(ctx, rearX, fy, cLen, cR, kind, p, 'live');
            if (dropU > 0.6) {
              this._drawCartridge(ctx, beltWaitX, beltY, cLen, cR, kind, p, 'live');
            }
          }
        }
        return;
      }

      // Closed-bolt / breech actions
      const beltPocketX = chX - cLen * 0.55;
      if (!kin.active || kin.prog < 0.04 || kin.prog >= feedEnd) {
        this._drawCartridge(ctx, chX, chY, cLen, cR, kind, p, 'live');
        if (feedStyle === 'belt_two_stage') {
          this._drawCartridge(ctx, beltPocketX, beltY, cLen, cR, kind, p, 'live');
        } else if (feedStyle === 'belt_push') {
          this._drawCartridge(ctx, rearX, beltY, cLen, cR, kind, p, 'live');
        }
        return;
      }
      if (kin.prog < exStart) {
        // Ignited empty spent brass remains in chamber while projectile accelerates horizontally down bore
        if (kind !== 'ball') this._drawCartridge(ctx, chX, chY, cLen, cR, kind, p, 'spent');
        const flyShift = ((kin.prog - 0.04) / Math.max(0.05, exStart - 0.04)) * 105 * sc;
        this._drawCartridge(ctx, chX + caseLen + flyShift, chY, cLen, cR, kind, p, 'bullet');
        if (feedStyle === 'belt_two_stage') {
          this._drawCartridge(ctx, beltPocketX, beltY, cLen, cR, kind, p, 'live');
        } else if (feedStyle === 'belt_push') {
          this._drawCartridge(ctx, rearX, beltY, cLen, cR, kind, p, 'live');
        }
      } else if (kin.prog < exEnd) {
        const exT = (kin.prog - exStart) / Math.max(0.05, exEnd - exStart);
        drawStraightExtractAndEject(exT);
        if (feedStyle === 'belt_two_stage') {
          const pullX = beltPocketX + (rearX - beltPocketX) * Math.min(1, exT * 1.15);
          this._drawCartridge(ctx, pullX, beltY, cLen, cR, kind, p, 'live');
        } else if (feedStyle === 'belt_push') {
          this._drawCartridge(ctx, rearX, beltY, cLen, cR, kind, p, 'live');
        }
      } else {
        // Multi-stage feed & straight axial chambering (zero diagonal cutting through chamber walls)
        const fT = Math.min(1, Math.max(0, (kin.prog - feedStart) / Math.max(0.05, feedEnd - feedStart)));
        if (feedStyle === 'lifter' || feedStyle === 'belt_two_stage') {
          const startY = feedStyle === 'belt_two_stage' ? beltY : magFeedY;
          if (fT < 0.44) {
            const u = fT / 0.44;
            this._drawCartridge(ctx, rearX, startY + (chY - startY) * u, cLen, cR, kind, p, 'live');
          } else {
            const u = (fT - 0.44) / 0.56;
            this._drawCartridge(ctx, rearX + (chX - rearX) * u, chY, cLen, cR, kind, p, 'live');
          }
          if (feedStyle === 'belt_two_stage' && fT > 0.55) {
            this._drawCartridge(ctx, beltPocketX, beltY, cLen, cR, kind, p, 'live');
          }
        } else if (feedStyle === 'belt_push') {
          const throatX = chX - cLen * 0.80;
          if (fT < 0.38) {
            const u = fT / 0.38;
            const fx = rearX + (throatX - rearX) * u;
            const fy = beltY + (chY - beltY) * u;
            drawRotated(fx, fy, Math.sin(u * Math.PI) * 0.16, 'live');
          } else {
            const u = (fT - 0.38) / 0.62;
            this._drawCartridge(ctx, throatX + (chX - throatX) * u, chY, cLen, cR, kind, p, 'live');
            this._drawCartridge(ctx, rearX, beltY, cLen, cR, kind, p, 'live');
          }
        } else if (feedStyle === 'breech_hand') {
          const handRearX = rearX - 10 * sc;
          this._drawCartridge(ctx, handRearX + (chX - handRearX) * fT, chY, cLen, cR, kind, p, 'live');
        } else {
          // 'mag_ramp': lift/pitch gently up the feed ramp BEHIND the chamber mouth, then ram strictly horizontally into chamber
          const throatX = chX - cLen * 0.85;
          if (fT < 0.42) {
            const u = fT / 0.42;
            const fx = rearX + (throatX - rearX) * u;
            const fy = magFeedY + (chY - magFeedY) * u;
            drawRotated(fx, fy, -Math.sin(u * Math.PI) * 0.22, 'live');
          } else {
            const u = (fT - 0.42) / 0.58;
            this._drawCartridge(ctx, throatX + (chX - throatX) * u, chY, cLen, cR, kind, p, 'live');
          }
        }
      }
    }

    _drawHelicalSpring(ctx, x0, y0, x1, y1, coils, rad, p) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) return;
      const ux = dx / dist;
      const uy = dy / dist;
      const nx = -uy * rad;
      const ny = ux * rad;
      const step = dist / Math.max(2, coils * 2);

      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      for (let i = 0; i < coils * 2; i++) {
        const pA = i * step;
        const pB = (i + 1) * step;
        const sA = i % 2 === 0 ? -1 : 1;
        const sB = i % 2 === 0 ? 1 : -1;
        ctx.strokeStyle = i % 2 === 0 ? p.steelDark : p.steelBright;
        ctx.beginPath();
        ctx.moveTo(x0 + ux * pA + nx * sA, y0 + uy * pA + ny * sA);
        ctx.lineTo(x0 + ux * pB + nx * sB, y0 + uy * pB + ny * sB);
        ctx.stroke();
      }
    }

    _drawCutawayMag(ctx, x, y, w, h, tiltRad, cartKind, feedFrac, p, schlieren) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tiltRad);
      ctx.fillStyle = schlieren ? '#090d14' : '#080c12';
      ctx.fillRect(-w * 0.5, 0, w, h);
      ctx.strokeStyle = p.gunLight;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-w * 0.5, 0, w, h);

      // Stacked cartridges inside mag + follower + mag spring
      const stepY = Math.max(7.5, h * 0.19);
      const pushUp = Math.min(stepY * 0.7, feedFrac * stepY * 0.7);
      const nRounds = Math.min(4, Math.max(2, Math.floor((h * 0.65) / stepY)));
      for (let i = 0; i < nRounds; i++) {
        const ry = 6 + i * stepY - pushUp * 0.5;
        this._drawCartridge(ctx, -w * 0.42, ry, w * 0.84, Math.max(2.2, stepY * 0.32), cartKind, p, false);
      }
      const followY = 8 + nRounds * stepY - pushUp * 0.4;
      ctx.fillStyle = p.amber;
      ctx.fillRect(-w * 0.4, followY, w * 0.8, 3);
      this._drawHelicalSpring(ctx, 0, followY + 4, 0, h - 3, 4, w * 0.25, p);
      ctx.restore();
    }

    _drawGasFlowArrow(ctx, x0, y0, x1, y1, intensity, color) {
      if (intensity <= 0.04) return;
      const ang = Math.atan2(y1 - y0, x1 - x0);
      ctx.save();
      ctx.globalAlpha = Math.min(1, intensity * 0.95);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - Math.cos(ang - 0.5) * 6, y1 - Math.sin(ang - 0.5) * 6);
      ctx.lineTo(x1 - Math.cos(ang + 0.5) * 6, y1 - Math.sin(ang + 0.5) * 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawCallout(ctx, tx, ty, lx, ly, text, color, align, boxLeft, boxRight) {
      ctx.save();
      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      const tw = ctx.measureText(text).width;
      let finalLx = lx;
      if (align === 'left') finalLx = Math.max(boxLeft + 4, Math.min(boxRight - tw - 8, lx));
      else if (align === 'right') finalLx = Math.min(boxRight - 4, Math.max(boxLeft + tw + 8, lx));
      else finalLx = Math.max(boxLeft + tw * 0.5 + 6, Math.min(boxRight - tw * 0.5 - 6, lx));

      const elbowX = tx + (finalLx - tx) * 0.42;
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(elbowX, ly);
      ctx.lineTo(finalLx, ly);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
      ctx.fill();

      const pillX = align === 'left' ? finalLx - 3 : align === 'right' ? finalLx - tw - 3 : finalLx - tw * 0.5 - 3;
      ctx.fillStyle = 'rgba(11, 16, 23, 0.78)';
      ctx.fillRect(pillX, ly - 8, tw + 6, 16);

      ctx.fillStyle = color;
      ctx.textAlign = align || 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, finalLx, ly);
      ctx.restore();
    }

    _drawTimelineStrip(ctx, x, y, w, prog, active, p, schlieren, isRechamber) {
      const stages = isRechamber ? ['UNLOCK', 'EJECT OLD', 'FEED NEW', 'CHAMBER', 'LOCK'] : ['IGNITE', 'UNLOCK', 'EXTRACT', 'FEED', 'LOCK'];
      const segW = w / stages.length;
      ctx.save();
      ctx.fillStyle = schlieren ? 'rgba(15, 23, 42, 0.85)' : p.hudBg;
      ctx.fillRect(x, y, w, 17);
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, 17);

      const activeIdx = !active ? 4 : prog < 0.14 ? 0 : prog < 0.28 ? 1 : prog < 0.56 ? 2 : prog < 0.90 ? 3 : 4;
      if (active) {
        ctx.fillStyle = p.cyanGlow;
        ctx.globalAlpha = 0.24;
        ctx.fillRect(x + 1, y + 1, Math.max(2, (w - 2) * prog), 15);
        ctx.globalAlpha = 1;
      }

      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      for (let i = 0; i < stages.length; i++) {
        const sx = x + i * segW;
        if (i > 0) {
          ctx.strokeStyle = p.border;
          ctx.beginPath();
          ctx.moveTo(sx, y + 2);
          ctx.lineTo(sx, y + 15);
          ctx.stroke();
        }
        ctx.fillStyle = i === activeIdx ? (active ? p.amber : p.success) : p.muted;
        ctx.fillText(stages[i], sx + segW * 0.5, y + 8.5);
      }
      ctx.restore();
    }

    draw(readoutEl) {
      const st = this.getState();
      const weapon = st.weapon;
      const supp = computeSuppressionMetrics(weapon, st.suppressorMode, st.wipeIntegrity, st.wipeWetMode, st.wetFluid, st.ammoTypeId || st.shotgunPayload);
      const kin = this.getCycleKinematics(st);
      const ball = computeBallistics(weapon, st.ammoMode, st.ammoTypeId || st.shotgunPayload, st.rangeMeters);
      this._activeAmmoVis = ball.visual;
      this._cartVisOverride = (kin.active && kin.isRechamber && kin.prog < 0.44 && kin.prevAmmo)
        ? kin.prevAmmo
        : (kin.active && kin.isRechamber && kin.nextAmmo ? kin.nextAmmo : null);

      if (readoutEl) {
        const nextTxt = this.getPhaseText(weapon, kin);
        if (nextTxt !== this._lastReadout) {
          readoutEl.textContent = nextTxt;
          this._lastReadout = nextTxt;
        }
      }

      if (!st.cutawayEnabled || !this.ctx || this.width <= 0 || this.height <= 0) return;

      const ctx = this.ctx;
      const p = this.palette;
      const w = this.width;
      const h = this.height;
      const schlieren = st.schlierenEnabled;

      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // CAD Blueprint background + minor/major engineering grid
      ctx.fillStyle = schlieren ? '#0b0f17' : p.xrayBg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = schlieren ? 'rgba(148, 163, 184, 0.08)' : p.gridLine;
      ctx.lineWidth = 1;
      for (let gx = 20; gx < w; gx += 20) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 20; gy < h; gy += 20) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      const hasSupp = supp.mode !== 'none' && weapon.canSuppress;
      const stackXray = hasSupp && w < 600;
      if (stackXray) {
        const splitY = Math.round(h * 0.59);
        ctx.save();
        ctx.beginPath();
        ctx.rect(8, 4, w - 16, Math.max(40, splitY - 8));
        ctx.clip();
        this._drawActionMechanism(ctx, weapon, kin, 10, 6, Math.max(120, w - 20), Math.max(60, splitY - 12), p, schlieren);
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = p.border;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(12, splitY);
        ctx.lineTo(w - 12, splitY);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(8, splitY + 4, w - 16, Math.max(40, h - splitY - 8));
        ctx.clip();
        this._drawSuppressorZoom(ctx, weapon, supp, st, 10, splitY + 6, Math.max(120, w - 20), Math.max(60, h - splitY - 12), p, schlieren);
        ctx.restore();
      } else {
        const actionW = hasSupp ? Math.round(w * 0.63) : w - 16;

        ctx.save();
        ctx.beginPath();
        ctx.rect(8, 6, actionW - 8, h - 12);
        ctx.clip();
        this._drawActionMechanism(ctx, weapon, kin, 14, 10, actionW - 22, h - 20, p, schlieren);
        ctx.restore();

        if (hasSupp) {
          const splitX = Math.round(w * 0.64);
          ctx.save();
          ctx.strokeStyle = p.border;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(splitX, 10);
          ctx.lineTo(splitX, h - 10);
          ctx.stroke();
          ctx.restore();

          this._drawSuppressorZoom(ctx, weapon, supp, st, splitX + 12, 12, w - splitX - 24, h - 24, p, schlieren);
        }
      }

      ctx.restore();
      this._cartVisOverride = null;
    }

    _drawActionMechanism(ctx, weapon, kin, ox, oy, aw, ah, p, schlieren) {
      const drawH = ah - 22;
      const cy = oy + Math.round(drawH * 0.49);
      const sc = Math.min(1.16, Math.max(0.48, Math.min(aw / 440, drawH / 160)));
      const cx = ox + Math.round(aw * 0.48);
      const textMuted = schlieren ? '#94a3b8' : p.muted;
      const steel = p.steelBright;
      const chamberX = cx + 28 * sc;
      const act = weapon.actionType;
      const boxL = ox;
      const boxR = ox + aw;
      const drawWall = this._drawHatchedWall.bind(this);
      const drawBore = this._drawRifledBore.bind(this);

      this._drawTimelineStrip(ctx, ox + 2, oy + ah - 18, Math.max(120, aw - 4), kin.prog, kin.active, p, schlieren, kin.isRechamber);

      if (act === 'muzzle_loader') {
        // Hatched iron octagon barrel + threaded steel breech plug + drilled touch hole + brass flashpan + flintlock lock
        drawBore(ctx, cx - 54 * sc, cy - 4 * sc, 185 * sc, 10 * sc, 9 * sc, 52 * sc, p, schlieren);
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(cx - 72 * sc, cy - 14 * sc, 20 * sc, 20 * sc);
        ctx.strokeStyle = p.gunDark;
        for (let th = 0; th < 4; th++) {
          ctx.beginPath();
          ctx.moveTo(cx - 67 * sc + th * 4 * sc, cy - 14 * sc);
          ctx.lineTo(cx - 65 * sc + th * 4 * sc, cy + 6 * sc);
          ctx.stroke();
        }

        // Granular black powder + patched .69 ball (or Buck & Ball) firing / rechamber ramrod seating
        let ballX = cx + 6 * sc;
        let ballMode = 'live';
        let ballVis = this._activeAmmoVis;
        if (kin.active && kin.isRechamber) {
          if (kin.prog < 0.38) {
            ballX = cx + (6 + (kin.prog / 0.38) * 112) * sc;
            ballVis = kin.prevAmmo || ballVis;
          } else {
            const seatU = Math.min(1, (kin.prog - 0.38) / 0.56);
            ballX = cx + (118 - seatU * 112) * sc;
            ballVis = kin.nextAmmo || ballVis;
          }
          // Ramrod pushing ball down bore during reload
          ctx.fillStyle = p.woodLight;
          ctx.fillRect(ballX + 10 * sc, cy - 5.5 * sc, Math.max(12, cx + 132 * sc - (ballX + 10 * sc)), 3 * sc);
          ctx.fillStyle = p.brassLight;
          ctx.fillRect(ballX + 8 * sc, cy - 6.5 * sc, 4 * sc, 5 * sc);
        } else if (kin.active) {
          ballX = kin.prog < 0.22 ? cx + (4 + (kin.prog / 0.22) * 110) * sc : cx + 8 * sc;
          ballMode = kin.prog > 0.05 && kin.prog < 0.22 ? 'bullet' : 'live';
        }
        this._drawCartridge(ctx, ballX, cy - 4 * sc, 26 * sc, 8.5 * sc, 'ball', p, ballMode, ballVis);

        const panFire = (!kin.isRechamber && kin.active && kin.prog < 0.26) ? Math.sin((kin.prog / 0.26) * Math.PI) : 0;
        this._drawGasGlow(ctx, cx - 34 * sc, cy + 16 * sc, 28 * sc, 14 * sc, panFire);
        this._drawGasGlow(ctx, cx - 18 * sc, cy - 4 * sc, 52 * sc, 13 * sc, kin.burn);
        this._drawGasFlowArrow(ctx, cx - 36 * sc, cy + 15 * sc, cx - 36 * sc, cy - 1 * sc, panFire, p.amber);

        // Drilled touch hole + brass flashpan + frizzen steel + gooseneck flint cock
        ctx.fillStyle = '#070b11';
        ctx.fillRect(cx - 38 * sc, cy + 5 * sc, 5 * sc, 14 * sc);
        ctx.fillStyle = p.brass;
        ctx.fillRect(cx - 48 * sc, cy + 16 * sc, 26 * sc, 7 * sc);

        ctx.save();
        ctx.translate(cx - 22 * sc, cy + 15 * sc);
        ctx.rotate(kin.active && kin.prog < 0.62 ? 0.78 : 0);
        ctx.fillStyle = steel;
        ctx.fillRect(-3 * sc, -26 * sc, 6 * sc, 26 * sc);
        ctx.restore();

        ctx.save();
        ctx.translate(cx - 72 * sc, cy + 16 * sc);
        ctx.rotate(-0.46 + kin.hammer * 0.66);
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(-4 * sc, -32 * sc, 8 * sc, 32 * sc);
        ctx.fillStyle = p.amber;
        ctx.fillRect(1 * sc, -31 * sc, 13 * sc, 7.5 * sc);
        ctx.restore();

        this._drawCallout(ctx, cx - 64 * sc, cy - 16 * sc, boxL + 10, oy + 14, 'Flint + Gooseneck Cock', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 35 * sc, cy + 20 * sc, cx - 25 * sc, cy + 44 * sc, 'Touch Hole & Brass Pan', textMuted, 'center', boxL, boxR);
        this._drawCallout(ctx, cx + 10 * sc, cy - 14 * sc, boxR - 10, oy + 14, 'Threaded Breech Plug + Ball', p.primary, 'right', boxL, boxR);
      } else if (act === 'falling_block') {
        drawWall(ctx, cx - 100 * sc, cy - 34 * sc, 132 * sc, 9 * sc, p, schlieren);
        drawWall(ctx, cx - 100 * sc, cy + 25 * sc, 102 * sc, 9 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy, 104 * sc, 9.5 * sc, 8 * sc, 48 * sc, p, schlieren);

        this._drawGasGlow(ctx, chamberX + 18 * sc, cy, 38 * sc, 15 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX, cy, 42 * sc, 6.2 * sc, 'rimmed', p, true, chamberX - 48 * sc, cy, { feedStyle: 'breech_hand', sc: sc });

        // Sliding vertical steel breechblock + diagonal internal firing pin + underlever link
        const dropY = kin.stroke * 34 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(cx - 4 * sc, cy - 20 * sc + dropY, 29 * sc, 36 * sc);
        ctx.strokeStyle = p.primary;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx - 4 * sc, cy - 20 * sc + dropY, 29 * sc, 36 * sc);
        // Firing pin channel inside sliding block
        ctx.fillStyle = p.amber;
        ctx.fillRect(cx + 2 * sc, cy - 2 * sc + dropY, 20 * sc, 3.5 * sc);

        // Hinged Underlever + pivoting link
        ctx.save();
        ctx.translate(cx + 18 * sc, cy + 29 * sc);
        ctx.rotate(kin.stroke * 0.72);
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(-82 * sc, -3 * sc, 82 * sc, 7 * sc);
        ctx.restore();

        this._drawCallout(ctx, cx + 10 * sc, cy - 14 * sc + dropY, cx + 6 * sc, oy + 14, 'Vertical Sliding Breechblock', p.primary, 'center', boxL, boxR);
        this._drawCallout(ctx, cx + 12 * sc, cy + dropY, boxL + 12, cy - 30 * sc, 'Diagonal Firing Pin', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 34 * sc, cy + 32 * sc, cx - 28 * sc, cy + 52 * sc, 'Hinged Underlever', textMuted, 'center', boxL, boxR);
      } else if (act === 'lever_action') {
        drawWall(ctx, cx - 108 * sc, cy - 32 * sc, 138 * sc, 8.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 4 * sc, 108 * sc, 8.5 * sc, 7 * sc, 42 * sc, p, schlieren);

        // Underbarrel cutaway tubular magazine with stacked rimmed .30-30 cartridges & mag spring
        const magY = cy + 16 * sc;
        ctx.fillStyle = '#070b11';
        ctx.fillRect(chamberX - 6 * sc, magY, 106 * sc, 13 * sc);
        ctx.strokeStyle = p.gunLight;
        ctx.strokeRect(chamberX - 6 * sc, magY, 106 * sc, 13 * sc);
        const magPush = kin.active && kin.prog > 0.45 ? Math.sin((kin.prog - 0.45) * Math.PI) * 8 * sc : 0;
        this._drawCartridge(ctx, chamberX - 2 * sc - magPush, magY + 6.5 * sc, 32 * sc, 4.8 * sc, 'rimmed', p, false);
        this._drawCartridge(ctx, chamberX + 34 * sc - magPush, magY + 6.5 * sc, 32 * sc, 4.8 * sc, 'rimmed', p, false);
        this._drawHelicalSpring(ctx, chamberX + 68 * sc - magPush, magY + 6.5 * sc, chamberX + 98 * sc, magY + 6.5 * sc, 6, 4.2 * sc, p);

        this._drawGasGlow(ctx, chamberX + 12 * sc, cy - 4 * sc, 36 * sc, 14 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX, cy - 4 * sc, 36 * sc, 5.2 * sc, 'rimmed', p, true, cx - 10 * sc, cy + 18 * sc, { feedStyle: 'lifter', sc: sc });

        // Carrier lifter synchronized: rises cleanly 0.48..0.67, holds during ram 0.67..0.88, lowers 0.88..0.98
        const liftFrac = !kin.active ? 0 : kin.prog < 0.48 ? 0 : kin.prog < 0.67 ? (kin.prog - 0.48) / 0.19 : kin.prog < 0.88 ? 1 : Math.max(0, 1 - (kin.prog - 0.88) / 0.10);
        const liftY = -20 * sc * liftFrac;
        ctx.fillStyle = p.brass;
        ctx.fillRect(cx - 12 * sc, cy + 16 * sc + liftY, 34 * sc, 5 * sc);

        const boltX = cx - 10 * sc - kin.stroke * 50 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX, cy - 12 * sc, 36 * sc, 16 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 9 * sc, cy - 6 * sc + kin.unlock * 11 * sc, 9 * sc, 18 * sc);

        ctx.save();
        ctx.translate(cx + 8 * sc, cy + 24 * sc);
        ctx.rotate(kin.stroke * 0.72);
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(-82 * sc, 0, 82 * sc, 6.5 * sc);
        ctx.restore();

        this._drawCallout(ctx, boltX - 4 * sc, cy + 2 * sc, boxL + 10, oy + 14, 'Vertical Locking Lug', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, chamberX + 35 * sc, magY + 6 * sc, boxR - 10, cy + 44 * sc, 'Tubular Mag & Spring', textMuted, 'right', boxL, boxR);
        this._drawCallout(ctx, cx + 6 * sc, cy + 18 * sc + liftY, boxL + 14, cy + 46 * sc, 'Lifter & Finger Lever', p.amber, 'left', boxL, boxR);
      } else if (act === 'bolt_action_pistol') {
        // Welrod Mk IIA Cutaway: tubular steel receiver, removable .32 ACP grip-mag, radially ported short barrel, rotating bolt + striker spring
        drawWall(ctx, cx - 104 * sc, cy - 28 * sc, 126 * sc, 8 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 20 * sc, 48 * sc, 8 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 22 * sc, cy + 14 * sc, 24 * sc, 48 * sc, 0.08, 'pistol', kin.prog > 0.6 ? 1 : 0, p, schlieren);

        // Short rifled barrel with 6 drilled radial gas ports venting into expansion sleeve
        drawBore(ctx, chamberX - 4 * sc, cy - 4 * sc, 98 * sc, 7 * sc, 7 * sc, 26 * sc, p, schlieren);
        ctx.fillStyle = '#070b11';
        for (let pt = 0; pt < 4; pt++) {
          const px = chamberX + (34 + pt * 13) * sc;
          ctx.fillRect(px, cy - 18 * sc, 4 * sc, 7 * sc);
          ctx.fillRect(px, cy + 3 * sc, 4 * sc, 7 * sc);
          this._drawGasFlowArrow(ctx, px + 2 * sc, cy - 11 * sc, px + 2 * sc, cy - 24 * sc, kin.burn, p.cyanGlow);
          this._drawGasFlowArrow(ctx, px + 2 * sc, cy + 3 * sc, px + 2 * sc, cy + 16 * sc, kin.burn, p.cyanGlow);
        }

        this._drawGasGlow(ctx, chamberX + 10 * sc, cy - 4 * sc, 26 * sc, 11 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX, cy - 4 * sc, 24 * sc, 4.6 * sc, 'pistol', p, true, cx - 20 * sc, cy + 22 * sc, { feedStyle: 'mag_ramp', sc: sc });

        // Manual turn-bolt + dual rotating lugs + striker spring + knurled rear bolt knob
        const boltBack = kin.stroke * 42 * sc;
        const boltX = chamberX - 4 * sc - boltBack;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 52 * sc, cy - 11 * sc, 52 * sc, 14 * sc);
        // Rotating locking lugs (tall when locked vertical, short when unlocked horizontal)
        const lugH = (1 - kin.unlock * 0.68) * 16 * sc;
        ctx.fillStyle = p.amber;
        ctx.fillRect(boltX - 10 * sc, cy - 4 * sc - lugH * 0.5, 6 * sc, lugH);
        // Internal striker spring inside bolt
        this._drawHelicalSpring(ctx, boltX - 48 * sc, cy - 4 * sc, boltX - 18 * sc, cy - 4 * sc, 6, 4 * sc, p);
        // Rear knurled rotary knob
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 66 * sc, cy - 13 * sc, 14 * sc, 18 * sc);

        this._drawCallout(ctx, boltX - 8 * sc, cy - 10 * sc, boxL + 10, oy + 14, 'Manual Turn-Bolt & Lugs', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, chamberX + 52 * sc, cy - 18 * sc, boxR - 10, oy + 14, 'Ported Barrel Gas Vents', p.cyanGlow, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 22 * sc, cy + 44 * sc, boxR - 12, cy + 46 * sc, '.32 ACP Grip Mag', textMuted, 'right', boxL, boxR);
      } else if (act === 'toggle_lock') {
        drawWall(ctx, cx - 108 * sc, cy + 22 * sc, 86 * sc, 8.5 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 72 * sc, cy + 28 * sc, 22 * sc, 40 * sc, 0.44, 'pistol', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        // Short-recoiling tapered barrel & receiver extension shifting back onto unlocks
        const extBack = kin.unlock * 10 * sc;
        drawBore(ctx, chamberX - 4 * sc - extBack, cy - 2 * sc, 94 * sc, 7.5 * sc, 7 * sc, 28 * sc, p, schlieren);

        this._drawGasGlow(ctx, chamberX + 6 * sc - extBack, cy - 2 * sc, 28 * sc, 12 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - extBack, cy - 2 * sc, 26 * sc, 4.8 * sc, 'pistol', p, true, cx - 60 * sc, cy + 26 * sc, { feedStyle: 'mag_ramp', sc: sc });

        const breechX = chamberX - 4 * sc - extBack;
        const rearPinX = breechX - 90 * sc;
        const lift = kin.stroke * 34 * sc;
        const kneeX = 0.5 * (breechX + rearPinX) + kin.stroke * 10 * sc;

        // Steel breechblock + striker spring + Toggle arms folding up into steep tent
        ctx.fillStyle = steel;
        ctx.fillRect(breechX - 24 * sc, cy - 9 * sc, 24 * sc, 14 * sc);

        ctx.strokeStyle = p.primary;
        ctx.lineWidth = Math.max(3.5, 6 * sc);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(breechX - 10 * sc, cy - 5 * sc);
        ctx.lineTo(kneeX, cy - 7 * sc - lift);
        ctx.lineTo(rearPinX, cy - 5 * sc);
        ctx.stroke();

        ctx.fillStyle = p.amber;
        ctx.beginPath();
        ctx.arc(kneeX, cy - 7 * sc - lift, Math.max(2, 6 * sc), 0, Math.PI * 2);
        ctx.fill();

        // Vertical mainspring inside grip coupling link
        this._drawHelicalSpring(ctx, rearPinX + 6 * sc, cy + 28 * sc, rearPinX + 6 * sc, cy + 56 * sc, 5, 4 * sc, p);

        this._drawCallout(ctx, kneeX, cy - 7 * sc - lift, cx - 4 * sc, oy + 14, 'Over-Center Knee Pin', p.amber, 'center', boxL, boxR);
        this._drawCallout(ctx, breechX - 12 * sc, cy + 4 * sc, boxR - 10, cy + 40 * sc, 'Cammed Barrel Extension', textMuted, 'right', boxL, boxR);
        this._drawCallout(ctx, rearPinX + 6 * sc, cy + 44 * sc, boxL + 10, cy + 48 * sc, 'Grip Mainspring + Link', p.primary, 'left', boxL, boxR);
      } else if (act === 'short_recoil_tilt') {
        const is1911 = weapon.id === 'm1911';
        drawWall(ctx, cx - 98 * sc, cy + 18 * sc, 152 * sc, 8 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 54 * sc, cy + 26 * sc, 23 * sc, 40 * sc, 0.28, 'pistol', kin.prog > 0.6 ? 1 : 0, p, schlieren);

        // Tilting barrel (tilts chamber down on unlock around muzzle pivot!)
        const tiltRad = kin.unlock * 0.088;
        ctx.save();
        ctx.translate(chamberX + 68 * sc, cy - 2 * sc);
        ctx.rotate(-tiltRad);
        drawBore(ctx, -74 * sc, 0, 74 * sc, 7.2 * sc, 6.2 * sc, 28 * sc, p, schlieren);
        ctx.fillStyle = p.amber;
        ctx.fillRect(-70 * sc, -15 * sc, is1911 ? 20 * sc : 15 * sc, 3.5 * sc); // top radial locking lugs
        if (is1911) {
          // Swinging link beneath chamber lugs
          ctx.strokeStyle = p.primary;
          ctx.lineWidth = 3 * sc;
          ctx.beginPath();
          ctx.moveTo(-58 * sc, 12 * sc);
          ctx.lineTo(-62 * sc, 21 * sc);
          ctx.stroke();
        }
        ctx.restore();

        this._drawGasGlow(ctx, chamberX + 8 * sc, cy - 2 * sc, 26 * sc, 12 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX, cy - 2 * sc, 28 * sc, 5 * sc, 'pistol', p, true, cx - 44 * sc, cy + 24 * sc, { feedStyle: 'mag_ramp', sc: sc });

        // Guide rod + helical recoil spring compressing under barrel
        const slideBack = kin.stroke * 48 * sc;
        this._drawHelicalSpring(ctx, chamberX - 4 * sc, cy + 12 * sc, chamberX + 58 * sc - slideBack * 0.45, cy + 12 * sc, 9, 4.2 * sc, p);

        // Reciprocating Slide breechblock + firing pin / hammer
        drawWall(ctx, chamberX - 48 * sc - slideBack, cy - 24 * sc, 52 * sc, 7 * sc, p, schlieren);
        ctx.fillStyle = p.primary;
        ctx.fillRect(chamberX - 40 * sc - slideBack, cy - 17 * sc, 38 * sc, 15 * sc);
        if (is1911) {
          ctx.save();
          ctx.translate(cx - 80 * sc, cy + 14 * sc);
          ctx.rotate(-0.2 - kin.hammer * 0.88);
          ctx.fillStyle = p.amber;
          ctx.fillRect(-5 * sc, -22 * sc, 6 * sc, 22 * sc);
          ctx.restore();
        }

        this._drawCallout(ctx, chamberX - 8 * sc, cy - 16 * sc, cx - 10 * sc, oy + 14, is1911 ? 'Dual Lugs & Swinging Link' : 'Browning Cam Hood', p.amber, 'center', boxL, boxR);
        this._drawCallout(ctx, chamberX + 24 * sc, cy + 13 * sc, boxR - 10, cy + 44 * sc, 'Guide Rod Recoil Spring', textMuted, 'right', boxL, boxR);
        this._drawCallout(ctx, chamberX - 38 * sc - slideBack, cy - 10 * sc, boxL + 10, cy + 46 * sc, is1911 ? '1911 Slide & Hammer' : 'Striker Slide & Firing Pin', p.primary, 'left', boxL, boxR);
      } else if (act === 'roller_delayed') {
        drawWall(ctx, cx - 108 * sc, cy - 34 * sc, 134 * sc, 8.5 * sc, p, schlieren);
        drawWall(ctx, cx - 108 * sc, cy + 25 * sc, 60 * sc, 8.5 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 10 * sc, cy + 22 * sc, 26 * sc, 40 * sc, weapon.id === 'mp5' ? -0.18 : 0, weapon.id === 'mp5' ? 'pistol' : 'rifle', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy, 108 * sc, 9 * sc, 7.5 * sc, 42 * sc, p, schlieren);

        // G3 fluted chamber gas pressure equalization grooves
        if (weapon.id === 'g3') {
          ctx.strokeStyle = p.amber;
          ctx.lineWidth = 1.2;
          for (let fl = -6; fl <= 6; fl += 3) {
            ctx.beginPath();
            ctx.moveTo(chamberX, cy + fl * sc);
            ctx.lineTo(chamberX + 36 * sc, cy + fl * sc);
            ctx.stroke();
          }
        }

        this._drawGasGlow(ctx, chamberX + 10 * sc, cy, 34 * sc, 15 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX, cy, 38 * sc, 5.6 * sc, weapon.id === 'mp5' ? 'pistol' : 'rifle', p, true, cx - 8 * sc, cy + 24 * sc, { feedStyle: 'mag_ramp', sc: sc });

        // Fixed hardened steel trunnion locking recesses
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(chamberX - 24 * sc, cy - 23 * sc, 18 * sc, 9 * sc);
        ctx.fillRect(chamberX - 24 * sc, cy + 14 * sc, 18 * sc, 9 * sc);

        const boltX = chamberX - 4 * sc - kin.stroke * 54 * sc;
        const rollerPinch = kin.unlock * 6.4 * sc;
        // Heavy Bolt Carrier + Tapered Steel Locking Piece + Recoil Spring
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 54 * sc - kin.unlock * 8 * sc, cy - 11 * sc, 36 * sc, 22 * sc);
        ctx.fillStyle = p.primary;
        ctx.beginPath();
        ctx.moveTo(boltX - 28 * sc, cy - 9.5 * sc);
        ctx.lineTo(boltX - 7 * sc, cy);
        ctx.lineTo(boltX - 28 * sc, cy + 9.5 * sc);
        ctx.closePath();
        ctx.fill();

        // Cylindrical Steel Delay Rollers camming INWARD
        for (let sign = -1; sign <= 1; sign += 2) {
          const ry = cy + sign * (13.8 * sc - rollerPinch);
          ctx.fillStyle = p.amber;
          ctx.beginPath();
          ctx.arc(boltX - 15 * sc, ry, Math.max(2, 5.2 * sc), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = p.steelBright;
          ctx.beginPath();
          ctx.arc(boltX - 16 * sc, ry - 1 * sc, Math.max(1, 2 * sc), 0, Math.PI * 2);
          ctx.fill();
        }

        this._drawHelicalSpring(ctx, cx - 104 * sc, cy - 18 * sc, boltX - 48 * sc, cy - 18 * sc, 7, 4.2 * sc, p);

        this._drawCallout(ctx, boltX - 15 * sc, cy - 13 * sc + rollerPinch, cx - 12 * sc, oy + 14, '2x Delay Rollers + Wedge', p.amber, 'center', boxL, boxR);
        this._drawCallout(ctx, chamberX + 14 * sc, cy + 8 * sc, boxR - 10, cy + 44 * sc, weapon.id === 'g3' ? '12x Fluted Chamber' : 'Trunnion Locking Pocket', textMuted, 'right', boxL, boxR);
        this._drawCallout(ctx, boltX - 56 * sc, cy - 18 * sc, boxL + 10, cy + 46 * sc, 'Carrier & Recoil Spring', p.primary, 'left', boxL, boxR);
      } else if (act === 'lever_delayed') {
        drawWall(ctx, cx - 110 * sc, cy - 34 * sc, 136 * sc, 8.5 * sc, p, schlieren);
        drawWall(ctx, cx - 110 * sc, cy + 25 * sc, 64 * sc, 8.5 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 22 * sc, cy + 22 * sc, 24 * sc, 40 * sc, 0, 'rifle', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy, 108 * sc, 8.5 * sc, 7 * sc, 42 * sc, p, schlieren);

        this._drawGasGlow(ctx, chamberX + 10 * sc, cy, 34 * sc, 14 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX, cy, 38 * sc, 5.2 * sc, 'rifle', p, true, cx - 22 * sc, cy + 24 * sc, { feedStyle: 'mag_ramp', sc: sc });

        const carrierX = chamberX - 18 * sc - kin.stroke * 52 * sc;
        // Light bolt head + heavy delayed carrier + Helical spring
        ctx.fillStyle = steel;
        ctx.fillRect(carrierX - 46 * sc, cy - 16 * sc, 46 * sc, 19 * sc);
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(carrierX, cy - 8 * sc, 22 * sc, 15 * sc);
        this._drawHelicalSpring(ctx, cx - 106 * sc, cy - 7 * sc, carrierX - 48 * sc, cy - 7 * sc, 7, 4.5 * sc, p);

        // L-shaped Delay Bellcrank Lever pivoting on receiver abutment
        const leverAngle = kin.unlock * 0.68;
        ctx.save();
        ctx.translate(carrierX - 4 * sc, cy + 4 * sc);
        ctx.rotate(-leverAngle);
        ctx.fillStyle = p.amber;
        ctx.fillRect(-3.8 * sc, -19 * sc, 7.6 * sc, 31 * sc);
        ctx.fillRect(-3.8 * sc, 6 * sc, 14 * sc, 6 * sc);
        ctx.restore();

        this._drawCallout(ctx, carrierX - 4 * sc, cy - 12 * sc, cx - 8 * sc, oy + 14, '3:1 Bellcrank Delay Lever', p.amber, 'center', boxL, boxR);
        this._drawCallout(ctx, carrierX + 12 * sc, cy, boxR - 10, cy + 44 * sc, 'Light Bolt Head -> Carrier', textMuted, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 84 * sc, cy - 7 * sc, boxL + 10, cy + 46 * sc, 'Buffer & Recoil Spring', p.primary, 'left', boxL, boxR);
      } else if (act === 'super_v') {
        // Kriss Super-V CAD Cutaway: horizontal cammed bolt redirecting recoil into vertical off-axis slider + vertical spring
        drawWall(ctx, cx - 104 * sc, cy - 34 * sc, 130 * sc, 8 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 4 * sc, 94 * sc, 7.5 * sc, 7 * sc, 28 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 4 * sc, cy + 16 * sc, 22 * sc, 44 * sc, -0.22, 'pistol', kin.prog > 0.6 ? 1 : 0, p, schlieren);

        // Machined 45-degree V-cam track + counterweight slider shaft
        const vDrop = kin.stroke * 30 * sc;
        ctx.strokeStyle = p.gunLight;
        ctx.lineWidth = 4 * sc;
        ctx.beginPath();
        ctx.moveTo(cx - 4 * sc, cy - 4 * sc);
        ctx.lineTo(cx - 28 * sc, cy + 44 * sc);
        ctx.stroke();

        this._drawGasGlow(ctx, chamberX + 8 * sc, cy - 4 * sc, 28 * sc, 12 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX, cy - 4 * sc, 26 * sc, 4.8 * sc, 'pistol', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'mag_ramp', sc: sc });

        const boltX = chamberX - 4 * sc - kin.stroke * 26 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 24 * sc, cy - 11 * sc, 24 * sc, 14 * sc);

        // Off-axis downward counterweight slider compressing vertical helical spring
        const sliderY = cy + 6 * sc + vDrop;
        ctx.fillStyle = p.primary;
        ctx.fillRect(cx - 38 * sc, sliderY, 22 * sc, 20 * sc);
        ctx.fillStyle = p.amber;
        ctx.beginPath();
        ctx.arc(boltX - 18 * sc, cy - 4 * sc, Math.max(1.5, 3.8 * sc), 0, Math.PI * 2);
        ctx.fill();
        this._drawHelicalSpring(ctx, cx - 27 * sc, sliderY + 21 * sc, cx - 27 * sc, cy + 62 * sc, 5, 5.5 * sc, p);

        this._drawCallout(ctx, boltX - 16 * sc, cy - 8 * sc, cx - 6 * sc, oy + 14, 'Cammed V-Track Bolt', p.amber, 'center', boxL, boxR);
        this._drawCallout(ctx, cx - 28 * sc, sliderY + 10 * sc, boxL + 10, cy + 42 * sc, 'Downward Counterweight', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 27 * sc, cy + 54 * sc, boxR - 10, cy + 46 * sc, 'Vertical Recoil Spring', textMuted, 'right', boxL, boxR);
      } else if (act === 'direct_impingement' || act === 'long_stroke_piston' || act === 'gas_shotgun') {
        const isShot = act === 'gas_shotgun';
        const isAa12 = weapon.id === 'aa12';
        const isM4 = weapon.id === 'benelli_m4';
        drawWall(ctx, cx - 108 * sc, cy - 36 * sc, 134 * sc, 7.5 * sc, p, schlieren);
        if (!isM4) {
          this._drawCutawayMag(ctx, cx - 12 * sc, cy + 18 * sc, isAa12 ? 30 * sc : 26 * sc, 42 * sc, isAa12 ? 0 : 0.14, isShot ? 'shotgun' : 'rifle', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        } else {
          // Benelli M4 underbarrel tubular 12ga magazine with red hulls
          ctx.fillStyle = '#070b11';
          ctx.fillRect(chamberX - 10 * sc, cy + 16 * sc, 108 * sc, 13 * sc);
          ctx.strokeStyle = p.gunLight;
          ctx.strokeRect(chamberX - 10 * sc, cy + 16 * sc, 108 * sc, 13 * sc);
          this._drawCartridge(ctx, chamberX - 4 * sc, cy + 22.5 * sc, 36 * sc, 4.8 * sc, 'shotgun', p, false);
          this._drawCartridge(ctx, chamberX + 36 * sc, cy + 22.5 * sc, 36 * sc, 4.8 * sc, 'shotgun', p, false);
          this._drawHelicalSpring(ctx, chamberX + 74 * sc, cy + 22.5 * sc, chamberX + 96 * sc, cy + 22.5 * sc, 4, 4.2 * sc, p);
        }

        drawBore(ctx, chamberX - 4 * sc, cy - 2 * sc, 108 * sc, isShot ? 9.5 * sc : 8 * sc, 7 * sc, 42 * sc, p, schlieren);
        const boltX = chamberX - 4 * sc - kin.stroke * 54 * sc;
        const gasPulse = kin.active && kin.prog < 0.34 ? Math.sin((kin.prog / 0.34) * Math.PI) : 0;

        // Over-barrel / under-barrel gas drive channel
        const tubeY = cy - 24 * sc;
        ctx.fillStyle = '#070b11';
        ctx.fillRect(boltX - 24 * sc, tubeY - 3.5 * sc, chamberX + 88 * sc - (boltX - 24 * sc), 7 * sc);

        if (act === 'direct_impingement') {
          // Drilled barrel gas port + hollow DI tube feeding carrier gas key
          ctx.fillRect(chamberX + 70 * sc, cy - 20 * sc, 4 * sc, 14 * sc);
          ctx.fillStyle = gasPulse > 0.05 ? p.amber : p.steelSilver;
          ctx.fillRect(chamberX - 10 * sc, tubeY - 2 * sc, 84 * sc, 4 * sc);
          ctx.fillStyle = p.amber;
          ctx.fillRect(boltX - 32 * sc, tubeY - 3.5 * sc, 17 * sc, 8 * sc);
          this._drawGasFlowArrow(ctx, chamberX + 68 * sc, tubeY, boltX - 18 * sc, tubeY, gasPulse, p.amber);
        } else if (isM4) {
          // Twin short-stroke stainless ARGO gas pistons ahead of chamber punching carrier
          const argoPunch = kin.unlock * 18 * sc;
          this._drawGasFlowArrow(ctx, chamberX + 54 * sc, cy - 9 * sc, chamberX + 54 * sc, tubeY + 2 * sc, gasPulse, p.cyanGlow);
          ctx.fillStyle = p.amber;
          ctx.fillRect(chamberX + 18 * sc - argoPunch, tubeY - 2.5 * sc, 36 * sc, 5 * sc);
          ctx.fillStyle = p.steelBright;
          ctx.fillRect(boltX - 12 * sc, tubeY - 2 * sc, 34 * sc, 3.5 * sc);
        } else {
          // Long-stroke rigid piston rod welded to carrier (AK-47 or AA-12)
          const pLen = isAa12 ? 70 * sc : 74 * sc;
          ctx.fillStyle = p.amber;
          ctx.fillRect(boltX - 26 * sc, tubeY - 2.5 * sc, pLen, 5 * sc);
          ctx.fillStyle = p.steelBright;
          ctx.fillRect(boltX + pLen - 28 * sc, tubeY - 3.2 * sc, 7 * sc, 6.4 * sc); // cupped piston head
          this._drawGasGlow(ctx, boltX + pLen - 16 * sc, tubeY, 20 * sc, 9 * sc, gasPulse);
        }

        this._drawGasGlow(ctx, chamberX + 10 * sc, cy - 2 * sc, 36 * sc, 15 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(
          ctx, kin, chamberX, cy - 2 * sc, isShot ? 36 * sc : 38 * sc, isShot ? 5.8 * sc : 5.2 * sc,
          isShot ? 'shotgun' : 'rifle', p, true, isM4 ? cx - 6 * sc : cx - 12 * sc, cy + 20 * sc,
          { feedStyle: isM4 ? 'lifter' : 'mag_ramp', sc: sc }
        );
        if (isM4) {
          const m4LiftFrac = !kin.active ? 0 : kin.prog < 0.48 ? 0 : kin.prog < 0.67 ? (kin.prog - 0.48) / 0.19 : kin.prog < 0.88 ? 1 : Math.max(0, 1 - (kin.prog - 0.88) / 0.10);
          ctx.fillStyle = p.steelSilver;
          ctx.fillRect(cx - 12 * sc, cy + 16 * sc - 17 * sc * m4LiftFrac, 34 * sc, 4.5 * sc);
        }

        // Carrier + diagonal cam pin + multi-lug rotating bolt head
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 46 * sc, cy - 11 * sc, 46 * sc, 19 * sc);
        ctx.fillStyle = kin.unlock > 0.2 ? p.amber : p.primary;
        ctx.fillRect(boltX - 25 * sc, cy - 13 * sc, 8 * sc, 8 * sc);
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(boltX - 6 * sc, cy - 8 * sc, 6 * sc, 13 * sc);

        // Buffer / Constant-Recoil extra-long spring behind carrier
        const springStart = isAa12 ? (cx - 112 * sc) : (cx - 104 * sc);
        this._drawHelicalSpring(ctx, springStart, cy - 2 * sc, boltX - 48 * sc, cy - 2 * sc, isAa12 ? 10 : 7, 5 * sc, p);

        const lblTop = act === 'direct_impingement'
          ? 'DI Gas Tube -> Key & Cam Pin'
          : isM4
            ? 'Twin ARGO Short-Stroke Pistons'
            : isAa12
              ? 'API Open-Bolt Constant-Recoil Carrier'
              : 'Long-Stroke Piston & Rotating Bolt';
        this._drawCallout(ctx, chamberX + 34 * sc, tubeY, cx + 10 * sc, oy + 14, lblTop, p.amber, 'center', boxL, boxR);
        this._drawCallout(ctx, boltX - 21 * sc, cy - 11 * sc, boxR - 10, cy + 44 * sc, 'Rotating Bolt Lugs', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, springStart + 18 * sc, cy - 2 * sc, boxL + 10, cy + 46 * sc, isAa12 ? 'Constant-Recoil Spring' : 'Buffer & Recoil Spring', textMuted, 'left', boxL, boxR);
      } else if (act === 'roller_locked_recoil') {
        // MG 42 Short-Recoil Roller-Locked CAD Cutaway
        drawWall(ctx, cx - 110 * sc, cy - 35 * sc, 136 * sc, 8 * sc, p, schlieren);
        drawWall(ctx, cx - 110 * sc, cy + 25 * sc, 68 * sc, 8 * sc, p, schlieren);

        // Top belt-feed tray advancing 7.92mm brass cartridges cleanly into chute
        ctx.fillStyle = p.gunDark;
        ctx.fillRect(chamberX - 46 * sc, cy - 34 * sc, 64 * sc, 12 * sc);

        // Short-recoiling barrel & barrel extension sliding rear together before rollers pinch inward
        const bblRecoil = kin.unlock * 10 * sc;
        drawBore(ctx, chamberX - 4 * sc - bblRecoil, cy, 102 * sc, 8.5 * sc, 7 * sc, 40 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 10 * sc - bblRecoil, cy, 36 * sc, 15 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - bblRecoil, cy, 38 * sc, 5.4 * sc, 'rifle', p, false, chamberX - 42 * sc, cy - 28 * sc, { feedStyle: 'belt_push', beltY: cy - 28 * sc, sc: sc });

        const boltX = chamberX - 4 * sc - bblRecoil - kin.stroke * 50 * sc;
        const rollerPinch = kin.unlock * 6.5 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 46 * sc, cy - 11 * sc, 42 * sc, 22 * sc);
        ctx.fillStyle = p.primary;
        ctx.beginPath();
        ctx.moveTo(boltX - 22 * sc, cy - 9 * sc);
        ctx.lineTo(boltX - 4 * sc, cy);
        ctx.lineTo(boltX - 22 * sc, cy + 9 * sc);
        ctx.closePath();
        ctx.fill();

        for (let sign = -1; sign <= 1; sign += 2) {
          ctx.fillStyle = p.amber;
          ctx.beginPath();
          ctx.arc(boltX - 13 * sc, cy + sign * (13.5 * sc - rollerPinch), Math.max(2, 5 * sc), 0, Math.PI * 2);
          ctx.fill();
        }
        this._drawHelicalSpring(ctx, cx - 106 * sc, cy, boltX - 48 * sc, cy, 7, 5 * sc, p);

        this._drawCallout(ctx, chamberX - 12 * sc, cy - 28 * sc, boxR - 10, oy + 14, '7.92 Belt Feed Cam', textMuted, 'right', boxL, boxR);
        this._drawCallout(ctx, boltX - 13 * sc, cy - 13 * sc + rollerPinch, boxL + 10, oy + 14, 'Inward Locking Rollers', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, chamberX + 16 * sc - bblRecoil, cy + 10 * sc, boxR - 10, cy + 44 * sc, 'Short-Recoil Barrel Ext.', p.primary, 'right', boxL, boxR);
      } else if (act === 'turn_bolt_mauser') {
        // Kar98k: Mauser receiver ring, staggered 5rd internal box mag, dual front locking lugs (90 deg turn), non-rotating claw extractor, striker spring
        const boltRot = kin.active
          ? (kin.prog < 0.14 ? 0 : kin.prog < 0.24 ? (kin.prog - 0.14) / 0.10 : kin.prog < 0.80 ? 1 : 1 - (kin.prog - 0.80) / 0.20)
          : 0;
        const slideBack = kin.active
          ? (kin.prog < 0.22 ? 0 : kin.prog < 0.52 ? (kin.prog - 0.22) / 0.30 : kin.prog < 0.78 ? 1 - (kin.prog - 0.52) / 0.26 : 0)
          : 0;
        const boltX = chamberX - 6 * sc - slideBack * 44 * sc;
        const feedFrac = kin.active && kin.prog > 0.50 ? Math.min(1, (kin.prog - 0.50) / 0.34) : 0;

        // Receiver top ring + stepped walls + magazine opening
        drawWall(ctx, cx - 102 * sc, cy - 22 * sc, 54 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, chamberX - 10 * sc, cy - 22 * sc, 24 * sc, 9 * sc, p, schlieren);
        drawWall(ctx, cx - 102 * sc, cy + 14 * sc, 74 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 2 * sc, 102 * sc, 7.8 * sc, 6.5 * sc, 38 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc, cy - 2 * sc, 28 * sc, 13 * sc, kin.burn, false);

        // Staggered 5rd internal box mag centered under feedway + follower + spring
        this._drawCutawayMag(ctx, cx - 10 * sc, cy + 16 * sc, 34 * sc, 36 * sc, 0.04, 'rifle', feedFrac, p, schlieren);

        // Chambered & cycled 7.92x57mm cartridge synced to manual bolt handle & stroke timing
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 36 * sc, 5.0 * sc, 'rifle', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'mag_ramp', sc: sc, exStart: 0.22, exEnd: 0.52, feedStart: 0.52, feedEnd: 0.78 });

        // Bold Mauser bolt cylinder
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(boltX - 48 * sc, cy - 9.5 * sc, 48 * sc, 15 * sc);
        ctx.strokeStyle = steel;
        ctx.lineWidth = 1.25;
        ctx.strokeRect(boltX - 48 * sc, cy - 9.5 * sc, 48 * sc, 15 * sc);

        // Dual front locking lugs (rotate 90 deg from vertical lock recesses to horizontal glide channels)
        const lugVerticalSpan = Math.max(0.5, (1 - boltRot) * 6.0 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 8 * sc, cy - 9.5 * sc - lugVerticalSpan, 8 * sc, lugVerticalSpan + 2);
        ctx.fillRect(boltX - 8 * sc, cy + 5.5 * sc, 8 * sc, lugVerticalSpan + 2);
        if (boltRot > 0.25) {
          ctx.fillStyle = p.amber;
          ctx.fillRect(boltX - 8 * sc, cy - 5 * sc, 8 * sc, 6 * sc);
        }

        // Long non-rotating Mauser spring-steel claw extractor riding side of bolt body
        ctx.fillStyle = p.steelBright;
        ctx.fillRect(boltX - 38 * sc, cy - 11.8 * sc, 41 * sc, 2.6 * sc);
        ctx.beginPath();
        ctx.moveTo(boltX + 3 * sc, cy - 11.8 * sc);
        ctx.lineTo(boltX + 6.5 * sc, cy - 5.5 * sc);
        ctx.lineTo(boltX + 0.5 * sc, cy - 5.5 * sc);
        ctx.closePath();
        ctx.fill();

        // Striker firing pin & internal helical mainspring
        const cockOff = kin.active ? (kin.prog < 0.08 ? 0 : kin.prog < 0.24 ? (kin.prog - 0.08) / 0.16 : 1) : 1;
        const pinX = boltX - 1 * sc - (1 - cockOff) * 6 * sc;
        ctx.strokeStyle = p.brassLight;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(boltX - 50 * sc, cy - 2 * sc);
        ctx.lineTo(pinX, cy - 2 * sc);
        ctx.stroke();
        this._drawHelicalSpring(ctx, boltX - 45 * sc, cy - 2 * sc, boltX - 13 * sc, cy - 2 * sc, 6, 4.0 * sc, p);

        // Rear turned bolt handle knob rotating upward on unlock
        const handleLift = boltRot * 15 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 50 * sc, cy - 6 * sc - handleLift, 7 * sc, 9 * sc);
        ctx.beginPath();
        ctx.arc(boltX - 53 * sc, cy + 3 * sc - handleLift, Math.max(0.5, 4.8 * sc), 0, Math.PI * 2);
        ctx.fillStyle = p.gunLight;
        ctx.fill();
        ctx.strokeStyle = steel;
        ctx.stroke();

        this._drawCallout(ctx, boltX - 4 * sc, cy - 13 * sc, boxL + 10, oy + 14, 'Dual Front Lugs (90 deg)', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, boltX + 2 * sc, cy - 10 * sc, boxR - 10, oy + 14, 'Non-Rotating Claw Extractor', p.amber, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 10 * sc, cy + 34 * sc, boxL + 10, oy + ah - 12, '5rd Staggered Box Mag', textMuted, 'left', boxL, boxR);
      } else if (act === 'turn_bolt_rear_lug') {
        // Lee-Enfield No.4 Mk1: 10rd protruding .303 rimmed mag, rear locking lugs behind magazine (60 deg throw), cock-on-closing sear
        const boltRot = kin.active
          ? (kin.prog < 0.12 ? 0 : kin.prog < 0.22 ? (kin.prog - 0.12) / 0.10 : kin.prog < 0.78 ? 1 : 1 - (kin.prog - 0.78) / 0.22)
          : 0;
        const slideBack = kin.active
          ? (kin.prog < 0.20 ? 0 : kin.prog < 0.50 ? (kin.prog - 0.20) / 0.30 : kin.prog < 0.80 ? 1 - (kin.prog - 0.50) / 0.30 : 0)
          : 0;
        const boltX = chamberX - 6 * sc - slideBack * 42 * sc;
        const feedFrac = kin.active && kin.prog > 0.48 ? Math.min(1, (kin.prog - 0.48) / 0.34) : 0;

        // Open-top Enfield receiver bridge + rear lug abutments behind magazine well
        drawWall(ctx, cx - 104 * sc, cy - 22 * sc, 34 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, chamberX - 10 * sc, cy - 22 * sc, 24 * sc, 8 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 14 * sc, 72 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 2 * sc, 102 * sc, 7.6 * sc, 6.5 * sc, 36 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc, cy - 2 * sc, 26 * sc, 12.5 * sc, kin.burn, false);

        // Detachable protruding 10rd .303 rimmed box magazine centered cleanly below feedway
        this._drawCutawayMag(ctx, cx - 10 * sc, cy + 16 * sc, 36 * sc, 42 * sc, 0.08, 'rimmed', feedFrac, p, schlieren);

        // .303 Rimmed cartridge cycling synced to rear-lug bolt stroke
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 35 * sc, 4.9 * sc, 'rimmed', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'mag_ramp', sc: sc, exStart: 0.20, exEnd: 0.50, feedStart: 0.50, feedEnd: 0.80 });

        // Bolt body + separately threaded non-rotating bolt head
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(boltX - 52 * sc, cy - 9 * sc, 38 * sc, 14 * sc);
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 14 * sc, cy - 9.2 * sc, 15 * sc, 14.4 * sc);
        ctx.strokeStyle = steel;
        ctx.strokeRect(boltX - 52 * sc, cy - 9 * sc, 53 * sc, 14 * sc);

        // Rear locking lugs positioned BEHIND the magazine well (rotate 60 deg)
        const rearLugY = Math.max(0.5, (1 - boltRot) * 5.8 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 42 * sc, cy - 9 * sc - rearLugY, 9 * sc, rearLugY + 2);
        ctx.fillRect(boltX - 42 * sc, cy + 5 * sc, 9 * sc, rearLugY + 2);

        // Cock-on-closing sear: during forward stroke (prog 0.52..0.95), striker tail hooks onto sear while bolt handle pushes forward compressing spring
        const closingT = kin.active && kin.prog > 0.52 ? Math.min(1, (kin.prog - 0.52) / 0.40) : 0;
        const searEngage = !kin.active || (kin.prog >= 0.45 && kin.prog <= 0.96);
        const searY = cy + 16 * sc - (searEngage ? 4.5 * sc : 0);
        ctx.fillStyle = p.amber;
        ctx.fillRect(cx - 88 * sc, searY, 7 * sc, 11 * sc);
        this.visualizer._drawPin(ctx, cx - 84.5 * sc, cy + 23 * sc, 2.0 * sc, p);

        // Striker tail + spring compressing on closing stroke
        const strikerTailX = searEngage && kin.active ? Math.min(boltX - 40 * sc, cx - 85 * sc + (1 - closingT) * 9 * sc) : boltX - 46 * sc;
        ctx.fillStyle = p.brassLight;
        ctx.fillRect(strikerTailX - 4 * sc, cy + 1 * sc, 8 * sc, 8 * sc);
        this._drawHelicalSpring(ctx, strikerTailX + 2 * sc, cy - 2 * sc, boltX - 14 * sc, cy - 2 * sc, 6, 3.8 * sc, p);

        // Compact 60 deg bolt handle knob
        const handleLift = boltRot * 12 * sc;
        ctx.fillStyle = steel;
        ctx.beginPath();
        ctx.arc(boltX - 55 * sc, cy + 1 * sc - handleLift, Math.max(0.5, 4.6 * sc), 0, Math.PI * 2);
        ctx.fill();

        this._drawCallout(ctx, boltX - 38 * sc, cy - 12 * sc, boxL + 10, oy + 14, 'Rear Locking Lugs (60 deg)', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 84.5 * sc, searY, boxL + 10, oy + ah - 12, 'Cock-on-Closing Sear', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 6 * sc, cy + 44 * sc, boxR - 10, oy + ah - 12, '10rd .303 Rimmed Mag', textMuted, 'right', boxL, boxR);
      } else if (act === 'straight_pull_bolt') {
        // Swiss K31: 6rd cutaway mag, straight-pull operating rod + stud camming inside diagonal helical bolt-sleeve slot to unlock front lugs
        const pullBack = kin.active
          ? (kin.prog < 0.14 ? 0 : kin.prog < 0.48 ? (kin.prog - 0.14) / 0.34 : kin.prog < 0.84 ? 1 - (kin.prog - 0.48) / 0.36 : 0)
          : 0;
        const camFrac = Math.min(1, pullBack / 0.28);
        const carrierBack = Math.max(0, pullBack - 0.18) / 0.82;
        const opRodX = chamberX - 6 * sc - pullBack * 46 * sc;
        const boltX = chamberX - 6 * sc - carrierBack * 38 * sc;
        const feedFrac = kin.active && kin.prog > 0.50 ? Math.min(1, (kin.prog - 0.50) / 0.32) : 0;

        drawWall(ctx, cx - 104 * sc, cy - 22 * sc, 42 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, chamberX - 10 * sc, cy - 22 * sc, 24 * sc, 8 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 14 * sc, 72 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 2 * sc, 102 * sc, 7.6 * sc, 6.5 * sc, 36 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc, cy - 2 * sc, 26 * sc, 12.5 * sc, kin.burn, false);

        // Detachable 6rd box mag centered under feedway (synced to straight-pull stroke)
        this._drawCutawayMag(ctx, cx - 10 * sc, cy + 16 * sc, 34 * sc, 36 * sc, 0.03, 'rifle', feedFrac, p, schlieren);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 35 * sc, 4.9 * sc, 'rifle', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'mag_ramp', sc: sc, exStart: 0.20, exEnd: 0.48, feedStart: 0.48, feedEnd: 0.84 });

        // Inner bolt cylinder + rotating dual front lugs
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(boltX - 48 * sc, cy - 9 * sc, 48 * sc, 14 * sc);
        const lugSpan = Math.max(0.5, (1 - camFrac) * 5.8 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 8 * sc, cy - 9 * sc - lugSpan, 8 * sc, lugSpan + 2);
        ctx.fillRect(boltX - 8 * sc, cy + 5 * sc, 8 * sc, lugSpan + 2);

        // Outer K31 sleeve showing highlighted diagonal helical cam groove
        ctx.fillStyle = p.gunLight;
        ctx.fillRect(boltX - 50 * sc, cy - 12.5 * sc, 38 * sc, 3.6 * sc);
        ctx.strokeStyle = p.amber;
        ctx.lineWidth = 3.4 * sc;
        ctx.beginPath();
        ctx.moveTo(boltX - 18 * sc, cy - 7 * sc);
        ctx.lineTo(boltX - 38 * sc, cy + 4 * sc);
        ctx.stroke();

        // Linear straight-pull operating rod + cam stud pin riding inside diagonal helical slot
        const studX = boltX - 18 * sc - camFrac * 20 * sc;
        const studY = cy - 7 * sc + camFrac * 11 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(opRodX - 54 * sc, cy + 6.5 * sc, 40 * sc, 4.5 * sc);
        ctx.beginPath();
        ctx.arc(opRodX - 57 * sc, cy + 8.8 * sc, Math.max(0.5, 4.8 * sc), 0, Math.PI * 2);
        ctx.fillStyle = p.steelBright;
        ctx.fill();
        this.visualizer._drawPin(ctx, studX, studY, 2.8 * sc, p);

        // Striker & helical spring inside bolt
        this._drawHelicalSpring(ctx, boltX - 45 * sc, cy - 2 * sc, boltX - 13 * sc, cy - 2 * sc, 5, 3.6 * sc, p);

        this._drawCallout(ctx, studX, studY, boxL + 10, oy + 14, 'Helical Cam Groove + Stud', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, boltX - 4 * sc, cy - 12 * sc, boxR - 10, oy + 14, 'Rotating Front Locking Lugs', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, opRodX - 38 * sc, cy + 11 * sc, boxL + 10, oy + ah - 12, 'Linear Straight-Pull Op-Rod', textMuted, 'left', boxL, boxR);
      } else if (act === 'maxim_toggle_recoil') {
        // Maxim Machine Gun: rectangular box receiver, symmetric sectioned p.waterBlue water-cooling jacket around short-recoiling barrel, top belt block, vertical T-slot lock carrier, DOWNWARD folding toggle crank pulling forward Fusee spring
        const bblRecoil = kin.unlock * 11 * sc;
        const foldDown = Math.min(1, kin.stroke * 1.15);
        const kneeDrop = foldDown * 19 * sc;
        const lockX = chamberX - 20 * sc - kin.stroke * 22 * sc;
        const tDrop = kin.active ? Math.sin(Math.min(1, kin.prog / 0.72) * Math.PI) * 6.0 * sc : 0;

        // Rectangular steel box receiver frame
        drawWall(ctx, cx - 106 * sc, cy - 30 * sc, 94 * sc, 7.5 * sc, p, schlieren);
        drawWall(ctx, cx - 106 * sc, cy + 25 * sc, 128 * sc, 8 * sc, p, schlieren);
        drawWall(ctx, cx - 106 * sc, cy - 23 * sc, 7 * sc, 48 * sc, p, schlieren);

        // Symmetric sectioned corrugated water jacket filled with cooling water (p.waterBlue) around barrel
        const jStart = chamberX + 14 * sc;
        const jW = Math.max(44 * sc, Math.min(90 * sc, boxR - jStart - 10));
        ctx.fillStyle = p.waterBlue;
        ctx.fillRect(jStart, cy - 26 * sc, jW, 52 * sc);
        drawWall(ctx, jStart, cy - 30 * sc, jW, 4.5 * sc, p, schlieren);
        drawWall(ctx, jStart, cy + 25.5 * sc, jW, 4.5 * sc, p, schlieren);

        // Condenser steam/vapor bubbles inside upper & lower water annuli proportional to barrelHeat
        const heat = this.visualizer.barrelHeat || 0;
        if (heat > 0.2 || kin.active) {
          const bubbleCount = heat > 0.2 ? 6 : 2;
          const phaseShift = (kin.prog || 0) * Math.PI * 2;
          ctx.fillStyle = p.steamCyan;
          for (let b = 0; b < bubbleCount; b++) {
            const span = Math.max(12, jW - 18);
            const bx = jStart + 8 + ((b * 17) % span);
            const by = b % 2 === 0
              ? cy - 16 * sc - Math.abs(Math.sin(phaseShift + b * 1.3)) * 7 * sc
              : cy + 20 * sc - Math.abs(Math.cos(phaseShift + b * 1.1)) * 4 * sc;
            ctx.beginPath();
            ctx.arc(bx, by, Math.max(0.8, (1.5 + (b % 2) * 0.9) * sc), 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Bold short-recoiling heavy barrel inside sectioned water jacket
        drawBore(ctx, chamberX - 4 * sc - bblRecoil, cy, 102 * sc, 7.6 * sc, 6.2 * sc, 36 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc - bblRecoil, cy, 28 * sc, 12.5 * sc, kin.burn, false);

        // Top belt feed block + vertically sliding T-slot lock carrier (2-stage pull -> drop -> horizontal push)
        drawWall(ctx, chamberX - 18 * sc, cy - 35 * sc, 30 * sc, 5.5 * sc, p, schlieren);

        // Vertically sliding T-slot lock carrier
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(lockX - 12 * sc, cy - 12 * sc + tDrop, 22 * sc, 23 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(lockX + 6 * sc, cy - 8 * sc + tDrop, 4 * sc, 15 * sc);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy, 34 * sc, 4.8 * sc, 'rimmed', p, false, chamberX - 42 * sc, cy - 20 * sc, { feedStyle: 'belt_two_stage', beltY: cy - 20 * sc, sc: sc });

        // Maxim Toggle Crank folding DOWNWARD (opposite of Luger upward toggle)
        const midJointX = lockX - 28 * sc;
        const midJointY = cy + 3 * sc + kneeDrop;
        const rearPinX = cx - 94 * sc;
        const rearPinY = cy + 2 * sc;
        ctx.strokeStyle = steel;
        ctx.lineWidth = 4.4 * sc;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(lockX - 10 * sc, cy + tDrop * 0.4);
        ctx.lineTo(midJointX, midJointY);
        ctx.lineTo(rearPinX, rearPinY);
        ctx.stroke();

        // Crank handle arm rotating downward past roller stop
        ctx.strokeStyle = p.amber;
        ctx.lineWidth = 3.2 * sc;
        ctx.beginPath();
        ctx.moveTo(rearPinX, rearPinY);
        ctx.lineTo(rearPinX + 18 * sc, cy + 10 * sc + kneeDrop * 0.65);
        ctx.stroke();

        // Pins at lock, downward toggle knee, and rear frame crank pivot
        this.visualizer._drawPin(ctx, lockX - 10 * sc, cy + tDrop * 0.4, 2.3 * sc, p);
        this.visualizer._drawPin(ctx, midJointX, midJointY, 2.5 * sc, p);
        this.visualizer._drawPin(ctx, rearPinX, rearPinY, 2.5 * sc, p);

        // External forward coiled Fusee Spring anchored to side plate and pulled back by crank chain
        this._drawHelicalSpring(ctx, chamberX - 6 * sc, cy + 22 * sc, lockX - 10 * sc, cy + 22 * sc, 7, 3.6 * sc, p);

        this._drawCallout(ctx, jStart + 22 * sc, cy - 22 * sc, boxR - 10, oy + 14, 'Sectioned Water Jacket', p.cyanGlow, 'right', boxL, boxR);
        this._drawCallout(ctx, lockX + 4 * sc, cy - 12 * sc + tDrop, boxL + 10, oy + 14, 'Top Belt + T-Slot Lock', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, midJointX, midJointY + 2, boxL + 10, oy + ah - 12, 'Downward Toggle + Fusee', p.amber, 'left', boxL, boxR);
      } else if (act === 'browning_short_recoil') {
        // Browning M2 .50 BMG: massive .50 bore + top belt shuttle, short-recoiling barrel extension, dropping steel breech-lock wedge, pivoting Accelerator lever kicking heavy bolt into rear oil buffer
        const bblRecoil = kin.unlock * 11 * sc;
        const extX = chamberX - 16 * sc - bblRecoil;
        const boltX = chamberX - 22 * sc - kin.stroke * 34 * sc;
        const lockDrop = kin.unlock * 10 * sc;
        const accelAngle = kin.unlock * 0.72;

        // Heavy riveted steel M2 receiver frame
        drawWall(ctx, cx - 108 * sc, cy - 32 * sc, 114 * sc, 7.5 * sc, p, schlieren);
        drawWall(ctx, cx - 108 * sc, cy + 28 * sc, 128 * sc, 8 * sc, p, schlieren);
        drawWall(ctx, cx - 108 * sc, cy - 25 * sc, 8 * sc, 53 * sc, p, schlieren);

        // Top .50 BMG belt shuttle + feed tray
        drawWall(ctx, chamberX - 20 * sc, cy - 37 * sc, 36 * sc, 5 * sc, p, schlieren);

        // Massive short-recoiling .50 heavy barrel + barrel extension housing
        drawBore(ctx, chamberX - 4 * sc - bblRecoil, cy - 2 * sc, 104 * sc, 9.2 * sc, 7.5 * sc, 42 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 14 * sc - bblRecoil, cy - 2 * sc, 30 * sc, 15 * sc, kin.burn, false);
        ctx.fillStyle = p.gunLight;
        ctx.fillRect(extX - 16 * sc, cy + 11 * sc, 32 * sc, 9.5 * sc);
        ctx.strokeStyle = steel;
        ctx.strokeRect(extX - 16 * sc, cy + 11 * sc, 32 * sc, 9.5 * sc);

        // Heavy rectangular M2 bolt carrier recoiling rearward
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(boltX - 32 * sc, cy - 12 * sc, 42 * sc, 20 * sc);
        ctx.strokeRect(boltX - 32 * sc, cy - 12 * sc, 42 * sc, 20 * sc);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 42 * sc, 6.0 * sc, 'rifle', p, false, chamberX - 50 * sc, cy - 22 * sc, { feedStyle: 'belt_two_stage', beltY: cy - 22 * sc, sc: sc });

        // Dropping vertical steel breech-lock wedge between barrel extension and bolt bottom notch
        ctx.fillStyle = p.primary;
        ctx.fillRect(extX - 10 * sc, cy + 4 * sc + lockDrop, 10 * sc, 11 * sc);

        // Pivoting curved steel Accelerator lever transferring barrel energy to bolt heel
        const accPivotX = chamberX - 36 * sc;
        const accPivotY = cy + 24 * sc;
        ctx.save();
        ctx.translate(accPivotX, accPivotY);
        ctx.rotate(-accelAngle);
        ctx.fillStyle = p.amber;
        ctx.beginPath();
        ctx.moveTo(-3 * sc, 2 * sc);
        ctx.lineTo(-7 * sc, -18 * sc);
        ctx.lineTo(1.5 * sc, -19 * sc);
        ctx.lineTo(4 * sc, 2 * sc);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        this.visualizer._drawPin(ctx, accPivotX, accPivotY, 2.4 * sc, p);

        // Rear hydraulic oil buffer piston + drive spring in backplate
        const bufCompress = kin.stroke * 10 * sc;
        ctx.fillStyle = p.brassDark;
        ctx.fillRect(cx - 98 * sc, cy - 8 * sc, 16 * sc, 15 * sc);
        ctx.fillStyle = p.brassLight;
        ctx.fillRect(cx - 84 * sc - bufCompress, cy - 4.5 * sc, 10 * sc, 8 * sc);
        this._drawHelicalSpring(ctx, cx - 74 * sc - bufCompress, cy - 2 * sc, boltX - 32 * sc, cy - 2 * sc, 6, 4.4 * sc, p);

        this._drawCallout(ctx, chamberX + 10 * sc - bblRecoil, cy + 14 * sc, boxR - 10, oy + 14, 'Short-Recoil Barrel Ext.', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, extX - 5 * sc, cy + 9 * sc + lockDrop, boxR - 10, oy + ah - 12, 'Dropping Breech Lock', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, accPivotX - 3 * sc, accPivotY - 12 * sc, boxL + 10, oy + ah - 12, 'Accelerator + Oil Buffer', p.amber, 'left', boxL, boxR);
      } else if (act === 'open_bolt_piston_mg') {
        // M249 SAW: Open-bolt at rest! Raised bore (cy - 6*sc) leaves crisp vertical clearance for under-barrel gas cylinder + stainless piston rod
        let obOffset = -26 * sc;
        if (kin.active && !kin.isRechamber) {
          if (kin.prog < 0.14) {
            obOffset = -26 * sc * (1 - kin.prog / 0.14);
          } else if (kin.prog < 0.52) {
            obOffset = -32 * sc * ((kin.prog - 0.14) / 0.38);
          } else {
            obOffset = -32 * sc + 6 * sc * ((kin.prog - 0.52) / 0.48);
          }
        }
        const boltX = chamberX - 16 * sc + obOffset;
        const searEngaged = !kin.active || kin.isRechamber || kin.prog > 0.78;
        const searY = cy + 14 * sc - (searEngaged ? 4 * sc : 0);
        const obBurn = !kin.isRechamber && kin.active && kin.prog >= 0.13 && kin.prog < 0.30 ? Math.sin(((kin.prog - 0.13) / 0.17) * Math.PI) : 0;

        // Top hinged feed cover + lower stamped receiver
        drawWall(ctx, cx - 104 * sc, cy - 32 * sc, 114 * sc, 6.5 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 26 * sc, 116 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 6 * sc, 102 * sc, 7.2 * sc, 6.0 * sc, 34 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc, cy - 6 * sc, 24 * sc, 11.5 * sc, obBurn, false);

        // Top belt-feed pawl bracket on feed tray
        ctx.fillStyle = p.amber;
        ctx.fillRect(chamberX - 6 * sc, cy - 27 * sc, 11 * sc, 5 * sc);

        // Under-barrel gas block, cylinder, gas port tap & stainless long-stroke piston rod with clamped wall widths
        const gasPortX = chamberX + 46 * sc;
        const gasCylW = Math.max(20 * sc, 58 * sc);
        drawWall(ctx, gasPortX - 8 * sc, cy + 10 * sc, Math.max(20 * sc, 38 * sc), 4.5 * sc, p, schlieren);
        drawWall(ctx, chamberX + 10 * sc, cy + 22.5 * sc, gasCylW, 4 * sc, p, schlieren);
        if (obBurn > 0.05) {
          this._drawGasFlowArrow(ctx, gasPortX, cy + 1 * sc, gasPortX, cy + 16 * sc, obBurn, p.amber);
        }
        ctx.fillStyle = p.steelBright;
        ctx.fillRect(boltX + 4 * sc, cy + 15.5 * sc, 48 * sc, 4.5 * sc);
        ctx.fillRect(boltX + 52 * sc, cy + 14 * sc, 7 * sc, 7.5 * sc);

        // Open-bolt carrier + fixed firing pin + sear notch
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(boltX - 24 * sc, cy - 13 * sc, 36 * sc, 20 * sc);
        ctx.strokeStyle = steel;
        ctx.strokeRect(boltX - 24 * sc, cy - 13 * sc, 36 * sc, 20 * sc);
        ctx.fillStyle = p.brassLight;
        ctx.fillRect(boltX + 12 * sc, cy - 7.5 * sc, 5 * sc, 3.2 * sc); // Fixed firing pin

        // Trigger sear holding/catching open bolt underneath
        ctx.fillStyle = p.primary;
        ctx.fillRect(cx - 72 * sc, searY, 7 * sc, 11 * sc);
        this.visualizer._drawPin(ctx, cx - 68.5 * sc, cy + 23 * sc, 2.0 * sc, p);

        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 6 * sc, 32 * sc, 4.4 * sc, 'rifle', p, true, chamberX - 40 * sc, cy - 21 * sc, { feedStyle: 'open_bolt_belt_push', beltY: cy - 21 * sc, sc: sc });
        this._drawHelicalSpring(ctx, cx - 98 * sc, cy - 5 * sc, boltX - 24 * sc, cy - 5 * sc, 7, 4.0 * sc, p);

        this._drawCallout(ctx, chamberX - 2 * sc, cy - 24 * sc, boxL + 10, oy + 14, 'Belt Feed Tray + Pawl', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, gasPortX, cy + 16 * sc, boxR - 10, oy + ah - 12, 'Under-Barrel Piston Rod', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 68.5 * sc, searY, boxL + 10, oy + ah - 12, 'Open-Bolt Sear Catch', p.primary, 'left', boxL, boxR);
      } else if (act === 'pkm_two_stage_feed') {
        // PKM: Open-bolt rimmed 7.62x54mmR belt gun with raised bore, two-stage extractor puller claw yanking rimmed round back & down before ramming, under-barrel gas piston + rotating bolt
        let obOffset = -24 * sc;
        if (kin.active && !kin.isRechamber) {
          if (kin.prog < 0.14) {
            obOffset = -24 * sc * (1 - kin.prog / 0.14);
          } else if (kin.prog < 0.52) {
            obOffset = -32 * sc * ((kin.prog - 0.14) / 0.38);
          } else {
            obOffset = -32 * sc + 8 * sc * ((kin.prog - 0.52) / 0.48);
          }
        }
        const boltX = chamberX - 16 * sc + obOffset;
        const obBurn = !kin.isRechamber && kin.active && kin.prog >= 0.13 && kin.prog < 0.30 ? Math.sin(((kin.prog - 0.13) / 0.17) * Math.PI) : 0;
        const pkmRearX = chamberX - 44 * sc;
        const pkmWaitX = chamberX - 4 * sc - 35 * sc * 0.55;
        const exPull = kin.active && kin.prog >= 0.28 && kin.prog < 0.54 ? Math.min(1, ((kin.prog - 0.28) / 0.26) * 1.12) : 0;
        const beltPullX = exPull > 0 ? (pkmWaitX + (pkmRearX - pkmWaitX) * exPull) : pkmWaitX;

        // Stamped receiver + hinged feed cover
        drawWall(ctx, cx - 104 * sc, cy - 33 * sc, 114 * sc, 6.5 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 26 * sc, 116 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 6 * sc, 102 * sc, 7.6 * sc, 6.0 * sc, 36 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc, cy - 6 * sc, 26 * sc, 12.5 * sc, obBurn, false);

        // Top puller claw linked from carrier up to belt track synced with two-stage rearward pull
        ctx.strokeStyle = p.amber;
        ctx.lineWidth = 2.8 * sc;
        ctx.beginPath();
        ctx.moveTo(boltX, cy - 11 * sc);
        ctx.lineTo(boltX - 8 * sc, cy - 25 * sc);
        ctx.lineTo(beltPullX - 3 * sc, cy - 22 * sc);
        ctx.stroke();

        // Under-barrel gas block, drilled gas port arrow & long-stroke piston rod with clamped wall widths
        const gasPortX = chamberX + 46 * sc;
        drawWall(ctx, gasPortX - 8 * sc, cy + 10 * sc, Math.max(20 * sc, 38 * sc), 4.5 * sc, p, schlieren);
        drawWall(ctx, chamberX + 8 * sc, cy + 22.5 * sc, Math.max(20 * sc, 60 * sc), 4 * sc, p, schlieren);
        if (obBurn > 0.05) {
          this._drawGasFlowArrow(ctx, gasPortX, cy + 1 * sc, gasPortX, cy + 16 * sc, obBurn, p.amber);
        }
        ctx.fillStyle = p.steelBright;
        ctx.fillRect(boltX + 4 * sc, cy + 15.5 * sc, 46 * sc, 4.5 * sc);
        ctx.fillRect(boltX + 50 * sc, cy + 14 * sc, 7 * sc, 7.5 * sc);

        // Carrier + AK rotating bolt head + open-bolt sear
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(boltX - 24 * sc, cy - 13 * sc, 36 * sc, 20 * sc);
        ctx.strokeStyle = steel;
        ctx.strokeRect(boltX - 24 * sc, cy - 13 * sc, 36 * sc, 20 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX + 6 * sc, cy - 12 * sc, 6.5 * sc, 15 * sc);

        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 6 * sc, 35 * sc, 4.8 * sc, 'rimmed', p, false, pkmRearX, cy - 22 * sc, { feedStyle: 'open_bolt_belt_two_stage', beltY: cy - 22 * sc, sc: sc });
        this._drawHelicalSpring(ctx, cx - 98 * sc, cy - 5 * sc, boltX - 24 * sc, cy - 5 * sc, 7, 4.0 * sc, p);

        this._drawCallout(ctx, beltPullX, cy - 24 * sc, boxL + 10, oy + 14, 'Two-Stage 7.62R Puller', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, gasPortX, cy + 16 * sc, boxR - 10, oy + ah - 12, 'Under-Barrel Gas Piston', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, boltX + 8 * sc, cy - 11 * sc, boxR - 10, oy + 14, 'Rotating Bolt + Puller Cam', textMuted, 'right', boxL, boxR);
      } else if (act === 'simple_blowback_pistol') {
        // Walther PPK: Fixed stationary barrel with concentric wrap-around recoil spring, unlocked blowback slide + cocking hammer
        drawWall(ctx, cx - 98 * sc, cy + 18 * sc, 138 * sc, 7.5 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 50 * sc, cy + 25 * sc, 23 * sc, 40 * sc, 0.28, 'pistol', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 2 * sc, 94 * sc, 7.0 * sc, 5.5 * sc, 26 * sc, p, schlieren);

        const slideBack = kin.stroke * 48 * sc;
        // Concentric recoil spring coils wrapped directly around stationary fixed barrel
        this._drawHelicalSpring(ctx, chamberX + 6 * sc, cy - 11 * sc, chamberX + 70 * sc - slideBack * 0.45, cy - 11 * sc, 8, 3.0 * sc, p);
        this._drawHelicalSpring(ctx, chamberX + 6 * sc, cy + 7 * sc, chamberX + 70 * sc - slideBack * 0.45, cy + 7 * sc, 8, 3.0 * sc, p);

        this._drawGasGlow(ctx, chamberX + 8 * sc, cy - 2 * sc, 24 * sc, 11 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 25 * sc, 4.6 * sc, 'pistol', p, true, cx - 42 * sc, cy + 22 * sc, { feedStyle: 'mag_ramp', sc: sc });

        // Unlocked simple-blowback slide breechblock + spurred hammer
        drawWall(ctx, chamberX - 48 * sc - slideBack, cy - 26 * sc, 52 * sc, 6.5 * sc, p, schlieren);
        ctx.fillStyle = p.primary;
        ctx.fillRect(chamberX - 42 * sc - slideBack, cy - 19 * sc, 38 * sc, 16 * sc);
        ctx.save();
        ctx.translate(cx - 80 * sc, cy + 14 * sc);
        ctx.rotate(-0.2 - kin.hammer * 0.88);
        ctx.fillStyle = p.amber;
        ctx.fillRect(-5 * sc, -21 * sc, 6 * sc, 21 * sc);
        ctx.restore();

        this._drawCallout(ctx, chamberX + 36 * sc, cy - 11 * sc, boxR - 10, oy + 14, 'Fixed Barrel + Wrap Spring', p.amber, 'right', boxL, boxR);
        this._drawCallout(ctx, chamberX - 32 * sc - slideBack, cy - 12 * sc, boxL + 10, oy + 14, 'Unlocked Blowback Slide', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 44 * sc, cy + 44 * sc, boxR - 10, oy + ah - 12, '.380 ACP Grip Mag', textMuted, 'right', boxL, boxR);
      } else if (act === 'tubular_blowback_pistol') {
        // Ruger Mark IV: Fixed tubular steel upper receiver + heavy bull barrel + internal sliding cylindrical bolt + rear recoil spring
        drawWall(ctx, cx - 102 * sc, cy - 26 * sc, 134 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, cx - 102 * sc, cy + 18 * sc, 128 * sc, 7.5 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 52 * sc, cy + 25 * sc, 20 * sc, 42 * sc, 0.34, 'pistol', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 2 * sc, 96 * sc, 6.8 * sc, 6.2 * sc, 24 * sc, p, schlieren);

        this._drawGasGlow(ctx, chamberX + 8 * sc, cy - 2 * sc, 22 * sc, 10 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 24 * sc, 4.2 * sc, 'pistol', p, true, cx - 44 * sc, cy + 22 * sc, { feedStyle: 'mag_ramp', sc: sc });

        const boltX = chamberX - 4 * sc - kin.stroke * 48 * sc;
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(boltX - 42 * sc, cy - 10 * sc, 42 * sc, 16 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 50 * sc, cy - 12 * sc, 10 * sc, 20 * sc); // protruding knurled rear ears
        this._drawHelicalSpring(ctx, cx - 98 * sc, cy - 2 * sc, boltX - 42 * sc, cy - 2 * sc, 6, 4.2 * sc, p);

        this._drawCallout(ctx, chamberX + 34 * sc, cy - 14 * sc, boxR - 10, oy + 14, 'Fixed Tubular Upper & Barrel', textMuted, 'right', boxL, boxR);
        this._drawCallout(ctx, boltX - 45 * sc, cy - 10 * sc, boxL + 10, oy + 14, 'Reciprocating Rear Bolt', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 84 * sc, cy + 8 * sc, boxL + 10, oy + ah - 12, 'Internal Return Spring', p.amber, 'left', boxL, boxR);
      } else if (act === 'revolver_da') {
        // S&W Model 29 .44 Magnum: Stationary barrel + forcing cone, visible Cylinder-Barrel Gap venting radial gas, 6-chamber rotating cylinder, DA hammer + pawl
        const gapW = 5 * sc;
        const cylRight = chamberX + 1 * sc;
        const cylLeft = chamberX - 38 * sc;
        drawWall(ctx, cx - 98 * sc, cy - 30 * sc, 128 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, cx - 98 * sc, cy + 24 * sc, 122 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, cylRight + gapW, cy - 4 * sc, 94 * sc, 7.4 * sc, 6.2 * sc, 18 * sc, p, schlieren);

        // Angled forcing cone at barrel breech + visible open blast gap
        ctx.fillStyle = p.steelBright;
        ctx.beginPath();
        ctx.moveTo(cylRight + gapW, cy - 12 * sc);
        ctx.lineTo(cylRight + gapW + 8 * sc, cy - 9 * sc);
        ctx.lineTo(cylRight + gapW, cy - 9 * sc);
        ctx.closePath();
        ctx.fill();

        if (kin.burn > 0.04) {
          this._drawGasGlow(ctx, cylRight + gapW * 0.5, cy - 4 * sc, 24 * sc, 20 * sc, kin.burn);
          this._drawGasFlowArrow(ctx, cylRight + gapW * 0.5, cy - 8 * sc, cylRight + gapW * 0.5, cy - 27 * sc, kin.burn, p.amber);
          this._drawGasFlowArrow(ctx, cylRight + gapW * 0.5, cy + 1 * sc, cylRight + gapW * 0.5, cy + 22 * sc, kin.burn, p.amber);
        }

        // Sectioned 6-chamber cylinder indexing downward chamber up into bore after ignition
        const idxAnim = kin.active && kin.prog > 0.55 ? ((kin.prog - 0.55) / 0.45) : 0;
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(cylLeft, cy - 22 * sc, cylRight - cylLeft, 44 * sc);
        ctx.strokeStyle = steel;
        ctx.strokeRect(cylLeft, cy - 22 * sc, cylRight - cylLeft, 44 * sc);

        const boreSlotY = cy - 4 * sc;
        const lowerSlotY = cy + 12 * sc;
        if (kin.isRechamber && kin.active) {
          const prevVis = kin.prevAmmo || this._activeAmmoVis;
          const nextVis = kin.nextAmmo || this._activeAmmoVis;
          if (kin.prog < 0.44) {
            const retX = (kin.prog / 0.44) * 32 * sc;
            this._drawCartridge(ctx, cylLeft + 3 * sc - retX, boreSlotY, 34 * sc, 4.8 * sc, 'pistol', p, 'live', prevVis);
            this._drawCartridge(ctx, cylLeft + 3 * sc - retX, lowerSlotY, 34 * sc, 4.8 * sc, 'pistol', p, 'live', prevVis);
          } else {
            const insX = (1 - Math.min(1, (kin.prog - 0.44) / 0.48)) * 32 * sc;
            this._drawCartridge(ctx, cylLeft + 3 * sc - insX, boreSlotY, 34 * sc, 4.8 * sc, 'pistol', p, 'live', nextVis);
            this._drawCartridge(ctx, cylLeft + 3 * sc - insX, lowerSlotY, 34 * sc, 4.8 * sc, 'pistol', p, 'live', nextVis);
          }
        } else {
          const isFired = kin.active && kin.prog >= 0.04 && kin.prog < 0.72;
          this._drawCartridge(ctx, cylLeft + 3 * sc, boreSlotY, 34 * sc, 4.8 * sc, 'pistol', p, isFired ? 'spent' : 'live');
          this._drawCartridge(ctx, cylLeft + 3 * sc, lowerSlotY - idxAnim * 16 * sc, 34 * sc, 4.8 * sc, 'pistol', p, 'live');
          if (kin.active && kin.prog >= 0.04 && kin.prog < 0.28) {
            const fly = ((kin.prog - 0.04) / 0.24) * 100 * sc;
            this._drawCartridge(ctx, cylRight + gapW + fly, boreSlotY, 34 * sc, 4.8 * sc, 'pistol', p, 'bullet');
          }
        }

        // DA Spurred hammer & cylinder index pawl arm
        ctx.save();
        ctx.translate(cylLeft - 14 * sc, cy + 8 * sc);
        ctx.rotate(-0.2 - kin.hammer * 0.85);
        ctx.fillStyle = p.amber;
        ctx.fillRect(-6 * sc, -24 * sc, 7 * sc, 24 * sc);
        ctx.restore();
        this.visualizer._drawPin(ctx, cylLeft - 12 * sc, cy + 16 * sc, 2.2 * sc, p);

        this._drawCallout(ctx, cylRight + 2 * sc, cy - 18 * sc, boxR - 10, oy + 14, 'Cylinder-Barrel Gap Blast', p.amber, 'right', boxL, boxR);
        this._drawCallout(ctx, cylLeft + 18 * sc, cy - 16 * sc, boxL + 10, oy + 14, '6-Shot Rotating Cylinder', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, cylLeft - 14 * sc, cy + 14 * sc, boxL + 10, oy + ah - 12, 'DA Hammer & Ratchet Pawl', textMuted, 'left', boxL, boxR);
      } else if (act === 'revolver_gas_seal') {
        // Nagant M1895: 7-chamber cammed cylinder sliding FORWARD over tapered barrel forcing cone to seal blast gas completely
        const cylFwd = kin.isRechamber && kin.active
          ? (kin.prog < 0.85 ? 0 : ((kin.prog - 0.85) / 0.15) * 6.5 * sc)
          : (!kin.active || kin.prog < 0.45
              ? 6.5 * sc
              : kin.prog < 0.80
                ? 0
                : ((kin.prog - 0.80) / 0.20) * 6.5 * sc);
        const cylRight = chamberX - 2 * sc + cylFwd;
        const cylLeft = cylRight - 36 * sc;

        drawWall(ctx, cx - 98 * sc, cy - 30 * sc, 126 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, cx - 98 * sc, cy + 24 * sc, 120 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, chamberX + 2 * sc, cy - 4 * sc, 94 * sc, 6.8 * sc, 6.0 * sc, 20 * sc, p, schlieren);

        // Sealed cylinder body + protruding cartridge mouth bridging right into forcing cone (ZERO gap blast!)
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(cylLeft, cy - 20 * sc, 36 * sc, 40 * sc);
        ctx.strokeStyle = p.cyanGlow;
        ctx.lineWidth = cylFwd > 3 * sc ? 2 : 1;
        ctx.strokeRect(cylLeft, cy - 20 * sc, 36 * sc, 40 * sc);

        if (kin.burn > 0.04) {
          this._drawGasGlow(ctx, chamberX + 10 * sc, cy - 4 * sc, 26 * sc, 9 * sc, kin.burn, true);
        }
        if (kin.isRechamber && kin.active) {
          const prevVis = kin.prevAmmo || this._activeAmmoVis;
          const nextVis = kin.nextAmmo || this._activeAmmoVis;
          if (kin.prog < 0.44) {
            const retX = (kin.prog / 0.44) * 30 * sc;
            this._drawCartridge(ctx, cylLeft + 3 * sc - retX, cy - 4 * sc, 36.5 * sc, 4.4 * sc, 'nagant', p, 'live', prevVis);
            this._drawCartridge(ctx, cylLeft + 3 * sc - retX, cy + 12 * sc, 36.5 * sc, 4.4 * sc, 'nagant', p, 'live', prevVis);
          } else {
            const insX = (1 - Math.min(1, (kin.prog - 0.44) / 0.46)) * 30 * sc;
            this._drawCartridge(ctx, cylLeft + 3 * sc - insX, cy - 4 * sc, 36.5 * sc, 4.4 * sc, 'nagant', p, 'live', nextVis);
            this._drawCartridge(ctx, cylLeft + 3 * sc - insX, cy + 12 * sc, 36.5 * sc, 4.4 * sc, 'nagant', p, 'live', nextVis);
          }
        } else {
          const isFired = kin.active && kin.prog >= 0.04 && kin.prog < 0.72;
          this._drawCartridge(ctx, cylLeft + 3 * sc, cy - 4 * sc, 36.5 * sc, 4.4 * sc, 'nagant', p, isFired ? 'spent' : 'live');
          this._drawCartridge(ctx, cylLeft + 3 * sc, cy + 12 * sc, 36.5 * sc, 4.4 * sc, 'nagant', p, 'live');
          if (kin.active && kin.prog >= 0.04 && kin.prog < 0.28) {
            const fly = ((kin.prog - 0.04) / 0.24) * 98 * sc;
            this._drawCartridge(ctx, chamberX + 4 * sc + fly, cy - 4 * sc, 36.5 * sc, 4.4 * sc, 'nagant', p, 'bullet');
          }
        }

        // Rear cam wedge pushing cylinder forward when hammer falls
        ctx.fillStyle = p.primary;
        ctx.fillRect(cylLeft - 8 * sc, cy - 12 * sc, Math.max(4, cylFwd + 2), 24 * sc);

        this._drawCallout(ctx, chamberX + 4 * sc, cy - 10 * sc, boxR - 10, oy + 14, 'Gas-Seal Forcing Cone', p.cyanGlow, 'right', boxL, boxR);
        this._drawCallout(ctx, cylLeft + 18 * sc, cy - 14 * sc, boxL + 10, oy + 14, 'Forward-Sliding Cylinder', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, cylLeft + 32 * sc, cy + 12 * sc, boxL + 10, oy + ah - 12, '7.62R Recessed Bullet & Brass Seal', p.amber, 'left', boxL, boxR);
      } else if (act === 'open_bolt_blowback') {
        // M1A1 Thompson & MP 40: Open bolt held on sear -> slams forward (0..0.14) -> fixed firing pin -> straight blowback recoil + telescoping recoil guide on MP40
        const isMp40 = weapon.id === 'mp40';
        let obOffset = -28 * sc;
        if (kin.active && !kin.isRechamber) {
          if (kin.prog < 0.14) obOffset = -28 * sc * (1 - kin.prog / 0.14);
          else if (kin.prog < 0.52) obOffset = -34 * sc * ((kin.prog - 0.14) / 0.38);
          else obOffset = -34 * sc + 6 * sc * ((kin.prog - 0.52) / 0.48);
        }
        const boltX = chamberX - 4 * sc + obOffset;
        const searEngaged = !kin.active || kin.isRechamber || kin.prog > 0.78;
        const searY = cy + 16 * sc - (searEngaged ? 4.5 * sc : 0);
        const obBurn = !kin.isRechamber && kin.active && kin.prog >= 0.13 && kin.prog < 0.30 ? Math.sin(((kin.prog - 0.13) / 0.17) * Math.PI) : 0;

        drawWall(ctx, cx - 104 * sc, cy - 30 * sc, 132 * sc, 7.5 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 18 * sc, 54 * sc, 7.5 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 10 * sc, cy + 18 * sc, 26 * sc, 42 * sc, 0, 'pistol', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 2 * sc, 98 * sc, 8.0 * sc, 6.5 * sc, 30 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 10 * sc, cy - 2 * sc, 28 * sc, 12 * sc, obBurn, false);

        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 30 * sc, 4.8 * sc, 'pistol', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'open_bolt_mag_ramp', sc: sc });

        // Heavy simple blowback bolt + fixed firing pin
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 38 * sc, cy - 11 * sc, 38 * sc, 19 * sc);
        ctx.fillStyle = p.brassLight;
        ctx.fillRect(boltX, cy - 3.5 * sc, 4.5 * sc, 3 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(cx - 66 * sc, searY, 7 * sc, 10 * sc);

        if (isMp40) {
          // Iconic MP 40 telescoping concentric multi-tube spring sheath
          ctx.fillStyle = p.steelSilver;
          ctx.fillRect(cx - 98 * sc, cy - 8 * sc, 22 * sc, 11 * sc);
          ctx.fillStyle = p.gunLight;
          ctx.fillRect(boltX - 58 * sc, cy - 6.5 * sc, 22 * sc, 8 * sc);
        }
        this._drawHelicalSpring(ctx, cx - 96 * sc, cy - 2 * sc, boltX - 38 * sc, cy - 2 * sc, 7, 4.4 * sc, p);

        this._drawCallout(ctx, boltX - 18 * sc, cy - 11 * sc, boxL + 10, oy + 14, isMp40 ? 'Telescoping Open Bolt' : 'Heavy Slab Open Bolt', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 80 * sc, cy - 2 * sc, boxR - 10, oy + 14, isMp40 ? '3-Stage Telescoping Tube' : 'Simple Blowback Spring', p.amber, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 62 * sc, searY, boxL + 10, oy + ah - 12, 'Bottom Trigger Sear', textMuted, 'left', boxL, boxR);
      } else if (act === 'telescoping_open_bolt') {
        // IMI Uzi: L-shaped wrap-around overhanging open bolt extending FORWARD around the breech + grip-housed stick mag
        let obOffset = -26 * sc;
        if (kin.active && !kin.isRechamber) {
          if (kin.prog < 0.14) obOffset = -26 * sc * (1 - kin.prog / 0.14);
          else if (kin.prog < 0.52) obOffset = -32 * sc * ((kin.prog - 0.14) / 0.38);
          else obOffset = -32 * sc + 6 * sc * ((kin.prog - 0.52) / 0.48);
        }
        const boltX = chamberX - 4 * sc + obOffset;
        const obBurn = !kin.isRechamber && kin.active && kin.prog >= 0.13 && kin.prog < 0.30 ? Math.sin(((kin.prog - 0.13) / 0.17) * Math.PI) : 0;

        drawWall(ctx, cx - 104 * sc, cy - 32 * sc, 136 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 20 * sc, 56 * sc, 7 * sc, p, schlieren);
        this._drawCutawayMag(ctx, cx - 10 * sc, cy + 20 * sc, 24 * sc, 42 * sc, 0, 'pistol', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy + 2 * sc, 94 * sc, 7.2 * sc, 5.5 * sc, 24 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 10 * sc, cy + 2 * sc, 26 * sc, 11 * sc, obBurn, false);

        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy + 2 * sc, 26 * sc, 4.6 * sc, 'pistol', p, true, cx - 10 * sc, cy + 22 * sc, { feedStyle: 'open_bolt_mag_ramp', sc: sc });

        // L-shaped overhanging wrap-around Uzi bolt body wrapping forward over the chamber/barrel!
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 30 * sc, cy - 8 * sc, 30 * sc, 19 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 18 * sc, cy - 22 * sc, 58 * sc, 12 * sc); // forward mass wrapping over barrel!
        this._drawHelicalSpring(ctx, cx - 98 * sc, cy - 16 * sc, boltX - 18 * sc, cy - 16 * sc, 7, 4.0 * sc, p);

        this._drawCallout(ctx, boltX + 20 * sc, cy - 18 * sc, boxR - 10, oy + 14, 'Overhung Wrap-Around Bolt', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 64 * sc, cy - 16 * sc, boxL + 10, oy + 14, 'Upper Recoil Spring', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 10 * sc, cy + 36 * sc, boxL + 10, oy + ah - 12, 'Grip-Housed 32rd Mag', textMuted, 'left', boxL, boxR);
      } else if (act === 'straight_blowback_p90') {
        // FN P90: Top horizontal 50rd mag feeding down through 90-degree helical spiral ramp into simple blowback breech -> downward bottom ejection!
        drawWall(ctx, cx - 104 * sc, cy - 38 * sc, 124 * sc, 5.5 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 22 * sc, 50 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, chamberX - 8 * sc, cy + 22 * sc, 32 * sc, 7 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 2 * sc, 96 * sc, 7.2 * sc, 5.8 * sc, 28 * sc, p, schlieren);

        // Top translucent horizontal 50rd mag track + spiral ramp guides
        ctx.fillStyle = 'rgba(217, 119, 6, 0.24)';
        ctx.fillRect(cx - 88 * sc, cy - 32 * sc, 94 * sc, 12 * sc);
        ctx.fillStyle = p.amber;
        ctx.fillRect(chamberX - 36 * sc, cy - 26 * sc, 4 * sc, 14 * sc); // 90 deg spiral turn baffle

        this._drawGasGlow(ctx, chamberX + 10 * sc, cy - 2 * sc, 24 * sc, 10 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 27 * sc, 4.2 * sc, 'rifle', p, false, cx - 42 * sc, cy - 26 * sc, { feedStyle: 'belt_two_stage', beltY: cy - 26 * sc, sc: sc });

        // Heavy P90 blowback bolt sliding on twin parallel guide rods + springs
        const boltX = chamberX - 4 * sc - kin.stroke * 42 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 36 * sc, cy - 11 * sc, 36 * sc, 18 * sc);
        this._drawHelicalSpring(ctx, cx - 98 * sc, cy - 7 * sc, boltX - 36 * sc, cy - 7 * sc, 6, 3.0 * sc, p);
        this._drawHelicalSpring(ctx, cx - 98 * sc, cy + 3 * sc, boltX - 36 * sc, cy + 3 * sc, 6, 3.0 * sc, p);

        this._drawCallout(ctx, chamberX - 34 * sc, cy - 24 * sc, boxL + 10, oy + 14, '90° Top Mag Spiral Ramp', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, boltX - 20 * sc, cy - 6 * sc, boxR - 10, oy + 14, 'Twin-Guide Blowback Bolt', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, chamberX - 24 * sc, cy + 28 * sc, boxL + 10, oy + ah - 12, 'Bottom Downward Ejection', textMuted, 'left', boxL, boxR);
      } else if (act === 'long_recoil_rifle') {
        // Remington Model 8 & Chauchat: True Long-Recoil! Barrel + bolt recoil ALL THE WAY BACK together -> barrel snaps forward uncovering spent hull -> bolt closes!
        const isChauchat = weapon.id === 'chauchat';
        const longBblShift = !kin.active
          ? 0
          : kin.prog < 0.12
            ? ((kin.prog / 0.12) * 8 * sc)
            : kin.prog < 0.46
              ? (8 * sc + ((kin.prog - 0.12) / 0.34) * 36 * sc)
              : kin.prog < 0.66
                ? (44 * sc * (1 - (kin.prog - 0.46) / 0.20))
                : 0;
        const longBoltShift = !kin.active
          ? 0
          : kin.prog < 0.12
            ? ((kin.prog / 0.12) * 8 * sc)
            : kin.prog < 0.46
              ? (8 * sc + ((kin.prog - 0.12) / 0.34) * 36 * sc)
              : kin.prog < 0.66
                ? 44 * sc
                : kin.prog < 0.92
                  ? (44 * sc * (1 - (kin.prog - 0.66) / 0.26))
                  : 0;

        // Receiver top & rear + fixed outer barrel shroud housing barrel return spring
        drawWall(ctx, cx - 108 * sc, cy - 30 * sc, 134 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, cx - 108 * sc, cy + 22 * sc, 64 * sc, 7.5 * sc, p, schlieren);
        drawWall(ctx, chamberX - 4 * sc, cy - 22 * sc, Math.max(40 * sc, 94 * sc), 5 * sc, p, schlieren);
        drawWall(ctx, chamberX - 4 * sc, cy + 16 * sc, Math.max(40 * sc, 94 * sc), 5 * sc, p, schlieren);

        // Long-recoiling inner barrel shifting rearward by full 44*sc inside fixed jacket!
        drawBore(ctx, chamberX - 4 * sc - longBblShift, cy - 2 * sc, 96 * sc, 7.4 * sc, 5.6 * sc, 34 * sc, p, schlieren);
        this._drawHelicalSpring(ctx, chamberX + 54 * sc - longBblShift * 0.5, cy - 13 * sc, chamberX + 86 * sc, cy - 13 * sc, 6, 3.2 * sc, p);
        this._drawGasGlow(ctx, chamberX + 12 * sc - longBblShift, cy - 2 * sc, 26 * sc, 12 * sc, kin.burn);

        if (isChauchat) {
          // Half-moon curved Chauchat mag outline + 8mm Lebel brass below receiver
          ctx.strokeStyle = p.gunLight;
          ctx.lineWidth = 8 * sc;
          ctx.beginPath();
          ctx.arc(cx - 10 * sc, cy + 24 * sc, Math.max(4, 22 * sc), 0.2, Math.PI - 0.2);
          ctx.stroke();
        } else {
          this._drawCutawayMag(ctx, cx - 10 * sc, cy + 20 * sc, 30 * sc, 34 * sc, 0.08, 'rifle', kin.prog > 0.72 ? 1 : 0, p, schlieren);
        }

        this._drawPhaseCartridgeCycle(
          ctx, kin, chamberX - 4 * sc, cy - 2 * sc, 36 * sc, 5.0 * sc,
          isChauchat ? 'rimmed' : 'rifle', p, true, cx - 10 * sc, cy + 20 * sc,
          { feedStyle: 'long_recoil_mag', barrelShift: longBblShift, sc: sc }
        );

        // Rotating bolt head + carrier recoiling on separate mainspring (`longBoltShift`)
        const boltX = chamberX - 4 * sc - longBoltShift;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 40 * sc, cy - 10 * sc, 40 * sc, 17 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 8 * sc, cy - 12 * sc, 8 * sc, 21 * sc);
        this._drawHelicalSpring(ctx, cx - 102 * sc, cy - 2 * sc, boltX - 40 * sc, cy - 2 * sc, 6, 4.2 * sc, p);

        this._drawCallout(ctx, chamberX + 44 * sc - longBblShift * 0.5, cy - 14 * sc, boxR - 10, oy + 14, 'Long-Recoil Jacket + Spring', p.amber, 'right', boxL, boxR);
        this._drawCallout(ctx, boltX - 10 * sc, cy - 10 * sc, boxL + 10, oy + 14, 'Full-Stroke Locked Bolt', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, cx - 10 * sc, cy + 40 * sc, boxR - 10, oy + ah - 12, isChauchat ? 'Half-Moon 8mm Lebel Mag' : 'Step-Hump Receiver + Mag', textMuted, 'right', boxL, boxR);
      } else if (act === 'long_recoil_shotgun') {
        // Browning Auto-5: Iconic humpback receiver + true full-stroke long-recoil 12ga barrel + bronze friction ring + underbarrel mag & lifter
        const longBblShift = !kin.active
          ? 0
          : kin.prog < 0.12
            ? ((kin.prog / 0.12) * 8 * sc)
            : kin.prog < 0.46
              ? (8 * sc + ((kin.prog - 0.12) / 0.34) * 36 * sc)
              : kin.prog < 0.66
                ? (44 * sc * (1 - (kin.prog - 0.46) / 0.20))
                : 0;
        const longBoltShift = !kin.active
          ? 0
          : kin.prog < 0.12
            ? ((kin.prog / 0.12) * 8 * sc)
            : kin.prog < 0.46
              ? (8 * sc + ((kin.prog - 0.12) / 0.34) * 36 * sc)
              : kin.prog < 0.66
                ? 44 * sc
                : kin.prog < 0.92
                  ? (44 * sc * (1 - (kin.prog - 0.66) / 0.26))
                  : 0;

        // Squared-off Humpback receiver frame wall
        drawWall(ctx, cx - 106 * sc, cy - 32 * sc, 134 * sc, 8 * sc, p, schlieren);
        drawWall(ctx, cx - 106 * sc, cy - 24 * sc, 7 * sc, 48 * sc, p, schlieren);
        drawWall(ctx, cx - 106 * sc, cy + 24 * sc, 54 * sc, 7.5 * sc, p, schlieren);

        // Underbarrel 12ga tubular magazine + heavy recoil spring + bronze friction ring brake
        ctx.fillStyle = '#070b11';
        ctx.fillRect(chamberX - 8 * sc, cy + 16 * sc, 102 * sc, 13 * sc);
        ctx.strokeStyle = p.gunLight;
        ctx.strokeRect(chamberX - 8 * sc, cy + 16 * sc, 102 * sc, 13 * sc);
        this._drawCartridge(ctx, chamberX + 32 * sc, cy + 22.5 * sc, 34 * sc, 4.8 * sc, 'shotgun', p, 'live');
        this._drawHelicalSpring(ctx, chamberX + 68 * sc - longBblShift * 0.4, cy + 22.5 * sc, chamberX + 92 * sc, cy + 22.5 * sc, 5, 4.0 * sc, p);
        ctx.fillStyle = p.brassLight;
        ctx.fillRect(chamberX + 62 * sc - longBblShift * 0.4, cy + 16 * sc, 7 * sc, 13 * sc); // bevel bronze friction ring!

        // Full-stroke recoiling 12ga barrel moving all the way back by longBblShift
        drawBore(ctx, chamberX - 4 * sc - longBblShift, cy - 4 * sc, 100 * sc, 9.0 * sc, 6.8 * sc, 36 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 14 * sc - longBblShift, cy - 4 * sc, 28 * sc, 14 * sc, kin.burn);

        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 4 * sc, 36 * sc, 5.8 * sc, 'shotgun', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'long_recoil_lifter', barrelShift: longBblShift, sc: sc });

        // Synchronized 12ga lifter bar + Humpback bolt assembly
        const a5Lift = !kin.active ? 0 : kin.prog < 0.66 ? 0 : kin.prog < 0.78 ? (kin.prog - 0.66) / 0.12 : kin.prog < 0.90 ? 1 : Math.max(0, 1 - (kin.prog - 0.90) / 0.08);
        ctx.fillStyle = p.steelSilver;
        ctx.fillRect(cx - 12 * sc, cy + 16 * sc - 19 * sc * a5Lift, 34 * sc, 4.5 * sc);

        const boltX = chamberX - 4 * sc - longBoltShift;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 40 * sc, cy - 12 * sc, 40 * sc, 19 * sc);
        this._drawHelicalSpring(ctx, cx - 99 * sc, cy - 4 * sc, boltX - 40 * sc, cy - 4 * sc, 6, 4.2 * sc, p);

        this._drawCallout(ctx, chamberX + 65 * sc - longBblShift * 0.4, cy + 16 * sc, boxR - 10, oy + ah - 12, 'Bronze Friction Ring + Spring', p.brassLight, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 72 * sc, cy - 22 * sc, boxL + 10, oy + 14, 'Humpback Long-Recoil Bolt', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, chamberX + 34 * sc - longBblShift, cy - 12 * sc, boxR - 10, oy + 14, 'Full-Stroke 12ga Barrel', p.amber, 'right', boxL, boxR);
      } else if (act === 'short_recoil_rotary_mag') {
        // M1941 Johnson Rifle: Short-recoiling barrel, 8-lug rotating bolt, sectioned 10rd circular rotary drum magazine wheel!
        const bblRecoil = kin.unlock * 12 * sc;
        drawWall(ctx, cx - 106 * sc, cy - 30 * sc, 134 * sc, 7.5 * sc, p, schlieren);
        drawWall(ctx, cx - 106 * sc, cy + 18 * sc, 56 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc - bblRecoil, cy - 2 * sc, 100 * sc, 7.8 * sc, 6.2 * sc, 36 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc - bblRecoil, cy - 2 * sc, 26 * sc, 13 * sc, kin.burn);

        // Sectioned circular 10-round rotary drum magazine wheel centered cleanly below feedway
        const drumX = cx - 10 * sc;
        const drumY = cy + 36 * sc;
        const drumR = Math.max(8, 22 * sc);
        ctx.fillStyle = '#080c12';
        ctx.beginPath();
        ctx.arc(drumX, drumY, drumR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = p.gunLight;
        ctx.lineWidth = 2;
        ctx.stroke();
        const spinPhase = kin.active && kin.prog > 0.45 ? ((kin.prog - 0.45) / 0.55) * 0.62 : 0;
        for (let k = 0; k < 6; k++) {
          const ang = -Math.PI * 0.5 + (k * Math.PI * 2) / 6 + spinPhase;
          ctx.fillStyle = p.brass;
          ctx.beginPath();
          ctx.arc(drumX + Math.cos(ang) * (drumR * 0.62), drumY + Math.sin(ang) * (drumR * 0.62), Math.max(1.2, 3.6 * sc), 0, Math.PI * 2);
          ctx.fill();
        }
        this.visualizer._drawPin(ctx, drumX, drumY, 3.2 * sc, p);

        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc - bblRecoil, cy - 2 * sc, 36 * sc, 5.0 * sc, 'rifle', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'mag_ramp', sc: sc });

        const boltX = chamberX - 4 * sc - bblRecoil - kin.stroke * 48 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 42 * sc, cy - 10 * sc, 42 * sc, 17 * sc);
        ctx.fillStyle = p.primary;
        for (let lg = 0; lg < 3; lg++) {
          ctx.fillRect(boltX - 8 * sc, cy - (9 - lg * 5.5) * sc, 7 * sc, 3.5 * sc); // 8-lug multi-lug ring
        }
        this._drawHelicalSpring(ctx, cx - 100 * sc, cy - 2 * sc, boltX - 42 * sc, cy - 2 * sc, 6, 4.2 * sc, p);

        this._drawCallout(ctx, drumX + 14 * sc, drumY - 6 * sc, boxR - 10, oy + ah - 12, '10rd Rotary Drum Wheel', p.amber, 'right', boxL, boxR);
        this._drawCallout(ctx, boltX - 5 * sc, cy - 10 * sc, boxL + 10, oy + 14, '8-Lug Rotating Bolt', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, chamberX + 34 * sc - bblRecoil, cy - 10 * sc, boxR - 10, oy + 14, 'Short-Recoil .30-06 Barrel', textMuted, 'right', boxL, boxR);
      } else if (act === 'garand_enbloc_piston') {
        // M1 Garand: Underbarrel gas port -> long-stroke bent operating rod + dual-lug rotating bolt + 8-round en-bloc clip + 8th-shot PING pop!
        drawWall(ctx, cx - 104 * sc, cy - 30 * sc, 50 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, cx - 104 * sc, cy + 20 * sc, 52 * sc, 7.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc, cy - 4 * sc, 102 * sc, 7.6 * sc, 6.2 * sc, 36 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc, cy - 4 * sc, 28 * sc, 13 * sc, kin.burn);

        // Underbarrel Garand gas cylinder & bent stainless operating rod
        const gasPortX = chamberX + 66 * sc;
        const boltX = chamberX - 4 * sc - kin.stroke * 50 * sc;
        drawWall(ctx, chamberX + 20 * sc, cy + 20 * sc, Math.max(24 * sc, 64 * sc), 4 * sc, p, schlieren);
        if (kin.burn > 0.05) {
          this._drawGasFlowArrow(ctx, gasPortX, cy + 2 * sc, gasPortX, cy + 16 * sc, kin.burn, p.amber);
        }
        ctx.fillStyle = p.steelBright;
        ctx.fillRect(boltX - 8 * sc, cy + 13 * sc, 76 * sc, 4.2 * sc);

        // Cutaway 8rd En-Bloc clip inside receiver + popping top clip on every 8th shot!
        const shots = this.visualizer.shotsFired || 0;
        const isEighth = shots > 0 && (shots % 8 === 0) && kin.active && kin.prog > 0.35;
        const clipPopY = isEighth ? -((kin.prog - 0.35) / 0.65) * 32 * sc : 0;
        this._drawCutawayMag(ctx, cx - 10 * sc, cy + 18 * sc, 32 * sc, 36 * sc, 0, 'rifle', kin.prog > 0.6 ? 1 : 0, p, schlieren);
        ctx.strokeStyle = isEighth ? p.amber : p.steelBright;
        ctx.lineWidth = 2.4;
        ctx.strokeRect(cx - 26 * sc, cy + 18 * sc + clipPopY, 32 * sc, 26 * sc);

        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc, cy - 4 * sc, 36 * sc, 5.0 * sc, 'rifle', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'mag_ramp', sc: sc });

        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 40 * sc, cy - 11 * sc, 40 * sc, 16 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 8 * sc, cy - 13 * sc, 7 * sc, 20 * sc);
        this._drawHelicalSpring(ctx, cx - 100 * sc, cy + 14 * sc, boltX - 8 * sc, cy + 14 * sc, 7, 3.6 * sc, p);

        this._drawCallout(ctx, cx - 10 * sc, cy + 18 * sc + clipPopY, cx - 10 * sc, oy + 14, isEighth ? 'PING! En-Bloc Eject' : '8rd Steel En-Bloc Clip', p.amber, 'center', boxL, boxR);
        this._drawCallout(ctx, gasPortX, cy + 16 * sc, boxR - 10, oy + ah - 12, 'Under-Barrel Bent Op-Rod', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, boltX - 8 * sc, cy - 11 * sc, boxL + 10, oy + 14, 'Garand Rotating Bolt', textMuted, 'left', boxL, boxR);
      } else if (act === 'rotary_caseless') {
        // HK G11 K2: Floating inner carriage (barrel + rotary breech cylinder + 45rd horizontal overhead caseless mag) sliding rearward cleanly; 90-degree rotating breech cylinder vaporizing caseless propellant with ZERO spent brass!
        const carriageFrac = computeFloatingCarriageFrac(kin);
        const floatShift = carriageFrac * 28 * sc;
        const cylRot = !kin.active
          ? 0
          : kin.prog < 0.12
            ? -(Math.PI * 0.5) * (1 - kin.prog / 0.12)
            : kin.prog < 0.34
              ? 0
              : -(Math.PI * 0.5) * ((kin.prog - 0.34) / 0.66);

        // Outer bullpup shell + rear recoil buffer
        drawWall(ctx, cx - 108 * sc, cy - 38 * sc, 146 * sc, 6.5 * sc, p, schlieren);
        drawWall(ctx, cx - 108 * sc, cy + 28 * sc, 146 * sc, 6.5 * sc, p, schlieren);
        ctx.fillStyle = carriageFrac > 0.90 ? p.amber : p.gunMid;
        ctx.fillRect(cx - 108 * sc, cy - 12 * sc, 6 * sc, 24 * sc);

        // Floating inner carriage + 45rd overhead horizontal caseless magazine sliding together!
        const cShift = -floatShift;
        drawWall(ctx, cx - 72 * sc + cShift, cy - 28 * sc, 108 * sc, 4.5 * sc, p, schlieren);
        drawBore(ctx, chamberX - 4 * sc + cShift, cy, 88 * sc, 6.2 * sc, 5.5 * sc, 18 * sc, p, schlieren);
        // Caseless 4.73mm rectangular propellant blocks lined up nose-down inside overhead mag
        for (let cr = 0; cr < 5; cr++) {
          const mxPos = chamberX - 6 * sc + cr * 14 * sc + cShift;
          ctx.fillStyle = p.oliveDrab;
          ctx.fillRect(mxPos, cy - 22 * sc, 8 * sc, 14 * sc);
          ctx.fillStyle = p.copper;
          ctx.fillRect(mxPos + 2 * sc, cy - 11 * sc, 4 * sc, 4 * sc);
        }

        // 90-degree Rotating Breech Cylinder rotating clockwise between vertical load (-90 deg) and horizontal bore firing (0 deg)
        const drumX = chamberX - 16 * sc + cShift;
        const drumY = cy;
        const drumR = Math.max(8, 16 * sc);
        ctx.fillStyle = p.steelSilver;
        ctx.beginPath();
        ctx.arc(drumX, drumY, drumR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = p.primary;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.save();
        ctx.translate(drumX, drumY);
        ctx.rotate(cylRot);
        ctx.fillStyle = '#090d12';
        ctx.fillRect(-12 * sc, -4.5 * sc, 24 * sc, 9 * sc);
        // Caseless propellant block + needle projectile until vaporized on ignition (0.12..0.34)
        const burnedOut = kin.active && kin.prog >= 0.12 && kin.prog < 0.72;
        if (!burnedOut) {
          ctx.fillStyle = p.oliveDrab;
          ctx.fillRect(-10 * sc, -3.5 * sc, 15 * sc, 7 * sc);
          ctx.fillStyle = p.copper;
          ctx.beginPath();
          ctx.moveTo(4 * sc, -3 * sc);
          ctx.lineTo(12 * sc, 0);
          ctx.lineTo(4 * sc, 3 * sc);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        if (kin.active && kin.prog >= 0.10 && kin.prog < 0.30) {
          this._drawGasGlow(ctx, drumX + 10 * sc, cy, 24 * sc, 11 * sc, kin.burn || 0.85, false);
          const fly = ((kin.prog - 0.10) / 0.20) * 96 * sc;
          this._drawCartridge(ctx, chamberX + 6 * sc + cShift + fly, cy, 24 * sc, 3.8 * sc, 'rifle', p, 'bullet');
        }
        this._drawHelicalSpring(ctx, cx - 102 * sc, cy, drumX - drumR - 4 * sc, cy, 6, 4.5 * sc, p);

        this._drawCallout(ctx, drumX, drumY - drumR, boxL + 10, oy + 14, '90° Rotary Caseless Cylinder', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, chamberX + 24 * sc + cShift, cy - 20 * sc, boxR - 10, oy + 14, '45rd Vertical-Feed Blocks', p.amber, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 64 * sc, cy + 16 * sc, boxL + 10, oy + ah - 12, 'Floating Cradle (Zero Brass!)', textMuted, 'left', boxL, boxR);
      } else if (act === 'pulley_hyperburst') {
        // AN-94 Abakan: Canted mag, floating barrel/receiver carriage shifting rearward + spinning steel pulley wheel & cable driving 2-stage pre-feed shuttle
        const carriageFrac = computeFloatingCarriageFrac(kin);
        const floatShift = carriageFrac * 28 * sc;
        drawWall(ctx, cx - 106 * sc, cy - 32 * sc, 138 * sc, 7 * sc, p, schlieren);
        drawWall(ctx, cx - 106 * sc, cy + 22 * sc, 54 * sc, 7 * sc, p, schlieren);
        ctx.fillStyle = carriageFrac > 0.90 ? p.amber : p.gunMid;
        ctx.fillRect(cx - 106 * sc, cy - 18 * sc, 5 * sc, 32 * sc);
        this._drawCutawayMag(ctx, cx - 10 * sc, cy + 20 * sc, 26 * sc, 42 * sc, -0.26, 'rifle', kin.prog > 0.6 ? 1 : 0, p, schlieren);

        drawBore(ctx, chamberX - 4 * sc - floatShift, cy - 4 * sc, 98 * sc, 7.6 * sc, 6.0 * sc, 34 * sc, p, schlieren);
        this._drawGasGlow(ctx, chamberX + 12 * sc - floatShift, cy - 4 * sc, 26 * sc, 12 * sc, kin.burn);

        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - 4 * sc - floatShift, cy - 4 * sc, 34 * sc, 4.8 * sc, 'rifle', p, true, cx - 10 * sc, cy + 20 * sc, { feedStyle: 'mag_ramp', sc: sc });

        const boltX = chamberX - 4 * sc - floatShift - kin.stroke * 26 * sc;
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 38 * sc, cy - 11 * sc, 38 * sc, 16 * sc);

        // Animated steel Pulley Wheel (rotating spokes) & Cable coupling floating barrel carriage to amber pre-feed shuttle
        const pulX = cx - 54 * sc;
        const pulY = cy + 12 * sc;
        const pulR = Math.max(4, 9 * sc);
        const pulAngle = carriageFrac * 4.5 + kin.stroke * 2.4;
        ctx.fillStyle = p.steelSilver;
        ctx.beginPath();
        ctx.arc(pulX, pulY, pulR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = p.amber;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.save();
        ctx.translate(pulX, pulY);
        ctx.rotate(pulAngle);
        ctx.strokeStyle = p.gunDark;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-pulR * 0.72, 0);
        ctx.lineTo(pulR * 0.72, 0);
        ctx.moveTo(0, -pulR * 0.72);
        ctx.lineTo(0, pulR * 0.72);
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = p.steelBright;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(pulX, pulY - pulR);
        ctx.lineTo(boltX - 8 * sc, cy + 3 * sc);
        ctx.moveTo(pulX, pulY + pulR);
        ctx.lineTo(chamberX - 6 * sc - floatShift, cy + 21 * sc);
        ctx.stroke();
        const shuttleTrackFrac = kin.isHyperburst && kin.burstTotal > 1 && kin.burstStep < kin.burstTotal
          ? Math.min(1, carriageFrac * 2.0)
          : kin.stroke;
        const shuttleStartX = cx - 14 * sc;
        const shuttleEndX = chamberX - 10 * sc - floatShift;
        const shuttleX = shuttleStartX + (shuttleEndX - shuttleStartX) * (0.25 + 0.75 * shuttleTrackFrac);
        ctx.fillStyle = p.amber;
        ctx.fillRect(shuttleX - 6 * sc, cy + 17 * sc, 12 * sc, 5 * sc);
        this.visualizer._drawPin(ctx, pulX, pulY, Math.max(1.2, 2.2 * sc), p);
        this._drawHelicalSpring(ctx, cx - 100 * sc, cy - 4 * sc, boltX - 38 * sc, cy - 4 * sc, 6, 4.0 * sc, p);

        this._drawCallout(ctx, pulX, pulY - pulR, boxL + 10, oy + ah - 12, 'Steel Cable + Pulley Wheel', p.amber, 'left', boxL, boxR);
        this._drawCallout(ctx, chamberX + 30 * sc - floatShift, cy - 12 * sc, boxR - 10, oy + 14, 'Floating Recoil Carriage', p.primary, 'right', boxL, boxR);
        this._drawCallout(ctx, cx - 10 * sc, cy + 38 * sc, boxR - 10, oy + ah - 12, 'Canted Mag & Pre-Feed Shuttle', textMuted, 'right', boxL, boxR);
      } else if (act === 'short_recoil_rotary_mg') {
        // MG 34: Circular perforated shroud walls + short-recoiling barrel/extension + cammed rotating bolt lugs + accelerator lever + top push-through belt feed
        drawWall(ctx, cx - 110 * sc, cy - 35 * sc, 136 * sc, 8 * sc, p, schlieren);
        drawWall(ctx, cx - 110 * sc, cy + 25 * sc, 68 * sc, 8 * sc, p, schlieren);

        ctx.fillStyle = p.gunDark;
        ctx.fillRect(chamberX - 46 * sc, cy - 34 * sc, 64 * sc, 12 * sc);

        const bblRecoil = kin.unlock * 11 * sc;
        drawBore(ctx, chamberX - 4 * sc - bblRecoil, cy, 102 * sc, 8.2 * sc, 6.8 * sc, 40 * sc, p, schlieren);
        // Circular perforated shroud holes depicted along outer sleeve
        ctx.fillStyle = p.bg;
        for (let phIdx = 0; phIdx < 4; phIdx++) {
          ctx.beginPath();
          ctx.arc(chamberX + (44 + phIdx * 13) * sc, cy - 11 * sc, Math.max(1.2, 2.4 * sc), 0, Math.PI * 2);
          ctx.fill();
        }
        this._drawGasGlow(ctx, chamberX + 10 * sc - bblRecoil, cy, 34 * sc, 14 * sc, kin.burn);
        this._drawPhaseCartridgeCycle(ctx, kin, chamberX - bblRecoil, cy, 38 * sc, 5.2 * sc, 'rifle', p, false, chamberX - 42 * sc, cy - 28 * sc, { feedStyle: 'belt_push', beltY: cy - 28 * sc, sc: sc });

        // Cammed rotating bolt head with interrupted lugs twisting open on cam stud + rear spring
        const boltX = chamberX - 4 * sc - bblRecoil - kin.stroke * 48 * sc;
        const lugRotH = Math.max(2, (1 - kin.unlock * 0.72) * 14 * sc);
        ctx.fillStyle = steel;
        ctx.fillRect(boltX - 44 * sc, cy - 10 * sc, 44 * sc, 20 * sc);
        ctx.fillStyle = p.primary;
        ctx.fillRect(boltX - 10 * sc, cy - lugRotH * 0.5, 8 * sc, lugRotH);
        ctx.fillStyle = p.amber;
        ctx.fillRect(boltX - 24 * sc, cy - 5 * sc, 7 * sc, 10 * sc);
        this._drawHelicalSpring(ctx, cx - 104 * sc, cy, boltX - 44 * sc, cy, 7, 4.8 * sc, p);

        this._drawCallout(ctx, chamberX + 56 * sc, cy - 11 * sc, boxR - 10, oy + 14, 'Perforated Shroud + Short Recoil', textMuted, 'right', boxL, boxR);
        this._drawCallout(ctx, boltX - 8 * sc, cy - 10 * sc, boxL + 10, oy + 14, 'Cammed Rotating Bolt Lugs', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, chamberX - 26 * sc, cy - 28 * sc, boxL + 10, oy + ah - 12, '7.92 Belt Feed Cam', p.amber, 'left', boxL, boxR);
      } else {
        // rotary_delinker (M134 Minigun: electric drive motor + delinker gear + stationary helical cam + 4 rotor bolts)
        drawWall(ctx, ox + 16, cy - 42 * sc, aw - 36, 7.5 * sc, p, schlieren);
        drawWall(ctx, ox + 16, cy + 34 * sc, aw - 36, 7.5 * sc, p, schlieren);

        // Sectioned top electric drive motor + meshing delinker spur gear
        ctx.fillStyle = p.gunMid;
        ctx.fillRect(ox + 28, cy - 52 * sc, 64 * sc, 10 * sc);
        this.visualizer._drawPin(ctx, ox + 42, cy - 47 * sc, 3 * sc, p);

        // Stationary machined elliptical helical cam groove inside rotor housing
        const camLeft = cx - 88 * sc;
        const camW = 166 * sc;
        ctx.strokeStyle = p.gunLight;
        ctx.lineWidth = 7 * sc;
        ctx.beginPath();
        for (let k = 0; k <= 30; k++) {
          const u = k / 30;
          const px = camLeft + u * camW;
          const py = cy - Math.cos(u * Math.PI * 2) * 19 * sc;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // 4 depth-sorted rotor bolts sliding fore-and-aft along stationary cam track (u = 0.5 is forward firing apex)
        for (let b = 0; b < 4; b++) {
          const phase = this.visualizer.barrelSpinAngle + (b * Math.PI * 2) / 4;
          const u = (((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
          const bx = camLeft + 24 * sc + (0.5 - 0.5 * Math.cos(phase)) * (camW - 56 * sc);
          const by = cy + Math.sin(phase) * 20 * sc;
          const depth = Math.cos(phase);
          ctx.fillStyle = depth > 0 ? p.primary : steel;
          ctx.fillRect(bx - 16 * sc, by - 4.8 * sc, 34 * sc, 9.6 * sc);
          if (u < 0.48) {
            this._drawCartridge(ctx, bx + 18 * sc, by, 26 * sc, 3.6 * sc, 'rifle', p, 'live');
          } else if (u <= 0.56) {
            this._drawCartridge(ctx, bx + 18 * sc, by, 26 * sc, 3.6 * sc, 'rifle', p, 'spent');
            if (kin.active) {
              const fly = ((u - 0.48) / 0.08) * 32 * sc;
              this._drawCartridge(ctx, bx + 18 * sc + 16.6 * sc + fly, by, 26 * sc, 3.6 * sc, 'rifle', p, 'bullet');
              this._drawGasGlow(ctx, bx + 36 * sc, by, 22 * sc, 10 * sc, 0.85);
            }
          } else {
            this._drawCartridge(ctx, bx + 18 * sc, by, 26 * sc, 3.6 * sc, 'rifle', p, 'spent');
          }
          ctx.fillStyle = p.amber;
          ctx.beginPath();
          ctx.arc(bx - 10 * sc, by, Math.max(1.5, 3.6 * sc), 0, Math.PI * 2);
          ctx.fill();
        }

        this._drawCallout(ctx, cx, cy - 19 * sc, cx, oy + 14, 'Stationary Elliptical Cam Track', p.amber, 'center', boxL, boxR);
        this._drawCallout(ctx, ox + 58, cy - 46 * sc, boxL + 10, cy + 46 * sc, 'Drive Motor + Delinker', p.primary, 'left', boxL, boxR);
        this._drawCallout(ctx, camLeft + camW * 0.72, cy + 16 * sc, boxR - 10, cy + 46 * sc, '4x Rotor Cam Bolts', textMuted, 'right', boxL, boxR);
      }
    }

    _drawSuppressorZoom(ctx, weapon, supp, st, x0, y0, sw, sh, p, schlieren) {
      const cy = y0 + Math.round(sh * 0.50);
      const len = Math.max(96, sw - 22);
      const bx0 = x0 + 11;
      const rad = Math.min(38, Math.max(20, sh * 0.25));
      const chW = len / 6;
      const isWelrod = weapon.canStyle === 'welrod';
      const isWet = (supp.wetFrac || 0) > 0.05;
      const wallT = Math.max(3.5, 5.5);

      // Inner cavity
      ctx.fillStyle = schlieren ? '#05080f' : '#080c12';
      ctx.fillRect(bx0, cy - rad, len, rad * 2);

      if (this.visualizer.canHeat > 0.03) {
        ctx.fillStyle = 'rgba(249, 115, 22, ' + (this.visualizer.canHeat * 0.34).toFixed(3) + ')';
        ctx.fillRect(bx0, cy - rad, len, rad * 2);
      }

      // Live pressure/plasma fill across all 6 chambers mirrored from visualizer
      for (let k = 0; k < 6; k++) {
        const ch = this.visualizer.chambers[k];
        if (ch && ch.pressure > 0.015) {
          const alpha = Math.min(0.92, ch.pressure * 0.9);
          const tGlow = ch.temp;
          const gr = ctx.createRadialGradient(bx0 + (k + 0.45) * chW, cy, 1, bx0 + (k + 0.45) * chW, cy, Math.max(2, rad * 0.95));
          if (isWet) {
            gr.addColorStop(0, 'rgba(186, 230, 253, ' + alpha.toFixed(3) + ')');
            gr.addColorStop(1, 'rgba(56, 189, 248, 0)');
          } else {
            gr.addColorStop(0, tGlow > 0.45 ? 'rgba(254, 240, 138, ' + alpha.toFixed(3) + ')' : 'rgba(186, 230, 253, ' + (alpha * 0.72).toFixed(3) + ')');
            gr.addColorStop(1, 'rgba(56, 189, 248, 0)');
          }
          ctx.fillStyle = gr;
          ctx.fillRect(bx0 + k * chW + 1, cy - rad + 2, chW - 2, rad * 2 - 4);
        }
      }

      // Ported rear barrel stub on Welrod or Nielsen recoil booster piston on tilting pistols
      if (isWelrod) {
        this._drawHatchedWall(ctx, bx0, cy - 8, chW * 1.1, 4, p, schlieren);
        this._drawHatchedWall(ctx, bx0, cy + 4, chW * 1.1, 4, p, schlieren);
      } else if (weapon.actionType === 'short_recoil_tilt') {
        ctx.fillStyle = p.steelBright;
        ctx.fillRect(bx0 + 2, cy - rad + 2, 7, rad - 8);
        ctx.fillRect(bx0 + 2, cy + 6, 7, rad - 8);
        this._drawHelicalSpring(ctx, bx0 + 9, cy - rad + 7, bx0 + 20, cy - rad + 7, 4, 3.2, p);
        this._drawHelicalSpring(ctx, bx0 + 9, cy + rad - 7, bx0 + 20, cy + rad - 7, 4, 3.2, p);
      }

      // Baffle cross-sections + Rubber Wipes + Wet ablative coating
      const boreHalf = weapon.canStyle === 'shotgun' ? 8 : 5;
      const wipeIndices = supp.mode === 'baffles_wipes' ? (isWelrod ? [2, 4, 5] : [4, 5]) : [];
      for (let k = 1; k < 6; k++) {
        const x = bx0 + k * chW;
        const isWipe = wipeIndices.indexOf(k) >= 0;
        const flex = isWipe ? this.visualizer.wipeFlex * 6.5 : 0;
        if (isWipe) {
          const gap = 2.5 + (1 - clampWipeIntegrity(st.wipeIntegrity) / 100) * 8.5;
          ctx.fillStyle = schlieren ? '#f8fafc' : p.wipeRubber;
          ctx.strokeStyle = isWet ? p.cyanGlow : p.steelSilver;
          ctx.lineWidth = 1.4;
          ctx.fillRect(x - 3, cy - rad + 1, 6, rad - gap - 1);
          ctx.strokeRect(x - 3, cy - rad + 1, 6, rad - gap - 1);
          ctx.fillRect(x - 3, cy + gap, 6, rad - gap - 1);
          ctx.strokeRect(x - 3, cy + gap, 6, rad - gap - 1);
          if (flex > 0.3) {
            ctx.beginPath();
            ctx.moveTo(x + 3, cy - gap);
            ctx.quadraticCurveTo(x + 3 + flex, cy, x + 3, cy + gap);
            ctx.strokeStyle = isWet ? p.cyanGlow : p.amber;
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }
        } else if (isWelrod) {
          // Flat machined metal disk baffles + outer spacer sleeves
          ctx.fillStyle = p.steelSilver;
          ctx.fillRect(x - 2, cy - rad + 1, 4, rad - boreHalf - 1);
          ctx.fillRect(x - 2, cy + boreHalf, 4, rad - boreHalf - 1);
        } else {
          // Stepped clipped K-baffle cone profiles
          ctx.fillStyle = p.baffleSteel;
          ctx.beginPath();
          ctx.moveTo(x - chW * 0.26, cy - rad + 1);
          ctx.lineTo(x + chW * 0.16, cy - boreHalf);
          ctx.lineTo(x + chW * 0.22, cy - boreHalf);
          ctx.lineTo(x - chW * 0.12, cy - rad + 1);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(x - chW * 0.26, cy + rad - 1);
          ctx.lineTo(x + chW * 0.16, cy + boreHalf);
          ctx.lineTo(x + chW * 0.22, cy + boreHalf);
          ctx.lineTo(x - chW * 0.12, cy + rad - 1);
          ctx.closePath();
          ctx.fill();
        }
      }

      if (isWet) {
        // Cyan ablative coolant droplets & interior film
        ctx.fillStyle = p.cyanGlow;
        for (let dr = 0; dr < 6; dr++) {
          const dx = bx0 + (dr + 0.5) * chW;
          ctx.beginPath();
          ctx.arc(dx, cy - rad + 5, 2.2, 0, Math.PI * 2);
          ctx.arc(dx + 4, cy + rad - 5, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Hatched outer suppressor tube walls & endcap
      this._drawHatchedWall(ctx, bx0, cy - rad - wallT, len, wallT, p, schlieren);
      this._drawHatchedWall(ctx, bx0, cy + rad, len, wallT, p, schlieren);
      this._drawHatchedWall(ctx, bx0 + len - 4, cy - rad, 4, rad - boreHalf, p, schlieren);
      this._drawHatchedWall(ctx, bx0 + len - 4, cy + boreHalf, 4, rad - boreHalf, p, schlieren);

      const hdr = supp.mode === 'baffles_wipes'
        ? (isWelrod ? 'Welrod 3-Wipe Core' : 'Baffles + Wipes') + (isWet ? ' (WET)' : ' (DRY)')
        : (isWelrod ? 'Welrod Disk Baffles' : 'Clipped K-Baffles');
      this._drawLabel(ctx, hdr, bx0, y0 + 8, isWet ? p.cyanGlow : p.primary, 'left');
      this._drawCallout(
        ctx,
        weapon.actionType === 'short_recoil_tilt' ? (bx0 + 12) : (bx0 + chW * 0.45),
        weapon.actionType === 'short_recoil_tilt' ? (cy - rad + 7) : cy,
        bx0 + 4,
        y0 + sh - 10,
        isWelrod ? 'Ported Expansion' : (weapon.actionType === 'short_recoil_tilt' ? 'Nielsen Booster' : 'Blast Chamber'),
        p.muted,
        'left',
        bx0,
        bx0 + len
      );
      if (supp.mode === 'baffles_wipes') {
        this._drawCallout(ctx, bx0 + 4.2 * chW, cy - rad * 0.55, bx0 + len, y0 + sh - 10, 'Wipes ' + Math.round(st.wipeIntegrity) + '%', isWet ? p.cyanGlow : p.amber, 'right', bx0, bx0 + len);
      }
    }
  }

  // --- Controller & UI Wiring ---
  const audio = new BallisticsAudioEngine();

  const state = {
    weaponId: 'm4a1',
    rpm: 800,
    timeScale: 1,
    suppressorMode: 'none',
    cutawayEnabled: true,
    schlierenEnabled: false,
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
    schedulerTimerId: null
  };

  const weaponSelect = document.getElementById('weapon-select');
  const btnFire = document.getElementById('btn-fire');
  const fireDot = document.getElementById('fire-dot');
  const btnSingle = document.getElementById('btn-single');
  const btnBurst = document.getElementById('btn-burst');
  const btnAuto = document.getElementById('btn-auto');
  const rpmSlider = document.getElementById('rpm-slider');
  const rpmInput = document.getElementById('rpm-input');
  const timescaleGroup = document.getElementById('timescale-group');
  const canvas = document.getElementById('sim-canvas');

  const suppDbBadge = document.getElementById('supp-db-badge');
  const suppModeGroup = document.getElementById('supp-mode-group');
  const suppCompatNote = document.getElementById('supp-compat-note');
  const btnCutaway = document.getElementById('btn-cutaway');
  const btnSchlieren = document.getElementById('btn-schlieren');
  const xrayPanel = document.getElementById('xray-panel');
  const xrayCanvas = document.getElementById('xray-canvas');
  const xrayActionBadge = document.getElementById('xray-action-badge');
  const xrayCycleReadout = document.getElementById('xray-cycle-readout');
  const btnXrayToggle = document.getElementById('btn-xray-toggle');
  const wipePanel = document.getElementById('wipe-panel');
  const wipeMediumGroup = document.getElementById('wipe-medium-group');
  const wipePct = document.getElementById('wipe-pct');
  const wipeBar = document.getElementById('wipe-bar');
  const wipeWearRate = document.getElementById('wipe-wear-rate');
  const btnReplaceWipes = document.getElementById('btn-replace-wipes');
  const wetMeterWrap = document.getElementById('wet-meter-wrap');
  const wetPct = document.getElementById('wet-pct');
  const wetBar = document.getElementById('wet-bar');
  const btnRewet = document.getElementById('btn-rewet');

  const caliberBadge = document.getElementById('caliber-badge');
  const ammoModeGroup = document.getElementById('ammo-mode-group');
  const ammoCompatNote = document.getElementById('ammo-compat-note');
  const rangeScaleGroup = document.getElementById('range-scale-group');
  const ammoTypeWrap = document.getElementById('ammo-type-wrap');
  const ammoTypeLabel = document.getElementById('ammo-type-label');
  const ammoProfileBadge = document.getElementById('ammo-profile-badge');
  const ammoTypeGroup = document.getElementById('ammo-type-group');
  const ammoLoadNote = document.getElementById('ammo-load-note');
  const telemVel = document.getElementById('telem-vel');
  const telemMach = document.getElementById('telem-mach');
  const telemEnergy = document.getElementById('telem-energy');
  const telemCone = document.getElementById('telem-cone');
  const telemDropLabel = document.getElementById('telem-drop-label');
  const telemDrop = document.getElementById('telem-drop');

  const btnReset = document.getElementById('btn-reset');
  const btnMute = document.getElementById('btn-mute');
  const volSlider = document.getElementById('vol-slider');
  const volReadout = document.getElementById('vol-readout');
  const physicsStatus = document.getElementById('physics-status');

  // Populate grouped weapon options securely via createElement + textContent
  WEAPON_GROUPS.forEach(function (group) {
    const og = document.createElement('optgroup');
    og.label = group.label;
    group.ids.forEach(function (id) {
      const w = WEAPONS[id];
      const opt = document.createElement('option');
      opt.value = w.id;
      opt.textContent = w.name + ' (' + w.caliber + ')';
      og.appendChild(opt);
    });
    weaponSelect.appendChild(og);
  });
  weaponSelect.value = state.weaponId;

  function syncSimClock() {
    const hasAudio = Boolean(audio.ctx && audio.ctx.state === 'running');
    const nowReal = hasAudio ? audio.ctx.currentTime : performance.now() / 1000;
    if (state.lastClockRealSec === null || state.clockUsesAudio !== hasAudio) {
      state.lastClockRealSec = nowReal;
      state.clockUsesAudio = hasAudio;
      return state.simClockSec;
    }
    const realDt = Math.max(0, Math.min(0.12, nowReal - state.lastClockRealSec));
    state.lastClockRealSec = nowReal;
    state.simClockSec += realDt * state.timeScale;
    if (!isFiringActive() && state.canOxygen < 1.0 && realDt > 0) {
      const prevO2 = state.canOxygen;
      state.canOxygen = Math.min(1.0, prevO2 + 0.22 * realDt);
      if (prevO2 <= 0.65 && state.canOxygen > 0.65) {
        syncAllUi();
      }
    }
    return state.simClockSec;
  }

  function getSimStateSnapshot() {
    return {
      weapon: WEAPONS[state.weaponId],
      rpm: state.rpm,
      timeScale: state.timeScale,
      suppressorMode: state.suppressorMode,
      cutawayEnabled: state.cutawayEnabled,
      schlierenEnabled: state.schlierenEnabled,
      wipeIntegrity: state.wipeIntegrity,
      wipeWetMode: state.wipeWetMode,
      wetFluid: state.wetFluid,
      ammoMode: state.ammoMode,
      ammoTypeId: state.ammoTypeId,
      shotgunPayload: state.shotgunPayload,
      rangeMeters: state.rangeMeters,
      simClockSec: state.simClockSec,
      lastShotSimSec: state.lastShotSimSec,
      nextReadySimSec: state.nextReadySimSec,
      cycleDurSim: state.cycleDurSim,
      cycleEvents: state.cycleEvents,
      isBurstMode: state.isBurstMode,
      isFiring: isFiringActive()
    };
  }

  const visualizer = new BallisticsVisualizer(canvas, audio, getSimStateSnapshot);
  const xrayRenderer = new ActionXrayRenderer(xrayCanvas, visualizer, getSimStateSnapshot);

  function isFiringActive() {
    return state.isHoldFiring || state.isAuto || state.isKeyFiring || state.burstRemaining > 0;
  }

  function styleSegmentGroup(groupEl, activeAttr, activeVal, disabledFn) {
    const btns = groupEl.querySelectorAll('button');
    for (let i = 0; i < btns.length; i++) {
      const btn = btns[i];
      const val = btn.getAttribute(activeAttr);
      const isDisabled = disabledFn ? disabledFn(val) : false;
      const isActive = String(val) === String(activeVal);

      btn.disabled = isDisabled;
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      btn.classList.remove(
        'bg-[var(--primary)]',
        'text-[var(--primary-foreground)]',
        'bg-[var(--background)]',
        'text-[var(--foreground)]',
        'text-[var(--muted-foreground)]',
        'opacity-40',
        'cursor-not-allowed',
        'cursor-pointer'
      );

      if (isDisabled) {
        btn.classList.add('bg-[var(--background)]', 'text-[var(--muted-foreground)]', 'opacity-40', 'cursor-not-allowed');
      } else if (isActive) {
        btn.classList.add('bg-[var(--primary)]', 'text-[var(--primary-foreground)]', 'cursor-pointer');
      } else {
        btn.classList.add('bg-[var(--background)]', 'text-[var(--foreground)]', 'cursor-pointer');
      }
    }
  }

  function styleToggleButton(btn, isActive) {
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    btn.classList.remove(
      'bg-[var(--primary)]',
      'text-[var(--primary-foreground)]',
      'border-transparent',
      'bg-[var(--background)]',
      'text-[var(--foreground)]',
      'border-[var(--border)]'
    );
    if (isActive) {
      btn.classList.add('bg-[var(--primary)]', 'text-[var(--primary-foreground)]', 'border-transparent');
    } else {
      btn.classList.add('bg-[var(--background)]', 'text-[var(--foreground)]', 'border-[var(--border)]');
    }
  }

  function renderAmmoTypeButtons(weapon) {
    if (!ammoTypeGroup) return;
    while (ammoTypeGroup.firstChild) {
      ammoTypeGroup.removeChild(ammoTypeGroup.firstChild);
    }
    const list = weapon && Array.isArray(weapon.ammoTypes) ? weapon.ammoTypes : [];
    ammoTypeGroup.classList.remove('grid-cols-2', 'grid-cols-3');
    if (list.length === 0) return;

    const cols = list.length === 3 ? 3 : 2;
    ammoTypeGroup.classList.add(cols === 3 ? 'grid-cols-3' : 'grid-cols-2');
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-ammotype', item.id);
      btn.title = item.name;
      btn.textContent = item.shortLabel || item.name;
      btn.classList.add('px-2', 'py-1.5', 'sm:py-1', 'text-center', 'cursor-pointer', 'transition', 'truncate');
      if (i % cols !== 0) btn.classList.add('border-l', 'border-[var(--border)]');
      if (i >= cols) btn.classList.add('border-t', 'border-[var(--border)]');
      ammoTypeGroup.appendChild(btn);
    }
  }

  function triggerRechamber(weapon, prevBall, nextBall) {
    if (!weapon) return;
    stopAllFiring();
    syncSimClock();
    const ts = Math.max(0.002, Number(state.timeScale) || 1);
    const durSim = 0.42 * ts;
    state.cycleEvents.push({
      startSimSec: state.simClockSec,
      durSim: durSim,
      endSimSec: state.simClockSec + durSim,
      burstStep: 0,
      burstTotal: 0,
      isHyperburst: false,
      isRechamber: true,
      rechamberLabel: nextBall && nextBall.ammoType ? (nextBall.ammoType.shortLabel || nextBall.ammoType.name) : '',
      prevAmmo: prevBall ? prevBall.visual : null,
      nextAmmo: nextBall ? nextBall.visual : null,
      activeRpm: 0
    });
    while (state.cycleEvents.length > 24 || (state.cycleEvents.length > 1 && state.cycleEvents[0].endSimSec < state.simClockSec - 0.5)) {
      state.cycleEvents.shift();
    }
    visualizer.triggerRechamberEffect(weapon, prevBall, getSimStateSnapshot());
    audio.playRechamberSound(weapon);
  }

  function syncAllUi() {
    const weapon = WEAPONS[state.weaponId];
    const activeAmmo = resolveAmmoType(weapon, state.ammoTypeId);
    state.ammoTypeId = activeAmmo ? activeAmmo.id : null;
    if (weapon.isShotgun && activeAmmo) state.shotgunPayload = activeAmmo.id;
    state.suppressorMode = resolveSuppressorMode(weapon, state.suppressorMode, activeAmmo);
    state.ammoMode = resolveAmmoMode(weapon, state.ammoMode, activeAmmo);
    const supp = computeSuppressionMetrics(weapon, state.suppressorMode, state.wipeIntegrity, state.wipeWetMode, state.wetFluid, activeAmmo);
    const ball = computeBallistics(weapon, state.ammoMode, state.ammoTypeId || state.shotgunPayload, state.rangeMeters);
    const wipeBlockedByAmmo = isWipeIncompatibleAmmo(activeAmmo);

    // Fire dot + Burst label + Auto + TimeScale buttons
    if (isFiringActive()) fireDot.classList.add('animate-pulse');
    else fireDot.classList.remove('animate-pulse');
    const burstN = weapon.burstCount || 3;
    btnBurst.textContent = burstN + '-Rd';
    if (Number.isFinite(weapon.burstRpm) && weapon.burstRpm > 0) {
      const dynBurst = computeBurstStepRpm(weapon, state.rpm);
      btnBurst.title = burstN + '-Rd Hyperburst @ ' + dynBurst + ' RPM (Hold/Auto: ' + state.rpm + ' RPM)';
      btnFire.title = 'Hold to Fire @ ' + state.rpm + ' RPM (normal full-auto)';
    } else {
      btnBurst.title = burstN + '-Rd Burst @ ' + state.rpm + ' RPM';
      btnFire.title = 'Hold to Fire @ ' + state.rpm + ' RPM';
    }
    styleToggleButton(btnAuto, state.isAuto);
    styleSegmentGroup(timescaleGroup, 'data-scale', state.timeScale);

    // Suppressor controls & compatibility notes
    styleSegmentGroup(suppModeGroup, 'data-supp', supp.mode, function (mode) {
      if (weapon.integralSuppressor && mode === 'none') return true;
      if (mode === 'none') return false;
      if (!weapon.canSuppress) return true;
      if (mode === 'baffles_wipes' && (!weapon.allowWipes || wipeBlockedByAmmo)) return true;
      return false;
    });
    const suppBtns = suppModeGroup.querySelectorAll('button');
    for (let i = 0; i < suppBtns.length; i++) {
      if (suppBtns[i].getAttribute('data-supp') === 'baffles_wipes') {
        suppBtns[i].title = (weapon.canSuppress && weapon.allowWipes && wipeBlockedByAmmo)
          ? 'Disabled: hollow-point (JHP) catches rubber wipes and risks baffle lock'
          : '';
      }
    }

    suppDbBadge.textContent = supp.dbReduction > 0 ? '-' + supp.dbReduction + ' dB' : '0 dB';
    if (!weapon.canSuppress) {
      suppCompatNote.textContent = weapon.noSuppressReason;
      suppCompatNote.classList.remove('hidden');
    } else if (weapon.integralSuppressor) {
      suppCompatNote.textContent = weapon.integralReason;
      suppCompatNote.classList.remove('hidden');
    } else if (!weapon.allowWipes) {
      suppCompatNote.textContent = weapon.noWipesReason;
      suppCompatNote.classList.remove('hidden');
    } else if (wipeBlockedByAmmo) {
      suppCompatNote.textContent = 'Hollow-point (JHP) catches rubber wipes and risks baffle lock - use Baffles only or switch to FMJ/solid load.';
      suppCompatNote.classList.remove('hidden');
    } else {
      suppCompatNote.classList.add('hidden');
    }

    styleToggleButton(btnCutaway, state.cutawayEnabled);
    styleToggleButton(btnSchlieren, state.schlierenEnabled);

    if (xrayActionBadge) xrayActionBadge.textContent = weapon.actionLabel || 'Action';
    if (btnXrayToggle) {
      styleToggleButton(btnXrayToggle, state.cutawayEnabled);
      btnXrayToggle.textContent = state.cutawayEnabled ? 'Cutaway X-Ray [X]: ON' : 'Cutaway X-Ray [X]: OFF';
    }
    const hasSupp = supp.mode !== 'none' && weapon.canSuppress;
    if (xrayPanel) {
      const wasHidden = xrayPanel.classList.contains('hidden');
      const wasStacked = xrayPanel.classList.contains('xray-stacked');
      xrayPanel.classList.toggle('hidden', !state.cutawayEnabled);
      xrayPanel.classList.toggle('xray-stacked', hasSupp);
      if (state.cutawayEnabled && (wasHidden || wasStacked !== hasSupp) && typeof xrayRenderer !== 'undefined') {
        xrayRenderer.forceResize();
      }
    }

    // Wipe integrity + Dry/Wet ablative medium controls
    const wipesActive = supp.mode === 'baffles_wipes';
    wipePanel.classList.toggle('opacity-45', !wipesActive);
    btnReplaceWipes.disabled = !wipesActive;
    if (wipeMediumGroup) {
      styleSegmentGroup(wipeMediumGroup, 'data-wet', state.wipeWetMode, function () {
        return !wipesActive;
      });
    }
    const pct = Math.round(state.wipeIntegrity);
    wipePct.textContent = pct + '%';
    wipeBar.value = pct;
    wipeBar.classList.remove('meter-ok', 'meter-warn', 'meter-bad');
    if (pct >= 60) wipeBar.classList.add('meter-ok');
    else if (pct >= 25) wipeBar.classList.add('meter-warn');
    else wipeBar.classList.add('meter-bad');

    const isWetActive = wipesActive && state.wipeWetMode === 'wet';
    if (wetMeterWrap) {
      wetMeterWrap.classList.toggle('hidden', !wipesActive || state.wipeWetMode !== 'wet');
      const wetP = Math.round(state.wetFluid);
      if (wetPct) wetPct.textContent = wetP + '%';
      if (wetBar) wetBar.value = wetP;
      if (btnRewet) btnRewet.disabled = !isWetActive;
    }
    if (wipeWearRate) {
      if (wipesActive) {
        const wearPerShot = computeWipeWearPerShot(weapon, ball, supp);
        const estRounds = Math.max(1, Math.round(100 / wearPerShot));
        wipeWearRate.textContent = 'Wear: -' + wearPerShot.toFixed(1) + '%/rd (' + ball.bulletProfileLabel + ' · ~' + estRounds + ' rds)' + (isWetActive ? ' · wet -18%' : '');
        wipeWearRate.classList.remove('hidden');
      } else {
        wipeWearRate.textContent = '';
        wipeWearRate.classList.add('hidden');
      }
    }

    // Ballistics & Ammunition
    caliberBadge.textContent = ball.caliberLabel;
    const subsonicLocked = isInherentlySubsonic(weapon, activeAmmo);
    styleSegmentGroup(ammoModeGroup, 'data-ammo', state.ammoMode, function (mode) {
      return subsonicLocked && mode === 'super';
    });
    if (ammoCompatNote) {
      if (subsonicLocked) {
        ammoCompatNote.textContent = (activeAmmo && activeAmmo.subsonicReason) || weapon.subsonicReason || (ball.caliberLabel + ' is inherently subsonic (< 343 m/s).');
        ammoCompatNote.classList.remove('hidden');
      } else {
        ammoCompatNote.classList.add('hidden');
      }
    }
    styleSegmentGroup(rangeScaleGroup, 'data-range', state.rangeMeters);
    const hasAmmoTypes = Boolean(weapon.ammoTypes && weapon.ammoTypes.length > 0);
    if (ammoTypeWrap) ammoTypeWrap.classList.toggle('hidden', !hasAmmoTypes);
    let hasWipeBlockedOption = false;
    if (hasAmmoTypes && activeAmmo) {
      if (ammoTypeLabel) ammoTypeLabel.textContent = weapon.isShotgun ? '12-Gauge Load' : 'Ammunition Load';
      if (ammoProfileBadge) ammoProfileBadge.textContent = ball.bulletProfileLabel;
      if (ammoTypeGroup) {
        styleSegmentGroup(ammoTypeGroup, 'data-ammotype', activeAmmo.id, function (ammoId) {
          const candidate = resolveAmmoType(weapon, ammoId);
          const blocked = wipesActive && isWipeIncompatibleAmmo(candidate);
          if (blocked) hasWipeBlockedOption = true;
          return blocked;
        });
        const atBtns = ammoTypeGroup.querySelectorAll('button');
        for (let i = 0; i < atBtns.length; i++) {
          const candidate = resolveAmmoType(weapon, atBtns[i].getAttribute('data-ammotype'));
          if (candidate) {
            atBtns[i].title = (wipesActive && isWipeIncompatibleAmmo(candidate))
              ? (candidate.name + ' - disabled with rubber wipes (risks baffle lock); switch to None or Baffles')
              : candidate.name;
          }
        }
      }
    }
    if (ammoLoadNote) {
      if (hasAmmoTypes && hasWipeBlockedOption) {
        ammoLoadNote.textContent = 'JHP disabled while rubber wipes are mounted (expands on wipes and risks baffle lock) - switch to None or Baffles to load JHP.';
        ammoLoadNote.classList.remove('hidden');
      } else {
        ammoLoadNote.textContent = '';
        ammoLoadNote.classList.add('hidden');
      }
    }

    telemVel.textContent = ball.velMs + ' m/s';
    telemMach.textContent = 'M ' + ball.mach.toFixed(2);
    telemEnergy.textContent = Math.round(ball.energyJ) + ' J';
    telemCone.textContent = ball.machAngleDeg !== null ? ball.machAngleDeg.toFixed(1) + '\u00B0' : 'Subsonic';
    telemDropLabel.textContent = 'Drop @ ' + state.rangeMeters + 'm';
    telemDrop.textContent = ball.dropAtRangeM < 1.0
      ? (ball.dropAtRangeM * 100).toFixed(1) + ' cm'
      : ball.dropAtRangeM.toFixed(2) + ' m';

    // Contextual acoustic & physics status
    if (supp.mode === 'none') {
      physicsStatus.textContent = ball.isSupersonic
        ? 'Unsuppressed supersonic: full Mach 1 blast plume, shock diamonds, and ballistic crack.'
        : 'Unsuppressed subsonic: still a loud muzzle bang & flash (~150+ dB), only the downrange supersonic crack is gone.';
    } else if (ball.isSupersonic) {
      physicsStatus.textContent = 'Suppressed supersonic: muzzle pop trapped in baffles, but supersonic crack remains active.';
    } else {
      const isWet = (supp.wetFrac || 0) > 0.05;
      const frpNote = (!isWet && state.canOxygen > 0.65)
        ? ' (First-Round Pop ready)'
        : (isWet ? ' (FRP quenched by ablative coolant)' : '');
      if (supp.mode === 'baffles_wipes') {
        if (isWet) {
          physicsStatus.textContent = 'Wet ablative wipes (' + Math.round(state.wetFluid) + '% coolant, -' + supp.dbReduction + ' dB): steam flash cooling & ultra-quiet pneumatic pop' + frpNote + '.';
        } else if (state.wipeIntegrity >= 55) {
          physicsStatus.textContent = 'Subsonic + fresh dry wipes: sharp pneumatic pop + mechanical cycle (-' + supp.dbReduction + ' dB)' + frpNote + '.';
        } else if (state.wipeIntegrity >= 30) {
          physicsStatus.textContent = 'Dry wipes eroded (' + pct + '%): pop & gas leakage rising toward Baffles-only level (-' + supp.dbReduction + ' dB)' + frpNote + '. Replace wipes to restore seal.';
        } else {
          physicsStatus.textContent = 'Dry wipes blown out (' + pct + '%): fewer baffles than a dedicated baffle can (-' + supp.dbReduction + ' dB, louder than Baffles-only)' + frpNote + '. Replace wipes to restore seal.';
        }
      } else {
        physicsStatus.textContent = 'Subsonic + baffles: pneumatic pop + cycle (-' + supp.dbReduction + ' dB)' + frpNote + '.';
      }
    }
  }

  function setRpm(newRpm, preserveCycleDur) {
    syncSimClock();
    const clamped = clampRpm(newRpm);
    state.rpm = clamped;
    rpmInput.value = String(clamped);
    rpmSlider.value = String(rpmToSlider(clamped));
    const effRpm = clamped * state.timeScale;
    audio.updateRateFilter(isFiringActive() ? effRpm : 0);

    if (!preserveCycleDur && !state.isBurstMode && Number.isFinite(state.lastShotSimSec) && state.nextReadySimSec > state.simClockSec) {
      state.cycleDurSim = 60 / clamped;
      state.nextReadySimSec = state.lastShotSimSec + state.cycleDurSim;
      if (state.cycleEvents.length > 0) {
        const lastEv = state.cycleEvents[state.cycleEvents.length - 1];
        if (lastEv && !lastEv.isHyperburst && Math.abs(lastEv.startSimSec - state.lastShotSimSec) < 1e-6) {
          lastEv.durSim = state.cycleDurSim;
          lastEv.endSimSec = lastEv.startSimSec + state.cycleDurSim;
          lastEv.activeRpm = clamped;
        }
      }
    }
    if (audio.ctx) {
      state.nextShotTime = computeCycleReadiness(
        state.simClockSec,
        state.nextReadySimSec,
        state.timeScale,
        audio.ctx.currentTime
      ).nextRealTime;
    }
  }

  function selectWeapon(id) {
    if (!Object.prototype.hasOwnProperty.call(WEAPONS, id)) return;
    state.weaponId = id;
    state.isBurstMode = false;
    state.burstRemaining = 0;
    state.burstTotal = 0;
    state.burstIndex = 0;
    state.cycleEvents.length = 0;
    state.lastShotTime = -Infinity;
    state.shotStreak = 0;
    state.lastShotSimSec = -Infinity;
    state.nextReadySimSec = -Infinity;
    state.canOxygen = 1.0;
    visualizer.resetRecoil();
    const w = WEAPONS[id];
    const defaultAmmo = resolveAmmoType(w, null);
    state.ammoTypeId = defaultAmmo ? defaultAmmo.id : null;
    if (w.isShotgun && defaultAmmo) state.shotgunPayload = defaultAmmo.id;
    renderAmmoTypeButtons(w);
    if (w.integralSuppressor) {
      state.suppressorMode = 'baffles_wipes';
    }
    state.ammoMode = resolveAmmoMode(w, state.preferredAmmoMode, defaultAmmo);
    weaponSelect.value = id;
    setRpm(w.defaultRpm);
    syncAllUi();
  }

  function runScheduler() {
    if (!isFiringActive()) {
      state.isBurstMode = false;
      stopScheduler();
      return;
    }
    const ctx = audio.ctx;
    if (!ctx) return;

    syncSimClock();
    const now = ctx.currentTime;
    const weapon = WEAPONS[state.weaponId];

    if (state.nextShotTime < now - 0.1) {
      state.nextShotTime = computeCycleReadiness(
        state.simClockSec,
        state.nextReadySimSec,
        state.timeScale,
        now
      ).nextRealTime;
    }

    while (state.nextShotTime < now + LOOKAHEAD_SEC) {
      const isContinuous = state.isHoldFiring || state.isAuto || state.isKeyFiring;
      const isBurstShot = !isContinuous && state.isBurstMode;
      if (!isContinuous) {
        if (state.burstRemaining <= 0) break;
        state.burstRemaining--;
      }

      const stepNum = isBurstShot ? (++state.burstIndex) : 0;
      const burstTotal = isBurstShot ? state.burstTotal : 0;
      const hasHyperburst = isBurstShot && Number.isFinite(weapon.burstRpm) && weapon.burstRpm > 0;
      const burstRpm = hasHyperburst ? computeBurstStepRpm(weapon, state.rpm) : state.rpm;
      const isInterBurstGap = hasHyperburst && state.burstRemaining > 0;
      const intervalRpm = isInterBurstGap ? burstRpm : state.rpm;
      const shotCycleDurSim = 60 / Math.max(0.1, intervalRpm);
      const shotDt = shotCycleDurSim / state.timeScale;
      const shotAudioRpm = hasHyperburst ? burstRpm : state.rpm;
      const shotEffRpm = Math.max(0.1, shotAudioRpm * state.timeScale);

      const shotTime = state.nextShotTime;
      const gapReal = Number.isFinite(state.lastShotTime) ? (shotTime - state.lastShotTime) : Infinity;
      if (!Number.isFinite(gapReal) || gapReal >= 0.45) {
        state.shotStreak = 1;
      } else {
        state.shotStreak = (state.shotStreak || 0) + 1;
      }
      const shotAcousticRpm = computeAcousticRpm(
        gapReal,
        shotEffRpm,
        state.shotStreak,
        !isContinuous && !isBurstShot
      );
      const leadReal = Math.max(0, shotTime - now);
      const shotSimSec = state.simClockSec + leadReal * state.timeScale;
      const shotAmmoType = resolveAmmoType(weapon, state.ammoTypeId);
      const shotAmmoTypeId = shotAmmoType ? shotAmmoType.id : state.shotgunPayload;
      const suppMode = resolveSuppressorMode(weapon, state.suppressorMode, shotAmmoType);
      const shotAmmoMode = resolveAmmoMode(weapon, state.ammoMode, shotAmmoType);
      const ball = computeBallistics(weapon, shotAmmoMode, shotAmmoTypeId, state.rangeMeters);
      const shotIntegrity = state.wipeIntegrity;
      const shotWetMode = state.wipeWetMode;
      const shotWetFluid = state.wetFluid;
      const shotOxygen = state.canOxygen;
      const suppForShot = computeSuppressionMetrics(weapon, suppMode, shotIntegrity, shotWetMode, shotWetFluid, shotAmmoType);

      audio.updateRateFilter(shotAcousticRpm, shotTime);
      audio.triggerShot(shotTime, {
        weapon: weapon,
        suppressorMode: suppMode,
        wipeIntegrity: shotIntegrity,
        wipeWetMode: shotWetMode,
        wetFluid: shotWetFluid,
        canOxygen: shotOxygen,
        ammoMode: shotAmmoMode,
        ammoTypeId: shotAmmoTypeId,
        effectiveRpm: shotEffRpm,
        acousticRpm: shotAcousticRpm,
        timeScale: state.timeScale,
        isHyperburst: hasHyperburst,
        burstStep: stepNum,
        burstTotal: burstTotal,
        cycleDurReal: shotDt
      });

      visualizer.enqueueShot({
        time: shotTime,
        weaponId: weapon.id,
        suppressorMode: suppMode,
        wipeIntegrity: shotIntegrity,
        wipeWetMode: shotWetMode,
        wetFluid: shotWetFluid,
        canOxygen: shotOxygen,
        ammoMode: shotAmmoMode,
        ammoTypeId: shotAmmoTypeId,
        shotgunPayload: shotAmmoTypeId,
        rangeMeters: state.rangeMeters,
        rpm: shotAudioRpm,
        effectiveRpm: shotEffRpm,
        timeScale: state.timeScale,
        burstStep: stepNum,
        burstTotal: burstTotal,
        isHyperburst: hasHyperburst
      });

      if (suppMode !== 'none') {
        state.canOxygen = Math.max(0, state.canOxygen * 0.28);
        if (suppMode === 'baffles_wipes') {
          state.wipeIntegrity = erodeWipeIntegrity(state.wipeIntegrity, ball.isSupersonic, weapon, ball, suppForShot);
          if (state.wipeWetMode === 'wet') {
            state.wetFluid = depleteWetFluid(state.wetFluid, ball.isSupersonic);
          }
        }
        syncAllUi();
      }

      state.cycleEvents.push({
        startSimSec: shotSimSec,
        durSim: shotCycleDurSim,
        endSimSec: shotSimSec + shotCycleDurSim,
        burstStep: stepNum,
        burstTotal: burstTotal,
        isHyperburst: hasHyperburst,
        activeRpm: shotAudioRpm
      });
      while (state.cycleEvents.length > 24 || (state.cycleEvents.length > 1 && state.cycleEvents[0].endSimSec < state.simClockSec - 0.5)) {
        state.cycleEvents.shift();
      }

      state.lastShotSimSec = shotSimSec;
      state.cycleDurSim = shotCycleDurSim;
      state.nextReadySimSec = shotSimSec + shotCycleDurSim;
      state.lastShotTime = shotTime;
      state.nextShotTime = shotTime + shotDt;

      if (isBurstShot && state.burstRemaining <= 0) {
        state.isBurstMode = false;
      }
    }

    if (!isFiringActive()) {
      state.isBurstMode = false;
      stopScheduler();
    }
  }

  function startScheduler() {
    const ctx = audio.ensureStarted();
    if (!ctx) return;

    syncSimClock();
    if (state.schedulerTimerId === null) {
      const startLead = audio.consumeStartLeadSec();
      const cr = computeCycleReadiness(
        state.simClockSec,
        state.nextReadySimSec,
        state.timeScale,
        ctx.currentTime
      );
      state.nextShotTime = Math.max(cr.nextRealTime, ctx.currentTime + startLead);
      runScheduler();
      if (isFiringActive()) {
        state.schedulerTimerId = window.setInterval(runScheduler, SCHEDULER_INTERVAL_MS);
      }
    } else {
      runScheduler();
    }
    syncAllUi();
  }

  function stopScheduler() {
    if (state.schedulerTimerId !== null) {
      window.clearInterval(state.schedulerTimerId);
      state.schedulerTimerId = null;
    }
    audio.updateRateFilter(0);
    syncAllUi();
  }

  function stopAllFiring() {
    state.isHoldFiring = false;
    state.isAuto = false;
    state.isKeyFiring = false;
    state.isBurstMode = false;
    state.burstRemaining = 0;
    state.burstTotal = 0;
    state.burstIndex = 0;
    state.cycleEvents = state.cycleEvents.filter(function (ev) {
      return ev.startSimSec <= state.simClockSec;
    });
    visualizer.clearPending();
    stopScheduler();
  }

  function beginHoldFire(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    state.isBurstMode = false;
    state.burstRemaining = 0;
    state.burstTotal = 0;
    state.burstIndex = 0;
    state.isHoldFiring = true;
    startScheduler();
  }

  function endHoldFire() {
    if (!state.isHoldFiring) return;
    state.isHoldFiring = false;
    if (!isFiringActive()) stopScheduler();
    else syncAllUi();
  }

  btnFire.addEventListener('pointerdown', beginHoldFire);
  btnFire.addEventListener('pointerup', endHoldFire);
  btnFire.addEventListener('pointerleave', endHoldFire);
  btnFire.addEventListener('pointercancel', endHoldFire);
  btnFire.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch') return;
    if (typeof canvas.focus === 'function') canvas.focus();
    beginHoldFire(e);
  });
  canvas.addEventListener('pointerup', endHoldFire);
  canvas.addEventListener('pointerleave', endHoldFire);
  canvas.addEventListener('pointercancel', endHoldFire);
  window.addEventListener('pointerup', endHoldFire);

  btnSingle.addEventListener('click', function () {
    if (state.isAuto || state.isHoldFiring || state.isKeyFiring || state.burstRemaining > 0) return;
    const ctx = audio.ensureStarted();
    if (!ctx) return;
    syncSimClock();
    const cr = computeCycleReadiness(state.simClockSec, state.nextReadySimSec, state.timeScale, ctx.currentTime);
    if (cr.remReal > 0.004) return;
    state.isBurstMode = false;
    state.burstTotal = 0;
    state.burstIndex = 0;
    state.burstRemaining = 1;
    startScheduler();
  });

  btnBurst.addEventListener('click', function () {
    if (state.isAuto || state.isHoldFiring || state.isKeyFiring || state.burstRemaining > 0) return;
    const ctx = audio.ensureStarted();
    if (!ctx) return;
    syncSimClock();
    const cr = computeCycleReadiness(state.simClockSec, state.nextReadySimSec, state.timeScale, ctx.currentTime);
    if (cr.remReal > 0.004) return;
    const burstN = WEAPONS[state.weaponId].burstCount || 3;
    state.isBurstMode = true;
    state.burstTotal = burstN;
    state.burstIndex = 0;
    state.burstRemaining = burstN;
    startScheduler();
  });

  btnAuto.addEventListener('click', function () {
    state.isAuto = !state.isAuto;
    state.isBurstMode = false;
    state.burstRemaining = 0;
    state.burstTotal = 0;
    state.burstIndex = 0;
    if (state.isAuto) startScheduler();
    else if (!isFiringActive()) stopScheduler();
    else syncAllUi();
  });

  weaponSelect.addEventListener('change', function () {
    selectWeapon(weaponSelect.value);
  });

  rpmSlider.addEventListener('input', function () {
    setRpm(sliderToRpm(rpmSlider.value));
  });

  rpmInput.addEventListener('input', function () {
    const val = Number(rpmInput.value);
    if (Number.isFinite(val) && val >= MIN_RPM && val <= MAX_RPM) {
      setRpm(val);
    }
  });

  rpmInput.addEventListener('change', function () {
    setRpm(rpmInput.value);
  });

  timescaleGroup.addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-scale]');
    if (!btn) return;
    const sc = Number(btn.getAttribute('data-scale'));
    if (TIME_SCALES.indexOf(sc) < 0) return;
    syncSimClock();
    state.timeScale = sc;
    setRpm(state.rpm, true);
    syncAllUi();
  });

  suppModeGroup.addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-supp]');
    if (!btn || btn.disabled) return;
    const mode = btn.getAttribute('data-supp');
    if (SUPPRESSOR_MODES.indexOf(mode) < 0) return;
    const w = WEAPONS[state.weaponId];
    state.suppressorMode = resolveSuppressorMode(w, mode, resolveAmmoType(w, state.ammoTypeId));
    syncAllUi();
  });

  btnCutaway.addEventListener('click', function () {
    state.cutawayEnabled = !state.cutawayEnabled;
    syncAllUi();
  });

  btnSchlieren.addEventListener('click', function () {
    state.schlierenEnabled = !state.schlierenEnabled;
    syncAllUi();
  });

  if (wipeMediumGroup) {
    wipeMediumGroup.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-wet]');
      if (!btn || btn.disabled) return;
      const wm = btn.getAttribute('data-wet');
      if (WET_MODES.indexOf(wm) < 0) return;
      state.wipeWetMode = wm;
      syncAllUi();
    });
  }

  btnReplaceWipes.addEventListener('click', function () {
    state.wipeIntegrity = 100;
    if (state.wipeWetMode === 'wet') state.wetFluid = 100;
    syncAllUi();
  });

  if (btnRewet) {
    btnRewet.addEventListener('click', function () {
      state.wetFluid = 100;
      syncAllUi();
    });
  }

  ammoModeGroup.addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-ammo]');
    if (!btn || btn.disabled) return;
    const mode = btn.getAttribute('data-ammo');
    if (AMMO_MODES.indexOf(mode) < 0) return;
    const weapon = WEAPONS[state.weaponId];
    const activeAmmo = resolveAmmoType(weapon, state.ammoTypeId);
    const resolved = resolveAmmoMode(weapon, mode, activeAmmo);
    state.ammoMode = resolved;
    if (!isInherentlySubsonic(weapon, activeAmmo)) {
      state.preferredAmmoMode = resolved;
    }
    syncAllUi();
  });

  rangeScaleGroup.addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-range]');
    if (!btn) return;
    const rm = Number(btn.getAttribute('data-range'));
    if (RANGE_SCALES.indexOf(rm) < 0) return;
    state.rangeMeters = rm;
    syncAllUi();
  });

  if (ammoTypeGroup) {
    ammoTypeGroup.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-ammotype]');
      if (!btn || btn.disabled) return;
      const nextId = btn.getAttribute('data-ammotype');
      const weapon = WEAPONS[state.weaponId];
      const nextAmmo = resolveAmmoType(weapon, nextId);
      if (!nextAmmo || nextAmmo.id === state.ammoTypeId) return;
      if (state.suppressorMode === 'baffles_wipes' && isWipeIncompatibleAmmo(nextAmmo)) return;

      const prevAmmo = resolveAmmoType(weapon, state.ammoTypeId);
      const prevBall = computeBallistics(weapon, state.ammoMode, prevAmmo ? prevAmmo.id : null, state.rangeMeters);

      state.ammoTypeId = nextAmmo.id;
      if (weapon.isShotgun) state.shotgunPayload = nextAmmo.id;
      state.ammoMode = resolveAmmoMode(weapon, state.preferredAmmoMode, nextAmmo);
      const nextBall = computeBallistics(weapon, state.ammoMode, nextAmmo.id, state.rangeMeters);

      triggerRechamber(weapon, prevBall, nextBall);
      syncAllUi();
    });
  }

  btnMute.addEventListener('click', function () {
    const nextMute = !audio.muted;
    audio.setMuted(nextMute);
    btnMute.setAttribute('aria-pressed', nextMute ? 'true' : 'false');
    btnMute.textContent = nextMute ? 'Muted' : 'Mute';
    if (nextMute) btnMute.classList.add('text-[var(--error)]');
    else btnMute.classList.remove('text-[var(--error)]');
  });

  volSlider.addEventListener('input', function () {
    const pct = Math.min(100, Math.max(0, Math.round(Number(volSlider.value) || 0)));
    volReadout.textContent = pct + '%';
    audio.setVolume(pct / 100);
  });

  if (btnXrayToggle) {
    btnXrayToggle.addEventListener('click', function () {
      state.cutawayEnabled = !state.cutawayEnabled;
      syncAllUi();
    });
  }

  btnReset.addEventListener('click', function () {
    visualizer.resetStats();
    state.isBurstMode = false;
    state.burstRemaining = 0;
    state.burstTotal = 0;
    state.burstIndex = 0;
    state.cycleEvents.length = 0;
    state.lastShotTime = -Infinity;
    state.shotStreak = 0;
    state.lastShotSimSec = -Infinity;
    state.nextReadySimSec = -Infinity;
    state.wipeIntegrity = 100;
    state.wetFluid = 100;
    state.canOxygen = 1.0;
    syncAllUi();
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', function (e) {
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat || state.isKeyFiring) return;
      state.isBurstMode = false;
      state.burstRemaining = 0;
      state.burstTotal = 0;
      state.burstIndex = 0;
      state.isKeyFiring = true;
      startScheduler();
    } else if (!e.repeat && (e.key === 's' || e.key === 'S')) {
      syncSimClock();
      const idx = TIME_SCALES.indexOf(state.timeScale);
      const nextIdx = e.shiftKey
        ? (idx - 1 + TIME_SCALES.length) % TIME_SCALES.length
        : (idx + 1) % TIME_SCALES.length;
      state.timeScale = TIME_SCALES[nextIdx];
      setRpm(state.rpm, true);
      syncAllUi();
    } else if (!e.repeat && (e.key === 'x' || e.key === 'X')) {
      state.cutawayEnabled = !state.cutawayEnabled;
      syncAllUi();
    } else if (!e.repeat && (e.key === 'g' || e.key === 'G')) {
      state.schlierenEnabled = !state.schlierenEnabled;
      syncAllUi();
    }
  });

  window.addEventListener('keyup', function (e) {
    if (e.code !== 'Space' || !state.isKeyFiring) return;
    state.isKeyFiring = false;
    if (!isFiringActive()) stopScheduler();
    else syncAllUi();
  });

  window.addEventListener('blur', stopAllFiring);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopAllFiring();
  });

  function handleThemeChange() {
    visualizer.refreshTheme();
    xrayRenderer.refreshTheme();
  }
  window.addEventListener('themechange', handleThemeChange);
  if (typeof MutationObserver === 'function') {
    const observer = new MutationObserver(handleThemeChange);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style']
    });
  }

  // Initialize state & render loop
  selectWeapon('m4a1');

  function tick(nowMs) {
    syncSimClock();
    visualizer.step(nowMs);
    xrayRenderer.draw(xrayCycleReadout);
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);

  if (typeof exposeForTest === 'function') {
    exposeForTest({
      WEAPONS, WEAPON_GROUPS, TIME_SCALES, RANGE_SCALES, SUPPRESSOR_MODES,
      LIMITER_CEILING, DRIVE_HEADROOM, LIMITER_CURVE_SIZE,
      getThemePalette, buildSoftLimiterCurve, isWipeIncompatibleAmmo, resolveSuppressorMode, isInherentlySubsonic, resolveAmmoType, resolveAmmoMode,
      BULLET_PROFILE_WEAR, computeWipeWearPerShot, erodeWipeIntegrity,
      computeSuppressionMetrics, computeBallistics, computeRateScaling, computeAcousticRpm, computeShotAudioParams,
      computeCycleReadiness, computeBurstStepRpm, resolveActiveCycle, computeFloatingCarriageFrac,
      ActionXrayRenderer, BallisticsVisualizer, BallisticsAudioEngine,
      state, audio, visualizer, xrayRenderer,
      syncSimClock, getSimStateSnapshot, selectWeapon, stopAllFiring, setRpm, syncAllUi
    });
  }
}
