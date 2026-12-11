use wasm_bindgen::prelude::*;

pub const DEFAULT_GRID_W: usize = 192;
pub const DEFAULT_GRID_H: usize = 88;
pub const OPEN_PAD: usize = 20;

pub const MAX_GAS_PARTICLES: usize = 256;
pub const GAS_STRIDE: usize = 10;
// Gas particle public layout: [x, y, r, heat, alpha, life, kind, vx, vy, pad]
// kind: 0 = propellant, 1 = precursor, 2 = black powder smoke, 3 = wet steam

pub const MAX_BLAST_WAVES: usize = 32;
pub const BLAST_STRIDE: usize = 6;
// Blast wave public layout: [x, y, r, intensity, life, max_radius]

pub const MAX_MUZZLE_JETS: usize = 16;
pub const JET_STRIDE: usize = 7;
// Muzzle jet public layout: [x, y, strength, rot, life, has_brake, max_life]

#[wasm_bindgen]
pub struct FluidSim {
    view_w: usize,
    view_h: usize,
    pad: usize,
    gw: usize,
    gh: usize,
    canvas_w: f32,
    canvas_h: f32,
    enclosed_box: bool,
    active: bool,
    active_energy: f32,
    rng_state: u64,

    // Padded Eulerian velocity, pressure, vorticity fields (gw * gh)
    u: Vec<f32>,
    v: Vec<f32>,
    u_tmp: Vec<f32>,
    v_tmp: Vec<f32>,
    div: Vec<f32>,
    p_incomp: Vec<f32>,
    curl: Vec<f32>,

    // Scalar fields (smoke density, steam vapor, temperature)
    smoke: Vec<f32>,
    smoke_tmp: Vec<f32>,
    steam: Vec<f32>,
    steam_tmp: Vec<f32>,
    temp: Vec<f32>,
    temp_tmp: Vec<f32>,

    // 2D Acoustic Wave Equation fields (Mach shockwaves & Schlieren refractive fronts)
    p_wave: Vec<f32>,
    p_wave_prev: Vec<f32>,
    p_wave_next: Vec<f32>,

    // Visible-viewport rasterized RGBA output buffer (view_w * view_h * 4)
    rgba: Vec<u8>,

    // Flat linear-memory Lagrangian buffers shared directly with JS
    gas_particles: Vec<f32>,
    gas_meta: Vec<f32>, // [grow, max_life, drag_rate] per particle
    gas_len: usize,

    blast_waves: Vec<f32>,
    blast_speeds: Vec<f32>,
    blast_len: usize,

    muzzle_jets: Vec<f32>,
    jet_len: usize,
}

impl Default for FluidSim {
    fn default() -> Self {
        Self::new(DEFAULT_GRID_W as u32, DEFAULT_GRID_H as u32)
    }
}

impl FluidSim {
    #[inline]
    fn rand_f32(&mut self) -> f32 {
        let mut x = self.rng_state;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        if x == 0 {
            x = 0x9e37_79b9_7f4a_7c15;
        }
        self.rng_state = x;
        ((x >> 40) as f32) * (1.0 / 16_777_216.0)
    }

    #[inline]
    fn to_grid_x(&self, px: f32) -> f32 {
        (self.pad as f32) + (px / self.canvas_w) * ((self.view_w - 1) as f32)
    }

    #[inline]
    fn to_grid_y(&self, py: f32) -> f32 {
        (self.pad as f32) + (py / self.canvas_h) * ((self.view_h - 1) as f32)
    }

    #[inline]
    fn cell_px(&self) -> f32 {
        let dx = self.canvas_w / (self.view_w as f32);
        let dy = self.canvas_h / (self.view_h as f32);
        0.5 * (dx + dy)
    }

    #[inline]
    #[allow(clippy::too_many_arguments)]
    fn sample_bilinear_clamped(
        field: &[f32],
        gw: usize,
        x_min: f32,
        x_max: f32,
        y_min: f32,
        y_max: f32,
        fx: f32,
        fy: f32,
    ) -> f32 {
        let x = fx.clamp(x_min, x_max);
        let y = fy.clamp(y_min, y_max);
        let x0 = x.floor() as usize;
        let y0 = y.floor() as usize;
        let x1 = (x0 + 1).min(x_max as usize);
        let y1 = (y0 + 1).min(y_max as usize);
        let sx = x - (x0 as f32);
        let sy = y - (y0 as f32);
        let row0 = y0 * gw;
        let row1 = y1 * gw;
        let a = field[row0 + x0] * (1.0 - sx) + field[row0 + x1] * sx;
        let b = field[row1 + x0] * (1.0 - sx) + field[row1 + x1] * sx;
        a * (1.0 - sy) + b * sy
    }

    #[inline]
    fn sample_bilinear_open(field: &[f32], gw: usize, gh: usize, fx: f32, fy: f32) -> f32 {
        if fx < 0.5 || fx > ((gw - 1) as f32) - 0.5 || fy < 0.5 || fy > ((gh - 1) as f32) - 0.5 {
            return 0.0;
        }
        Self::sample_bilinear_clamped(
            field,
            gw,
            0.0,
            (gw - 1) as f32,
            0.0,
            (gh - 1) as f32,
            fx,
            fy,
        )
    }

    fn clear_exterior_padding(&mut self) {
        let x0 = self.pad;
        let x1 = self.pad + self.view_w - 1;
        let y0 = self.pad;
        let y1 = self.pad + self.view_h - 1;
        let gw = self.gw;
        let gh = self.gh;
        for y in 0..gh {
            let row = y * gw;
            for x in 0..gw {
                if x < x0 || x > x1 || y < y0 || y > y1 {
                    let i = row + x;
                    self.u[i] = 0.0;
                    self.v[i] = 0.0;
                    self.p_incomp[i] = 0.0;
                    self.smoke[i] = 0.0;
                    self.steam[i] = 0.0;
                    self.temp[i] = 0.0;
                    self.p_wave[i] = 0.0;
                    self.p_wave_prev[i] = 0.0;
                }
            }
        }
    }

    fn apply_box_wall_velocities(u: &mut [f32], v: &mut [f32], gw: usize, x0: usize, x1: usize, y0: usize, y1: usize) {
        for x in x0..=x1 {
            u[y0 * gw + x] *= 0.90;
            u[y1 * gw + x] *= 0.90;
            v[y0 * gw + x] = 0.0;
            v[y1 * gw + x] = 0.0;
        }
        for y in y0..=y1 {
            let row = y * gw;
            u[row + x0] = 0.0;
            u[row + x1] = 0.0;
            v[row + x0] *= 0.90;
            v[row + x1] *= 0.90;
        }
    }

