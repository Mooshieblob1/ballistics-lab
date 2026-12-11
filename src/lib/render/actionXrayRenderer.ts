import type {
  AmmoVisualSpec,
  SuppressionMetrics,
  WeaponSpec
} from '$lib/generated/index.js';
import type { BallisticsVisualizer } from '$lib/render/ballisticsVisualizer.js';
import type { SimStateSnapshot, XrayCycleKinematics } from '$lib/render/types.js';
import type { ThemePalette } from '$lib/theme/palette.js';
import { getThemePalette } from '$lib/theme/palette.js';
import {
  clampWipeIntegrity,
  computeBallistics,
  computeFloatingCarriageFrac,
  computeSuppressionMetrics,
  resolveActiveCycle
} from '$lib/wasm/engine.js';

export type CartridgeKind = 'rifle' | 'rimmed' | 'shotgun' | 'pistol' | 'nagant' | 'ball';
export type CartridgeDrawMode = 'live' | 'spent' | 'bullet' | boolean;

export interface PhaseCycleOptions {
  sc?: number;
  feedStyle?: string;
  exStart?: number;
  exEnd?: number;
  feedStart?: number;
  feedEnd?: number;
  beltY?: number;
  barrelShift?: number;
}

export class ActionXrayRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  visualizer: BallisticsVisualizer;
  getState: () => SimStateSnapshot;
  width = 640;
  height = 250;
  dpr = 1;
  palette: ThemePalette;
  private _lastReadout = '';
  private _activeAmmoVis: AmmoVisualSpec | null = null;
  private _cartVisOverride: AmmoVisualSpec | null = null;
  private _measure: (() => void) | null = null;
  private _resizeObserver: ResizeObserver | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    visualizer: BallisticsVisualizer,
    getState: () => SimStateSnapshot
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.visualizer = visualizer;
    this.getState = getState;
    this.palette = getThemePalette();
    this._setupResize();
  }

  destroy(): void {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._measure && typeof window !== 'undefined') {
      window.removeEventListener('resize', this._measure);
      this._measure = null;
    }
  }

    _setupResize(): void {
      this._measure = (): void => {
        if (!this.canvas) return;
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        this.width = rect.width;
        this.height = rect.height;
        this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
        this.canvas.width = Math.round(this.width * this.dpr);
        this.canvas.height = Math.round(this.height * this.dpr);
        this.draw();
      };
      if (typeof ResizeObserver === 'function' && this.canvas) {
        this._resizeObserver = new ResizeObserver(this._measure);
        this._resizeObserver.observe(this.canvas);
      }
      window.addEventListener('resize', this._measure);
      this._measure();
    }

  forceResize(): void {
      if (this._measure) this._measure();
    }

  refreshTheme(): void {
      this.palette = getThemePalette();
      this.draw();
    }

  getCycleKinematics(st: SimStateSnapshot): XrayCycleKinematics {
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
      const baseKin = { ...cyc, stroke };
      return {
        active,
        prog,
        stroke,
        slide: stroke,
        bolt: stroke,
        carrier: stroke,
        unlock,
        eject: stroke,
        feed: stroke,
        cham: stroke,
        hammer,
        burn,
        longBbl: stroke,
        longBolt: stroke,
        rechamber: Boolean(cyc.isRechamber),
        rechamberLabel: cyc.rechamberLabel || '',
        isRechamber: Boolean(cyc.isRechamber),
        prevAmmo: cyc.prevAmmo || null,
        nextAmmo: cyc.nextAmmo || null,
        isHyperburst: cyc.isHyperburst,
        burstStep: cyc.burstStep,
        burstTotal: cyc.burstTotal,
        activeRpm: cyc.activeRpm,
        carriage: computeFloatingCarriageFrac(baseKin),
        cylRot: prog,
        cylFwd: 0,
        baseKin
      };
    }

  getPhaseText(weapon: WeaponSpec, kin: XrayCycleKinematics): string {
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

  _roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
      this.visualizer._traceRoundRect(ctx, x, y, w, h, r);
    }

  _drawGasGlow(ctx: CanvasRenderingContext2D, x: number, y: number, rX: number, rY: number, intensity: number, isCool = false): void {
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

  _drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left'): void {
      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = color;
      ctx.textAlign = align || 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y);
    }

  _drawHatchedWall(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, p: ThemePalette, schlieren: boolean): void {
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

  _drawRifledBore(ctx: CanvasRenderingContext2D, x0: number, cy: number, len: number, boreR: number, wallT: number, chamberLen: number, p: ThemePalette, schlieren: boolean): void {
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

  _drawCartridge(ctx: CanvasRenderingContext2D, x: number, y: number, rawLen: number, r: number, kind: CartridgeKind, p: ThemePalette, mode: CartridgeDrawMode, visOpt?: AmmoVisualSpec | null): void {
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

  _drawPhaseCartridgeCycle(ctx: CanvasRenderingContext2D, kin: XrayCycleKinematics, chX: number, chY: number, cLen: number, cR: number, kind: CartridgeKind, p: ThemePalette, ejectDirUp: boolean, magFeedX: number, magFeedY: number, opts?: PhaseCycleOptions): void {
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

      const drawRotated = (
        cartX: number,
        cartY: number,
        rotRad: number,
        mode: CartridgeDrawMode,
        visOpt?: AmmoVisualSpec | null
      ): void => {
        if (Math.abs(rotRad) < 1e-4) {
          this._drawCartridge(ctx, cartX, cartY, cLen, cR, kind, p, mode, visOpt);
          return;
        }
        ctx.save();
        ctx.translate(cartX + cLen * 0.45, cartY);
        ctx.rotate(rotRad);
        this._drawCartridge(ctx, -cLen * 0.45, 0, cLen, cR, kind, p, mode, visOpt);
        ctx.restore();
      };

      const drawStraightExtractAndEject = (
        exT: number,
        modeOverride?: CartridgeDrawMode,
        visOpt?: AmmoVisualSpec | null
      ): void => {
        const cartMode = modeOverride || 'spent';
        // Primary axial extraction: case slides strictly horizontally out of chamber before ejector kicks it clear
        const clearX = chX - (caseLen + 5 * sc);
        if (exT <= 0.56) {
          const u = exT / 0.56;
          const exX = chX + (clearX - chX) * u;
          this._drawCartridge(ctx, exX, chY, cLen, cR, kind, p, cartMode, visOpt);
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

  _drawHelicalSpring(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, coils: number, rad: number, p: ThemePalette): void {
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

  _drawCutawayMag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tiltRad: number, cartKind: CartridgeKind, feedFrac: number, p: ThemePalette, schlieren: boolean): void {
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

  _drawGasFlowArrow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, intensity: number, color: string): void {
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

  _drawCallout(ctx: CanvasRenderingContext2D, tx: number, ty: number, lx: number, ly: number, text: string, color: string, align: CanvasTextAlign, boxLeft: number, boxRight: number): void {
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

  _drawTimelineStrip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, prog: number, active: boolean, p: ThemePalette, schlieren: boolean, isRechamber: boolean): void {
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

  getLastReadout(): string {
      return this._lastReadout;
    }

  draw(readoutEl?: HTMLElement | null): void {
      const st = this.getState();
      const weapon = st.weapon;
      const supp = computeSuppressionMetrics(weapon.id, st.suppressorMode, st.wipeIntegrity, st.wipeWetMode, st.wetFluid, st.ammoTypeId || st.shotgunPayload);
      const kin = this.getCycleKinematics(st);
      const ball = computeBallistics(weapon.id, st.ammoMode, st.ammoTypeId || st.shotgunPayload, st.rangeMeters);
      this._activeAmmoVis = ball.visual;
      this._cartVisOverride = (kin.active && kin.isRechamber && kin.prog < 0.44 && kin.prevAmmo)
        ? kin.prevAmmo
        : (kin.active && kin.isRechamber && kin.nextAmmo ? kin.nextAmmo : null);

      const nextTxt = this.getPhaseText(weapon, kin);
      if (nextTxt !== this._lastReadout) {
        this._lastReadout = nextTxt;
        if (readoutEl) {
          readoutEl.textContent = nextTxt;
        }
      } else if (readoutEl && readoutEl.textContent !== nextTxt) {
        readoutEl.textContent = nextTxt;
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

  _drawActionMechanism(ctx: CanvasRenderingContext2D, weapon: WeaponSpec, kin: XrayCycleKinematics, ox: number, oy: number, aw: number, ah: number, p: ThemePalette, schlieren: boolean): void {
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
        let ballMode: 'live' | 'spent' | 'bullet' = 'live';
        let ballVis: AmmoVisualSpec | null = this._activeAmmoVis;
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
        const carriageFrac = computeFloatingCarriageFrac(kin.baseKin);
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
        const carriageFrac = computeFloatingCarriageFrac(kin.baseKin);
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

  _drawSuppressorZoom(ctx: CanvasRenderingContext2D, weapon: WeaponSpec, supp: SuppressionMetrics, st: SimStateSnapshot, x0: number, y0: number, sw: number, sh: number, p: ThemePalette, schlieren: boolean): void {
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