    fn apply_open_outflow_velocities(u: &mut [f32], v: &mut [f32], gw: usize, gh: usize) {
        for x in 0..gw {
            v[x] = v[gw + x].min(0.0);
            v[(gh - 1) * gw + x] = v[(gh - 2) * gw + x].max(0.0);
            u[x] = u[gw + x];
            u[(gh - 1) * gw + x] = u[(gh - 2) * gw + x];
        }
        for y in 0..gh {
            let l = y * gw;
            let r = l + gw - 1;
            u[l] = u[l + 1].min(0.0);
            u[r] = u[r - 1].max(0.0);
            v[l] = v[l + 1];
            v[r] = v[r - 1];
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn splat_grid(
        &mut self,
        px: f32,
        py: f32,
        radius_cells: f32,
        vx_cells: f32,
        vy_cells: f32,
        smoke_amt: f32,
        steam_amt: f32,
        temp_amt: f32,
        wave_amt: f32,
    ) {
        let gx = self.to_grid_x(px);
        let gy = self.to_grid_y(py);
        let r = radius_cells.clamp(0.8, 10.0);
        let r_ceil = r.ceil() as isize;
        let cx = gx.round() as isize;
        let cy = gy.round() as isize;
        let inv_r2 = 1.0 / (r * r);

        let (min_x, max_x, min_y, max_y) = if self.enclosed_box {
            (
                (self.pad + 1) as isize,
                (self.pad + self.view_w - 2) as isize,
                (self.pad + 1) as isize,
                (self.pad + self.view_h - 2) as isize,
            )
        } else {
            (1_isize, (self.gw - 2) as isize, 1_isize, (self.gh - 2) as isize)
        };

        for dy in -r_ceil..=r_ceil {
            let iy = cy + dy;
            if iy < min_y || iy > max_y {
                continue;
            }
            for dx in -r_ceil..=r_ceil {
                let ix = cx + dx;
                if ix < min_x || ix > max_x {
                    continue;
                }
                let fx = (ix as f32) - gx;
                let fy = (iy as f32) - gy;
                let d2 = (fx * fx + fy * fy) * inv_r2;
                if d2 > 1.35 {
                    continue;
                }
                let w = (-d2 * 2.2).exp();
                let idx = (iy as usize) * self.gw + (ix as usize);
                self.u[idx] = (self.u[idx] + vx_cells * w).clamp(-220.0, 220.0);
                self.v[idx] = (self.v[idx] + vy_cells * w).clamp(-220.0, 220.0);
                if smoke_amt > 0.0 {
                    self.smoke[idx] = (self.smoke[idx] + smoke_amt * w).min(2.5);
                }
                if steam_amt > 0.0 {
                    self.steam[idx] = (self.steam[idx] + steam_amt * w).min(2.5);
                }
                if temp_amt > 0.0 {
                    self.temp[idx] = (self.temp[idx] + temp_amt * w).min(2.5);
                }
                if wave_amt != 0.0 {
                    self.p_wave[idx] = (self.p_wave[idx] + wave_amt * w).clamp(-2.5, 2.5);
                    self.p_wave_prev[idx] =
                        (self.p_wave_prev[idx] + wave_amt * w * 0.65).clamp(-2.5, 2.5);
                }
            }
        }
        self.active = true;
    }

    #[allow(clippy::too_many_arguments)]
    fn push_gas_particle(
        &mut self,
        x: f32,
        y: f32,
        vx: f32,
        vy: f32,
        r: f32,
        grow: f32,
        heat: f32,
        alpha: f32,
        kind: f32,
        life: f32,
        max_life: f32,
        drag_rate: f32,
    ) {
        if self.gas_len >= MAX_GAS_PARTICLES {
            self.gas_particles.copy_within(GAS_STRIDE.., 0);
            self.gas_meta.copy_within(3.., 0);
            self.gas_len = MAX_GAS_PARTICLES - 1;
        }
        let base = self.gas_len * GAS_STRIDE;
        self.gas_particles[base] = x;
        self.gas_particles[base + 1] = y;
        self.gas_particles[base + 2] = r;
        self.gas_particles[base + 3] = heat;
        self.gas_particles[base + 4] = alpha;
        self.gas_particles[base + 5] = life;
        self.gas_particles[base + 6] = kind;
        self.gas_particles[base + 7] = vx;
        self.gas_particles[base + 8] = vy;
        self.gas_particles[base + 9] = 0.0;

        let mb = self.gas_len * 3;
        self.gas_meta[mb] = grow;
        self.gas_meta[mb + 1] = max_life.max(0.002);
        self.gas_meta[mb + 2] = drag_rate.max(0.1);
        self.gas_len += 1;
        self.active = true;
    }

    #[allow(clippy::too_many_arguments)]
    fn push_blast_wave(
        &mut self,
        x: f32,
        y: f32,
        r: f32,
        speed: f32,
        max_radius: f32,
        intensity: f32,
        life: f32,
    ) {
        if self.blast_len >= MAX_BLAST_WAVES {
            self.blast_waves.copy_within(BLAST_STRIDE.., 0);
            self.blast_speeds.copy_within(1.., 0);
            self.blast_len = MAX_BLAST_WAVES - 1;
        }
        let base = self.blast_len * BLAST_STRIDE;
        self.blast_waves[base] = x;
        self.blast_waves[base + 1] = y;
        self.blast_waves[base + 2] = r;
        self.blast_waves[base + 3] = intensity;
        self.blast_waves[base + 4] = life;
        self.blast_waves[base + 5] = max_radius;
        self.blast_speeds[self.blast_len] = speed;
        self.blast_len += 1;
        self.active = true;
    }

    #[allow(clippy::too_many_arguments)]
    fn push_muzzle_jet(
        &mut self,
        x: f32,
        y: f32,
        strength: f32,
        rot: f32,
        life: f32,
        has_brake: bool,
        max_life: f32,
    ) {
        if self.jet_len >= MAX_MUZZLE_JETS {
            self.muzzle_jets.copy_within(JET_STRIDE.., 0);
            self.jet_len = MAX_MUZZLE_JETS - 1;
        }
        let base = self.jet_len * JET_STRIDE;
        self.muzzle_jets[base] = x;
        self.muzzle_jets[base + 1] = y;
        self.muzzle_jets[base + 2] = strength;
        self.muzzle_jets[base + 3] = rot;
        self.muzzle_jets[base + 4] = life;
        self.muzzle_jets[base + 5] = if has_brake { 1.0 } else { 0.0 };
        self.muzzle_jets[base + 6] = max_life.max(0.002);
        self.jet_len += 1;
        self.active = true;
    }

    fn step_acoustic_wave(&mut self, sim_dt: f32, time_scale: f32, c_visual: f32) {
        let cell_px = self.cell_px().max(1.0);
        let ts = time_scale.clamp(0.002, 1.0);
        let visual_cfl_budget = if ts >= 0.25 { 3.2 } else { 4.0 };
        let advance_cells = ((c_visual * sim_dt) / cell_px).clamp(0.0, visual_cfl_budget);
        if advance_cells <= 0.0005 {
            return;
        }
        let substeps = ((advance_cells / 0.46).ceil() as usize).clamp(1, 8);
        let c_step = (advance_cells / (substeps as f32)).min(0.48);
        let c2 = c_step * c_step;
        let gw = self.gw;
        let gh = self.gh;
        let interior_damp = 0.9965_f32;

        if self.enclosed_box {
            // Rigid enclosure walls with Neumann reflection (dp/dn = 0) at box perimeter
            let x0 = self.pad;
            let x1 = self.pad + self.view_w - 1;
            let y0 = self.pad;
            let y1 = self.pad + self.view_h - 1;
            for _ in 0..substeps {
                for y in y0..=y1 {
                    let ym = if y == y0 { y0 } else { y - 1 };
                    let yp = if y == y1 { y1 } else { y + 1 };
                    let row = y * gw;
                    let row_m = ym * gw;
                    let row_p = yp * gw;
                    let on_y_wall = y == y0 || y == y1;
                    for x in x0..=x1 {
                        let xm = if x == x0 { x0 } else { x - 1 };
                        let xp = if x == x1 { x1 } else { x + 1 };
                        let i = row + x;
                        let lap = (4.0
                            * (self.p_wave[row + xm]
                                + self.p_wave[row + xp]
                                + self.p_wave[row_m + x]
                                + self.p_wave[row_p + x])
                            + (self.p_wave[row_m + xm]
                                + self.p_wave[row_m + xp]
                                + self.p_wave[row_p + xm]
                                + self.p_wave[row_p + xp])
                            - 20.0 * self.p_wave[i])
                            * (1.0 / 6.0);
                        let wall_damp = if on_y_wall || x == x0 || x == x1 {
                            0.935
                        } else {
                            interior_damp
                        };
                        let val =
                            (2.0 * self.p_wave[i] - self.p_wave_prev[i] + c2 * lap) * wall_damp;
                        self.p_wave_next[i] = val.clamp(-2.5, 2.5);
                    }
                }
                std::mem::swap(&mut self.p_wave_prev, &mut self.p_wave);
                std::mem::swap(&mut self.p_wave, &mut self.p_wave_next);
            }
        } else {
            // Open outdoor field: wave travels across full padded domain + Mur 1st-order radiating ABC + exterior sponge
            let c_mur = (c_step - 1.0) / (c_step + 1.0);
            let sponge_cells = self.pad.min(12);
            for _ in 0..substeps {
                for y in 1..(gh - 1) {
                    let edge_y = y.min(gh - 1 - y);
                    let row = y * gw;
                    let row_m = (y - 1) * gw;
                    let row_p = (y + 1) * gw;
                    for x in 1..(gw - 1) {
                        let i = row + x;
                        let edge_d = edge_y.min(x.min(gw - 1 - x));
                        let lap = (4.0
                            * (self.p_wave[i - 1]
                                + self.p_wave[i + 1]
                                + self.p_wave[row_m + x]
                                + self.p_wave[row_p + x])
                            + (self.p_wave[row_m + x - 1]
                                + self.p_wave[row_m + x + 1]
                                + self.p_wave[row_p + x - 1]
                                + self.p_wave[row_p + x + 1])
                            - 20.0 * self.p_wave[i])
                            * (1.0 / 6.0);

                        let sponge = if edge_d < sponge_cells {
                            0.68 + 0.3165 * ((edge_d as f32) / (sponge_cells as f32))
                        } else {
                            interior_damp
                        };
                        let val =
                            (2.0 * self.p_wave[i] - self.p_wave_prev[i] + c2 * lap) * sponge;
                        self.p_wave_next[i] = val.clamp(-2.5, 2.5);
                    }
                }
                // Mur 1st-order radiation boundary on padded outer perimeter (zero reflection back into visible viewport)
                for x in 1..(gw - 1) {
                    let top_in = gw + x;
                    let bot_in = (gh - 2) * gw + x;
                    let bot = (gh - 1) * gw + x;
                    self.p_wave_next[x] = (self.p_wave[top_in]
                        + c_mur * (self.p_wave_next[top_in] - self.p_wave[x]))
                        .clamp(-2.5, 2.5);
                    self.p_wave_next[bot] = (self.p_wave[bot_in]
                        + c_mur * (self.p_wave_next[bot_in] - self.p_wave[bot]))
                        .clamp(-2.5, 2.5);
                }
                for y in 0..gh {
                    let l = y * gw;
                    let r = l + gw - 1;
                    self.p_wave_next[l] = (self.p_wave[l + 1]
                        + c_mur * (self.p_wave_next[l + 1] - self.p_wave[l]))
                        .clamp(-2.5, 2.5);
                    self.p_wave_next[r] = (self.p_wave[r - 1]
                        + c_mur * (self.p_wave_next[r - 1] - self.p_wave[r]))
                        .clamp(-2.5, 2.5);
                }
                std::mem::swap(&mut self.p_wave_prev, &mut self.p_wave);
                std::mem::swap(&mut self.p_wave, &mut self.p_wave_next);
            }
        }
    }

    fn step_navier_stokes(&mut self, fluid_dt: f32) {
        if fluid_dt <= 1e-6 {
            return;
        }
        let gw = self.gw;
        let gh = self.gh;
        let vel_drag = (-1.18 * fluid_dt).exp();

        let (x0, x1, y0, y1) = if self.enclosed_box {
            (
                self.pad,
                self.pad + self.view_w - 1,
                self.pad,
                self.pad + self.view_h - 1,
            )
        } else {
            (0, gw - 1, 0, gh - 1)
        };

        // 1. Thermal buoyancy & gentle drag
        for y in y0..=y1 {
            let row = y * gw;
            for x in x0..=x1 {
                let i = row + x;
                let buoy = (self.temp[i] * 46.0 + self.steam[i] * 22.0) * fluid_dt;
                self.u[i] = (self.u[i] * vel_drag).clamp(-220.0, 220.0);
                self.v[i] = ((self.v[i] - buoy) * vel_drag).clamp(-220.0, 220.0);
            }
        }

        // 2. Vorticity confinement (rolls expanding muzzle jets into vortex rings)
        for y in (y0 + 1)..y1 {
            let row = y * gw;
            for x in (x0 + 1)..x1 {
                let i = row + x;
                let dw =
                    ((self.v[i + 1] - self.v[i - 1]) - (self.u[i + gw] - self.u[i - gw])) * 0.5;
                self.curl[i] = dw;
            }
        }
        let vort_eps = 7.2 * fluid_dt;
        for y in (y0 + 2)..(y1 - 1) {
            let row = y * gw;
            for x in (x0 + 2)..(x1 - 1) {
                let i = row + x;
                let gx = (self.curl[i + 1].abs() - self.curl[i - 1].abs()) * 0.5;
                let gy = (self.curl[i + gw].abs() - self.curl[i - gw].abs()) * 0.5;
                let mag = (gx * gx + gy * gy).sqrt() + 1e-5;
                let nx = gx / mag;
                let ny = gy / mag;
                let w = self.curl[i];
                self.u[i] = (self.u[i] + ny * w * vort_eps).clamp(-220.0, 220.0);
                self.v[i] = (self.v[i] - nx * w * vort_eps).clamp(-220.0, 220.0);
            }
        }

        if self.enclosed_box {
            Self::apply_box_wall_velocities(&mut self.u, &mut self.v, gw, x0, x1, y0, y1);
        } else {
            Self::apply_open_outflow_velocities(&mut self.u, &mut self.v, gw, gh);
        }

        // 3. Divergence-free projection
        if self.enclosed_box {
            // Rigid wall box: Neumann dp/dn = 0 pressure at box perimeter so ceiling/walls deflect plumes
            for y in y0..=y1 {
                let ym = if y == y0 { y0 } else { y - 1 };
                let yp = if y == y1 { y1 } else { y + 1 };
                let row = y * gw;
                for x in x0..=x1 {
                    let xm = if x == x0 { x0 } else { x - 1 };
                    let xp = if x == x1 { x1 } else { x + 1 };
                    let i = row + x;
                    self.div[i] = -0.5
                        * ((self.u[row + xp] - self.u[row + xm])
                            + (self.v[yp * gw + x] - self.v[ym * gw + x]));
                    self.p_incomp[i] = 0.0;
                }
            }
            for _ in 0..8 {
                for parity in 0..2 {
                    for y in y0..=y1 {
                        let ym = if y == y0 { y0 } else { y - 1 };
                        let yp = if y == y1 { y1 } else { y + 1 };
                        let row = y * gw;
                        let start_x = x0 + ((y + x0 + parity) & 1);
                        let mut x = start_x;
                        while x <= x1 {
                            let xm = if x == x0 { x0 } else { x - 1 };
                            let xp = if x == x1 { x1 } else { x + 1 };
                            let i = row + x;
                            self.p_incomp[i] = (self.div[i]
                                + self.p_incomp[row + xm]
                                + self.p_incomp[row + xp]
                                + self.p_incomp[ym * gw + x]
                                + self.p_incomp[yp * gw + x])
                                * 0.25;
                            x += 2;
                        }
                    }
                }
            }
            for y in (y0 + 1)..y1 {
                let row = y * gw;
                for x in (x0 + 1)..x1 {
                    let i = row + x;
                    self.u[i] = (self.u[i]
                        - 0.5 * (self.p_incomp[i + 1] - self.p_incomp[i - 1]))
                        .clamp(-220.0, 220.0);
                    self.v[i] = (self.v[i]
                        - 0.5 * (self.p_incomp[i + gw] - self.p_incomp[i - gw]))
                        .clamp(-220.0, 220.0);
                }
            }
            Self::apply_box_wall_velocities(&mut self.u, &mut self.v, gw, x0, x1, y0, y1);
        } else {
            // Open field: Dirichlet ambient atmospheric pressure (p = 0) at outer padded edges
            for y in 1..(gh - 1) {
                let row = y * gw;
                for x in 1..(gw - 1) {
                    let i = row + x;
                    self.div[i] = -0.5
                        * ((self.u[i + 1] - self.u[i - 1]) + (self.v[i + gw] - self.v[i - gw]));
                    self.p_incomp[i] = 0.0;
                }
            }
            for _ in 0..8 {
                for parity in 0..2 {
                    for y in 1..(gh - 1) {
                        let row = y * gw;
                        let start_x = 1 + ((y + parity) & 1);
                        let mut x = start_x;
                        while x < gw - 1 {
                            let i = row + x;
                            self.p_incomp[i] = (self.div[i]
                                + self.p_incomp[i - 1]
                                + self.p_incomp[i + 1]
                                + self.p_incomp[i - gw]
                                + self.p_incomp[i + gw])
                                * 0.25;
                            x += 2;
                        }
                    }
                }
            }
            for y in 1..(gh - 1) {
                let row = y * gw;
                for x in 1..(gw - 1) {
                    let i = row + x;
                    self.u[i] = (self.u[i]
                        - 0.5 * (self.p_incomp[i + 1] - self.p_incomp[i - 1]))
                        .clamp(-220.0, 220.0);
                    self.v[i] = (self.v[i]
                        - 0.5 * (self.p_incomp[i + gw] - self.p_incomp[i - gw]))
                        .clamp(-220.0, 220.0);
                }
            }
            Self::apply_open_outflow_velocities(&mut self.u, &mut self.v, gw, gh);
        }

        // 4. Semi-Lagrangian bilinear advection of velocity and scalars
        let smoke_decay = (-1.15 * fluid_dt).exp();
        let steam_decay = (-1.55 * fluid_dt).exp();
        let temp_decay = (-3.40 * fluid_dt).exp();

        if self.enclosed_box {
            let fx_min = x0 as f32;
            let fx_max = x1 as f32;
            let fy_min = y0 as f32;
            let fy_max = y1 as f32;
            for y in y0..=y1 {
                let row = y * gw;
                for x in x0..=x1 {
                    let i = row + x;
                    let bx = (x as f32) - self.u[i] * fluid_dt;
                    let by = (y as f32) - self.v[i] * fluid_dt;
                    self.u_tmp[i] = Self::sample_bilinear_clamped(
                        &self.u, gw, fx_min, fx_max, fy_min, fy_max, bx, by,
                    )
                    .clamp(-220.0, 220.0);
                    self.v_tmp[i] = Self::sample_bilinear_clamped(
                        &self.v, gw, fx_min, fx_max, fy_min, fy_max, bx, by,
                    )
                    .clamp(-220.0, 220.0);
                    self.smoke_tmp[i] = (Self::sample_bilinear_clamped(
                        &self.smoke, gw, fx_min, fx_max, fy_min, fy_max, bx, by,
                    ) * smoke_decay)
                        .clamp(0.0, 2.5);
                    self.steam_tmp[i] = (Self::sample_bilinear_clamped(
                        &self.steam, gw, fx_min, fx_max, fy_min, fy_max, bx, by,
                    ) * steam_decay)
                        .clamp(0.0, 2.5);
                    self.temp_tmp[i] = (Self::sample_bilinear_clamped(
                        &self.temp, gw, fx_min, fx_max, fy_min, fy_max, bx, by,
                    ) * temp_decay)
                        .clamp(0.0, 2.5);
                }
            }
            Self::apply_box_wall_velocities(&mut self.u_tmp, &mut self.v_tmp, gw, x0, x1, y0, y1);
        } else {
            // Open field: no attenuation anywhere inside the visible viewport; only outer 6 cells of unseen padding fade cleanly
            let pad_sponge = self.pad.min(6);
            for y in 1..(gh - 1) {
                let edge_y = y.min(gh - 1 - y);
                let row = y * gw;
                for x in 1..(gw - 1) {
                    let i = row + x;
                    let edge_d = edge_y.min(x.min(gw - 1 - x));
                    let outer_atten = if edge_d < pad_sponge {
                        0.72 + 0.28 * ((edge_d as f32) / (pad_sponge as f32))
                    } else {
                        1.0
                    };

                    let bx = (x as f32) - self.u[i] * fluid_dt;
                    let by = (y as f32) - self.v[i] * fluid_dt;

                    self.u_tmp[i] = (Self::sample_bilinear_open(&self.u, gw, gh, bx, by)
                        * outer_atten)
                        .clamp(-220.0, 220.0);
                    self.v_tmp[i] = (Self::sample_bilinear_open(&self.v, gw, gh, bx, by)
                        * outer_atten)
                        .clamp(-220.0, 220.0);
                    self.smoke_tmp[i] = (Self::sample_bilinear_open(&self.smoke, gw, gh, bx, by)
                        * smoke_decay
                        * outer_atten)
                        .clamp(0.0, 2.5);
                    self.steam_tmp[i] = (Self::sample_bilinear_open(&self.steam, gw, gh, bx, by)
                        * steam_decay
                        * outer_atten)
                        .clamp(0.0, 2.5);
                    self.temp_tmp[i] = (Self::sample_bilinear_open(&self.temp, gw, gh, bx, by)
                        * temp_decay
                        * outer_atten)
                        .clamp(0.0, 2.5);
                }
            }
            Self::apply_open_outflow_velocities(&mut self.u_tmp, &mut self.v_tmp, gw, gh);
            for x in 0..gw {
                let bot = (gh - 1) * gw + x;
                self.smoke_tmp[x] = 0.0;
                self.smoke_tmp[bot] = 0.0;
                self.steam_tmp[x] = 0.0;
                self.steam_tmp[bot] = 0.0;
                self.temp_tmp[x] = 0.0;
                self.temp_tmp[bot] = 0.0;
            }
            for y in 0..gh {
                let l = y * gw;
                let r = l + gw - 1;
                self.smoke_tmp[l] = 0.0;
                self.smoke_tmp[r] = 0.0;
                self.steam_tmp[l] = 0.0;
                self.steam_tmp[r] = 0.0;
                self.temp_tmp[l] = 0.0;
                self.temp_tmp[r] = 0.0;
            }
        }

        std::mem::swap(&mut self.u, &mut self.u_tmp);
        std::mem::swap(&mut self.v, &mut self.v_tmp);
        std::mem::swap(&mut self.smoke, &mut self.smoke_tmp);
        std::mem::swap(&mut self.steam, &mut self.steam_tmp);
        std::mem::swap(&mut self.temp, &mut self.temp_tmp);
    }

    fn step_particles(&mut self, sim_dt: f32, time_scale: f32) {
        let ts = time_scale.clamp(0.002, 1.0);
        let ts_boost = 1.0 / ts.powf(0.75);
        let cell_to_px_x = self.canvas_w / ((self.view_w - 1) as f32);
        let cell_to_px_y = self.canvas_h / ((self.view_h - 1) as f32);

        // Blast waves
        let mut bw_write = 0usize;
        for i in 0..self.blast_len {
            let b = i * BLAST_STRIDE;
            let speed = self.blast_speeds[i];
            let max_r = self.blast_waves[b + 5].max(1.0);
            let next_r = self.blast_waves[b + 2] + speed * sim_dt;
            let life = (1.0 - next_r / max_r).max(0.0);
            if life > 0.0 {
                let dst = bw_write * BLAST_STRIDE;
                self.blast_waves[dst] = self.blast_waves[b];
                self.blast_waves[dst + 1] = self.blast_waves[b + 1];
                self.blast_waves[dst + 2] = next_r;
                self.blast_waves[dst + 3] = self.blast_waves[b + 3];
                self.blast_waves[dst + 4] = life;
                self.blast_waves[dst + 5] = max_r;
                self.blast_speeds[bw_write] = speed;
                bw_write += 1;
            }
        }
        self.blast_len = bw_write;

        // Muzzle jets (shock diamonds)
        let mut jet_write = 0usize;
        for i in 0..self.jet_len {
            let b = i * JET_STRIDE;
            let max_life = self.muzzle_jets[b + 6].max(0.002);
            let life = self.muzzle_jets[b + 4] - sim_dt / max_life;
            if life > 0.0 {
                let dst = jet_write * JET_STRIDE;
                self.muzzle_jets[dst] = self.muzzle_jets[b];
                self.muzzle_jets[dst + 1] = self.muzzle_jets[b + 1];
                self.muzzle_jets[dst + 2] = self.muzzle_jets[b + 2];
                self.muzzle_jets[dst + 3] = self.muzzle_jets[b + 3];
                self.muzzle_jets[dst + 4] = life;
                self.muzzle_jets[dst + 5] = self.muzzle_jets[b + 5];
                self.muzzle_jets[dst + 6] = max_life;
                jet_write += 1;
            }
        }
        self.jet_len = jet_write;

        // Gas/smoke/steam particles coupled with live Eulerian fluid velocity (u, v)
        let fx_min = 0.0_f32;
        let fx_max = (self.gw - 1) as f32;
        let fy_min = 0.0_f32;
        let fy_max = (self.gh - 1) as f32;
        let mut gp_write = 0usize;
        for i in 0..self.gas_len {
            let b = i * GAS_STRIDE;
            let mb = i * 3;
            let grow = self.gas_meta[mb];
            let max_life = self.gas_meta[mb + 1];
            let drag = self.gas_meta[mb + 2];

            let mut x = self.gas_particles[b];
            let mut y = self.gas_particles[b + 1];
            let r = (self.gas_particles[b + 2] + grow * sim_dt).max(0.2);
            let mut heat = self.gas_particles[b + 3];
            let alpha = self.gas_particles[b + 4];
            let life = self.gas_particles[b + 5] - sim_dt / max_life;
            let kind = self.gas_particles[b + 6];
            let mut vx = self.gas_particles[b + 7];
            let mut vy = self.gas_particles[b + 8];

            if life > 0.0 {
                let gx = self.to_grid_x(x);
                let gy = self.to_grid_y(y);
                let fu_px = Self::sample_bilinear_clamped(
                    &self.u, self.gw, fx_min, fx_max, fy_min, fy_max, gx, gy,
                ) * cell_to_px_x;
                let fv_px = Self::sample_bilinear_clamped(
                    &self.v, self.gw, fx_min, fx_max, fy_min, fy_max, gx, gy,
                ) * cell_to_px_y;

                x += (vx + fu_px * 0.28 * ts_boost) * sim_dt;
                y += (vy + fv_px * 0.28 * ts_boost) * sim_dt;
                vx *= (-drag * sim_dt).exp();
                vy = vy * (-drag * 0.9 * sim_dt).exp() - (18.0 * ts_boost) * sim_dt;
                heat = (heat - sim_dt / (max_life * 0.45).max(0.002)).max(0.0);

                if self.enclosed_box {
                    let min_x = r.min(self.canvas_w * 0.25);
                    let max_x = (self.canvas_w - r).max(self.canvas_w * 0.75);
                    let min_y = r.min(self.canvas_h * 0.25);
                    let max_y = (self.canvas_h - r).max(self.canvas_h * 0.75);
                    if x < min_x {
                        x = min_x;
                        vx = vx.abs() * 0.25;
                        vy *= 0.85;
                    } else if x > max_x {
                        x = max_x;
                        vx = -vx.abs() * 0.25;
                        vy *= 0.85;
                    }
                    if y < min_y {
                        y = min_y;
                        vy = vy.abs() * 0.25;
                        vx *= 0.85;
                    } else if y > max_y {
                        y = max_y;
                        vy = -vy.abs() * 0.25;
                        vx *= 0.85;
                    }
                }

                let dst = gp_write * GAS_STRIDE;
                self.gas_particles[dst] = x;
                self.gas_particles[dst + 1] = y;
                self.gas_particles[dst + 2] = r;
                self.gas_particles[dst + 3] = heat;
                self.gas_particles[dst + 4] = alpha;
                self.gas_particles[dst + 5] = life;
                self.gas_particles[dst + 6] = kind;
                self.gas_particles[dst + 7] = vx;
                self.gas_particles[dst + 8] = vy;
                self.gas_particles[dst + 9] = 0.0;

                let dm = gp_write * 3;
                self.gas_meta[dm] = grow;
                self.gas_meta[dm + 1] = max_life;
                self.gas_meta[dm + 2] = drag;
                gp_write += 1;
            }
        }
        self.gas_len = gp_write;
    }
}

#[wasm_bindgen]
impl FluidSim {
    #[wasm_bindgen(constructor)]
    pub fn new(grid_w: u32, grid_h: u32) -> FluidSim {
        let view_w = (grid_w as usize).clamp(32, 320);
        let view_h = (grid_h as usize).clamp(16, 180);
        let pad = OPEN_PAD;
        let gw = view_w + 2 * pad;
        let gh = view_h + 2 * pad;
        let n = gw * gh;

        FluidSim {
            view_w,
            view_h,
            pad,
            gw,
            gh,
            canvas_w: 760.0,
            canvas_h: 310.0,
            enclosed_box: false,
            active: false,
            active_energy: 0.0,
            rng_state: 0x517c_c1b7_2722_0a95,

            u: vec![0.0; n],
            v: vec![0.0; n],
            u_tmp: vec![0.0; n],
            v_tmp: vec![0.0; n],
            div: vec![0.0; n],
            p_incomp: vec![0.0; n],
            curl: vec![0.0; n],

            smoke: vec![0.0; n],
            smoke_tmp: vec![0.0; n],
            steam: vec![0.0; n],
            steam_tmp: vec![0.0; n],
            temp: vec![0.0; n],
            temp_tmp: vec![0.0; n],

            p_wave: vec![0.0; n],
            p_wave_prev: vec![0.0; n],
            p_wave_next: vec![0.0; n],

            rgba: vec![0; view_w * view_h * 4],

            gas_particles: vec![0.0; MAX_GAS_PARTICLES * GAS_STRIDE],
            gas_meta: vec![0.0; MAX_GAS_PARTICLES * 3],
            gas_len: 0,

            blast_waves: vec![0.0; MAX_BLAST_WAVES * BLAST_STRIDE],
            blast_speeds: vec![0.0; MAX_BLAST_WAVES],
            blast_len: 0,

            muzzle_jets: vec![0.0; MAX_MUZZLE_JETS * JET_STRIDE],
            jet_len: 0,
        }
    }

    pub fn set_enclosed_box(&mut self, enclosed: bool) {
        if self.enclosed_box != enclosed {
            self.enclosed_box = enclosed;
            if enclosed {
                self.clear_exterior_padding();
            }
        }
    }

    pub fn is_enclosed_box(&self) -> bool {
        self.enclosed_box
    }

    pub fn reset(&mut self) {
        self.u.fill(0.0);
        self.v.fill(0.0);
        self.u_tmp.fill(0.0);
        self.v_tmp.fill(0.0);
        self.div.fill(0.0);
        self.p_incomp.fill(0.0);
        self.curl.fill(0.0);
        self.smoke.fill(0.0);
        self.smoke_tmp.fill(0.0);
        self.steam.fill(0.0);
        self.steam_tmp.fill(0.0);
        self.temp.fill(0.0);
        self.temp_tmp.fill(0.0);
        self.p_wave.fill(0.0);
        self.p_wave_prev.fill(0.0);
        self.p_wave_next.fill(0.0);
        self.rgba.fill(0);
        self.gas_len = 0;
        self.blast_len = 0;
        self.jet_len = 0;
        self.active_energy = 0.0;
        self.active = false;
    }

    pub fn set_domain(&mut self, canvas_w: f32, canvas_h: f32) {
        if canvas_w.is_finite() && canvas_w > 1.0 {
            self.canvas_w = canvas_w;
        }
        if canvas_h.is_finite() && canvas_h > 1.0 {
            self.canvas_h = canvas_h;
        }
    }

    pub fn grid_width(&self) -> u32 {
        self.view_w as u32
    }

    pub fn grid_height(&self) -> u32 {
        self.view_h as u32
    }

    pub fn rgba_ptr(&self) -> *const u8 {
        self.rgba.as_ptr()
    }

    pub fn rgba_len(&self) -> usize {
        self.rgba.len()
    }

    pub fn gas_particles_ptr(&self) -> *const f32 {
        self.gas_particles.as_ptr()
    }

    pub fn gas_particles_len(&self) -> usize {
        self.gas_len
    }

    pub fn gas_particle_stride(&self) -> usize {
        GAS_STRIDE
    }

    pub fn blast_waves_ptr(&self) -> *const f32 {
        self.blast_waves.as_ptr()
    }

    pub fn blast_waves_len(&self) -> usize {
        self.blast_len
    }

    pub fn blast_wave_stride(&self) -> usize {
        BLAST_STRIDE
    }

    pub fn muzzle_jets_ptr(&self) -> *const f32 {
        self.muzzle_jets.as_ptr()
    }

    pub fn muzzle_jets_len(&self) -> usize {
        self.jet_len
    }

    pub fn muzzle_jet_stride(&self) -> usize {
        JET_STRIDE
    }

    pub fn is_active(&self) -> bool {
        self.active
    }

    pub fn active_energy(&self) -> f32 {
        self.active_energy
    }

    #[allow(clippy::too_many_arguments)]
    pub fn emit_muzzle_exit(
        &mut self,
        exit_x: f32,
        exit_y: f32,
        bore_angle: f32,
        gun_scale: f32,
        jet_strength: f32,
        gas_escape: f32,
        wet_frac: f32,
        is_black_powder: bool,
        has_brake: bool,
        is_suppressed: bool,
        c_visual: f32,
        sim_age: f32,
        time_scale: f32,
    ) {
        let s = gun_scale.clamp(0.15, 2.0);
        let b_ang = if bore_angle.is_finite() { bore_angle } else { 0.0 };
        let ts = time_scale.clamp(0.002, 1.0);
        let ts_power = ts.powf(0.75);
        let ts_boost = 1.0 / ts_power;
        let b_cos = b_ang.cos();
        let b_sin = b_ang.sin();

        // 1. Precursor bore air puff
        if self.gas_len < 180 {
            let p_speed = 240.0 * (0.5 + 0.5 * gas_escape) * ts_boost;
            let jitter = (self.rand_f32() - 0.5) * 20.0 * ts_boost;
            self.push_gas_particle(
                exit_x + b_cos * (10.0 + p_speed * sim_age * 0.25),
                exit_y + b_sin * (10.0 + p_speed * sim_age * 0.25),
                b_cos * p_speed,
                b_sin * p_speed + jitter,
                5.0 * s,
                32.0 * s * ts_boost,
                0.15,
                0.25,
                1.0,
                1.0,
                (0.24 * ts_power).max(0.003),
                3.4 * ts_boost,
            );
        }

        // 2. Mach-1 expanding blast wave
        let max_radius = (self.canvas_w * 0.78).max(40.0);
        let start_radius = (c_visual * sim_age).max(2.0);
        self.push_blast_wave(
            exit_x,
            exit_y,
            start_radius,
            c_visual,
            max_radius,
            (0.2 + 0.8 * jet_strength).min(1.0),
            (1.0 - start_radius / max_radius).max(0.0),
        );

        // 3. Underexpanded muzzle jet & shock diamonds
        let jet_max_life = (0.036 * ts_power).max(0.0025);
        if sim_age < jet_max_life * 1.4 && jet_strength > 0.04 {
            let rot = b_ang + (self.rand_f32() - 0.5) * 0.1;
            self.push_muzzle_jet(
                exit_x,
                exit_y,
                jet_strength,
                rot,
                1.0,
                has_brake && !is_suppressed,
                jet_max_life,
            );
        }

        // 4. Turbulent propellant gas, black-powder smoke & ablative steam particles
        let is_wet = wet_frac > 0.05;
        let puff_count = if is_black_powder {
            18
        } else if is_wet {
            7
        } else if !is_suppressed {
            8
        } else {
            4
        };
        for i in 0..puff_count {
            let is_brake_vent = has_brake && !is_suppressed && i < 2;
            let steam_puff = is_wet && i >= 1;
            let spread = if is_black_powder {
                0.72
            } else if steam_puff {
                0.45
            } else if !is_suppressed {
                0.55
            } else {
                0.28
            };
            let angle = b_ang
                + if is_brake_vent {
                    (if i == 0 { -1.15 } else { 1.15 }) + (self.rand_f32() - 0.5) * 0.25
                } else {
                    (self.rand_f32() - 0.5) * spread
                };
            let speed = if is_black_powder {
                (95.0 + self.rand_f32() * 210.0) * ts_boost
            } else if steam_puff {
                (55.0 + self.rand_f32() * 115.0) * ts_boost
            } else {
                (160.0 + self.rand_f32() * 280.0) * (0.45 + 0.75 * jet_strength) * ts_boost
            };
            let base_life = if is_black_powder {
                0.62 + self.rand_f32() * 0.55
            } else if steam_puff {
                0.46 + self.rand_f32() * 0.35
            } else {
                (0.28 + self.rand_f32() * 0.32) * (0.65 + 0.35 * gas_escape)
            };
            let px = exit_x
                + if is_brake_vent { -5.0 * s * b_cos } else { 2.0 * b_cos }
                + angle.cos() * speed * sim_age * 0.35;
            let py = exit_y
                + if is_brake_vent { -5.0 * s * b_sin } else { 2.0 * b_sin }
                + angle.sin() * speed * sim_age * 0.35;
            let vx = angle.cos() * speed;
            let vy = angle.sin() * speed
                - if is_black_powder || steam_puff { 16.0 } else { 8.0 } * ts_boost;
            let r = if is_black_powder {
                (7.5 + self.rand_f32() * 7.0) * s
            } else if steam_puff {
                (3.5 + self.rand_f32() * 4.2) * s
            } else {
                (4.0 + self.rand_f32() * 5.0) * (0.55 + 0.45 * gas_escape) * s
            };
            let grow = if is_black_powder {
                (40.0 + self.rand_f32() * 28.0) * s * ts_boost
            } else if steam_puff {
                (22.0 + self.rand_f32() * 18.0) * s * ts_boost
            } else {
                (26.0 + self.rand_f32() * 24.0) * (0.6 + 0.4 * gas_escape) * s * ts_boost
            };
            let heat = if is_black_powder {
                if i < 4 { 0.55 } else { 0.08 }
            } else if steam_puff {
                0.0
            } else if !is_suppressed {
                0.95
            } else {
                0.45
            };
            let alpha = if is_black_powder {
                0.85
            } else if steam_puff {
                0.42 + 0.25 * wet_frac
            } else if !is_suppressed {
                0.72
            } else {
                0.48
            };
            let kind = if is_black_powder && i >= 3 {
                2.0
            } else if steam_puff {
                3.0
            } else {
                0.0
            };
            let drag = if is_black_powder || steam_puff { 2.6 } else { 3.4 } * ts_boost;
            self.push_gas_particle(
                px,
                py,
                vx,
                vy,
                r,
                grow,
                heat,
                alpha,
                kind,
                1.0,
                (base_life * ts_power).max(0.004),
                drag,
            );
        }

        // 5. Eulerian fluid jet + acoustic shockwave injection on the 2D grid
        let jet_vel = (45.0 + 75.0 * jet_strength).min(140.0);
        let smoke_inj = if is_black_powder {
            1.45
        } else if !is_suppressed {
            0.75 * gas_escape.clamp(0.2, 1.4)
        } else {
            0.35 * gas_escape.clamp(0.1, 1.0)
        };
        let steam_inj = if is_wet { 0.85 * wet_frac.clamp(0.1, 1.0) } else { 0.0 };
        let temp_inj = (0.45 + 1.05 * jet_strength) * (1.0 - 0.55 * wet_frac);
        let wave_amp = (0.28 + 1.10 * jet_strength).min(1.65);

        self.splat_grid(
            exit_x + b_cos * 6.0,
            exit_y + b_sin * 6.0,
            (2.2 + 1.6 * s).clamp(1.6, 4.2),
            b_cos * jet_vel,
            b_sin * jet_vel,
            smoke_inj,
            steam_inj,
            temp_inj,
            wave_amp,
        );

        if has_brake && !is_suppressed {
            let side_vel = jet_vel * 0.52;
            for sign in [-1.0_f32, 1.0_f32] {
                let s_ang = b_ang + sign * 1.18;
                self.splat_grid(
                    exit_x - b_cos * 5.0 * s,
                    exit_y + sign * 4.0 * s,
                    1.6,
                    s_ang.cos() * side_vel,
                    s_ang.sin() * side_vel,
                    smoke_inj * 0.35,
                    0.0,
                    temp_inj * 0.55,
                    wave_amp * 0.38,
                );
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn emit_port_puff(
        &mut self,
        x: f32,
        y: f32,
        vx: f32,
        vy: f32,
        radius: f32,
        grow: f32,
        heat: f32,
        alpha: f32,
        max_life: f32,
        drag_rate: f32,
        kind: u32,
        fluid_vel_scale: f32,
        fluid_pressure: f32,
    ) {
        let kind_f = (kind.min(3)) as f32;
        self.push_gas_particle(
            x,
            y,
            vx,
            vy,
            radius,
            grow,
            heat,
            alpha,
            kind_f,
            1.0,
            max_life,
            drag_rate,
        );
        let smoke_inj = if kind == 3 { 0.0 } else { (alpha * 0.32).min(0.6) };
        let steam_inj = if kind == 3 { (alpha * 0.55).min(0.8) } else { 0.0 };
        self.splat_grid(
            x,
            y,
            1.4,
            (vx * 0.06 * fluid_vel_scale).clamp(-50.0, 50.0),
            (vy * 0.06 * fluid_vel_scale).clamp(-50.0, 50.0),
            smoke_inj,
            steam_inj,
            heat * 0.45,
            fluid_pressure.clamp(-1.0, 1.0),
        );
    }

    #[allow(clippy::too_many_arguments)]
    pub fn inject_bullet_wake(
        &mut self,
        x: f32,
        y: f32,
        vx_px: f32,
        vy_px: f32,
        mach: f32,
        caliber_mm: f32,
        is_supersonic: bool,
        sim_dt: f32,
    ) {
        if !x.is_finite()
            || !y.is_finite()
            || x < -10.0
            || x > self.canvas_w + 10.0
            || y < -8.0
            || y > self.canvas_h + 8.0
        {
            return;
        }
        let speed_px = (vx_px * vx_px + vy_px * vy_px).sqrt();
        if speed_px < 1.0 {
            return;
        }
        let dir_x = vx_px / speed_px;
        let dir_y = vy_px / speed_px;
        let cal_scale = (caliber_mm / 9.0).clamp(0.55, 1.85);
        let dt_norm = (sim_dt * 60.0).clamp(0.1, 1.2);
        let cell = self.cell_px().max(1.0);

        if is_supersonic {
            let amp = (0.14 + 0.12 * (mach - 1.0).clamp(0.0, 3.0)) * cal_scale * dt_norm;
            self.splat_grid(
                x + dir_x * cell * 0.45,
                y + dir_y * cell * 0.45,
                0.95,
                0.0,
                0.0,
                0.0,
                0.0,
                0.0,
                amp,
            );
            self.splat_grid(
                x - dir_x * cell * 0.65,
                y - dir_y * cell * 0.65,
                1.05,
                dir_x * 6.0,
                dir_y * 6.0,
                0.0,
                0.0,
                0.0,
                -amp * 0.62,
            );
        } else {
            self.splat_grid(
                x,
                y,
                0.95,
                dir_x * 4.5 * cal_scale,
                dir_y * 4.5 * cal_scale,
                0.0,
                0.0,
                0.0,
                0.0,
            );
        }
    }

    pub fn inject_thermal_shimmer(
        &mut self,
        x0: f32,
        y0: f32,
        x1: f32,
        y1: f32,
        heat: f32,
        dt: f32,
    ) {
        if heat <= 0.08
            || !x0.is_finite()
            || !x1.is_finite()
            || !y0.is_finite()
            || !y1.is_finite()
        {
            return;
        }
        let t = self.rand_f32();
        let px = x0 + (x1 - x0) * t;
        let py = y0 + (y1 - y0) * t;
        let h_amt = (heat * 0.22 * (dt * 60.0).clamp(0.2, 1.5)).min(0.45);
        let vx = (self.rand_f32() - 0.5) * 4.0;
        let vy = -(5.0 + 10.0 * heat);
        self.splat_grid(px, py, 1.15, vx, vy, 0.0, 0.0, h_amt, 0.0);
    }

    pub fn step(&mut self, sim_dt: f32, real_dt: f32, time_scale: f32, c_visual: f32) {
        if !self.active || !sim_dt.is_finite() || sim_dt <= 0.0 {
            return;
        }
        let s_dt = sim_dt.min(0.08);
        let ts = time_scale.clamp(0.002, 1.0);
        let ts_boost = 1.0 / ts.powf(0.75);
        let _ = real_dt;
        let fluid_dt = (s_dt * ts_boost).min(0.042);

        self.step_acoustic_wave(s_dt, ts, c_visual.max(10.0));
        self.step_navier_stokes(fluid_dt);
        self.step_particles(s_dt, ts);

        let mut energy = 0.0_f32;
        for i in (0..self.smoke.len()).step_by(2) {
            energy += self.smoke[i]
                + self.steam[i]
                + self.temp[i]
                + self.p_wave[i].abs()
                + (self.u[i].abs() + self.v[i].abs()) * 0.015;
        }
        self.active_energy = energy;
        if energy < 0.02 && self.gas_len == 0 && self.blast_len == 0 && self.jet_len == 0 {
            self.active = false;
        }
    }

    pub fn render_field(&mut self, schlieren: bool, is_light_theme: bool) {
        if !self.active {
            self.rgba.fill(0);
            return;
        }
        let gw = self.gw;
        let vw = self.view_w;
        let vh = self.view_h;
        let pad = self.pad;
        let (x_min, x_max, y_min, y_max) = if self.enclosed_box {
            (pad, pad + vw - 1, pad, pad + vh - 1)
        } else {
            (0, gw - 1, 0, self.gh - 1)
        };

        if schlieren {
            for vy in 0..vh {
                let gy_idx = pad + vy;
                let ym = if gy_idx <= y_min { y_min } else { gy_idx - 1 };
                let yp = if gy_idx >= y_max { y_max } else { gy_idx + 1 };
                let row = gy_idx * gw;
                let row_m = ym * gw;
                let row_p = yp * gw;
                let vrow = vy * vw;
                for vx in 0..vw {
                    let gx_idx = pad + vx;
                    let xm = if gx_idx <= x_min { x_min } else { gx_idx - 1 };
                    let xp = if gx_idx >= x_max { x_max } else { gx_idx + 1 };
                    let i = row + gx_idx;

                    let opt_l = 2.6 * self.p_wave[row + xm]
                        - 0.90 * self.temp[row + xm]
                        + 0.65 * self.smoke[row + xm]
                        + 0.55 * self.steam[row + xm];
                    let opt_r = 2.6 * self.p_wave[row + xp]
                        - 0.90 * self.temp[row + xp]
                        + 0.65 * self.smoke[row + xp]
                        + 0.55 * self.steam[row + xp];
                    let opt_u = 2.6 * self.p_wave[row_m + gx_idx]
                        - 0.90 * self.temp[row_m + gx_idx]
                        + 0.65 * self.smoke[row_m + gx_idx]
                        + 0.55 * self.steam[row_m + gx_idx];
                    let opt_d = 2.6 * self.p_wave[row_p + gx_idx]
                        - 0.90 * self.temp[row_p + gx_idx]
                        + 0.65 * self.smoke[row_p + gx_idx]
                        + 0.55 * self.steam[row_p + gx_idx];

                    let gx = opt_r - opt_l;
                    let gy = opt_d - opt_u;
                    let grad = 0.85 * gx + 0.52 * gy;
                    let tone = (grad * 2.15).tanh();
                    let wave_mag = self.p_wave[i].abs();
                    let dens = self.smoke[i] + self.steam[i] + self.temp[i];
                    let vis = (tone.abs() * 1.45 + wave_mag * 0.55 + dens * 0.25).clamp(0.0, 1.0);
                    let po = (vrow + vx) * 4;
                    if vis < 0.014 {
                        self.rgba[po] = 0;
                        self.rgba[po + 1] = 0;
                        self.rgba[po + 2] = 0;
                        self.rgba[po + 3] = 0;
                    } else if tone >= 0.0 {
                        let c = (160.0 + 95.0 * tone).clamp(0.0, 255.0) as u8;
                        let b = (175.0 + 80.0 * tone).clamp(0.0, 255.0) as u8;
                        self.rgba[po] = c;
                        self.rgba[po + 1] = (c as u16 + 4).min(255) as u8;
                        self.rgba[po + 2] = b;
                        self.rgba[po + 3] = (vis * 238.0).clamp(0.0, 238.0) as u8;
                    } else {
                        let neg = -tone;
                        let c = (36.0 * (1.0 - neg)).clamp(2.0, 64.0) as u8;
                        self.rgba[po] = c;
                        self.rgba[po + 1] = c + 4;
                        self.rgba[po + 2] = c + 10;
                        self.rgba[po + 3] = (vis * 232.0).clamp(0.0, 232.0) as u8;
                    }
                }
            }
        } else {
            let (smk_r, smk_g, smk_b) = if is_light_theme {
                (108.0_f32, 118.0_f32, 132.0_f32)
            } else {
                (198.0_f32, 206.0_f32, 218.0_f32)
            };
            for vy in 0..vh {
                let row = (pad + vy) * gw;
                let vrow = vy * vw;
                for vx in 0..vw {
                    let i = row + pad + vx;
                    let t = self.temp[i].clamp(0.0, 1.5);
                    let sm = self.smoke[i].clamp(0.0, 1.5);
                    let st = self.steam[i].clamp(0.0, 1.5);
                    let pw = self.p_wave[i].abs().clamp(0.0, 1.2);
                    let alpha_f =
                        (t * 0.42 + sm * 0.36 + st * 0.34 + pw * 0.14).clamp(0.0, 0.72);
                    let po = (vrow + vx) * 4;
                    if alpha_f < 0.01 {
                        self.rgba[po] = 0;
                        self.rgba[po + 1] = 0;
                        self.rgba[po + 2] = 0;
                        self.rgba[po + 3] = 0;
                    } else {
                        let wt = t * 1.1;
                        let wsm = sm;
                        let wst = st;
                        let wpw = pw * 0.35;
                        let wsum = (wt + wsm + wst + wpw).max(1e-4);

                        let r = (wt * 255.0 + wsm * smk_r + wst * 182.0 + wpw * 226.0) / wsum;
                        let g = (wt * 172.0 + wsm * smk_g + wst * 228.0 + wpw * 236.0) / wsum;
                        let b = (wt * 62.0 + wsm * smk_b + wst * 252.0 + wpw * 248.0) / wsum;

                        self.rgba[po] = r.clamp(0.0, 255.0) as u8;
                        self.rgba[po + 1] = g.clamp(0.0, 255.0) as u8;
                        self.rgba[po + 2] = b.clamp(0.0, 255.0) as u8;
                        self.rgba[po + 3] = (alpha_f * 255.0).clamp(0.0, 220.0) as u8;
                    }
                }
            }
        }
    }
}
