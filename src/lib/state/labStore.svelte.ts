import type {
  AmmoMode,
  FluidBoundaryMode,
  SuppressorMode,
  WeaponId,
  WipeWetMode
} from '$lib/generated/index.js';
import {
  BallisticsLabController,
  createSsrFallbackViewModel,
  type LabViewModel
} from '$lib/state/labController.js';
import { initBrowserCore } from '$lib/wasm/browser.js';

const THEME_STORAGE_KEY = 'ballistics-theme';

export type ThemeMode = 'dark' | 'light';

function readSavedTheme(): ThemeMode {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function writeSavedTheme(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme === 'light' ? 'light' : 'dark');
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function applyThemeToDocument(theme: ThemeMode): void {
  const isLight = theme === 'light';
  document.documentElement.classList.toggle('light', isLight);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isLight ? '#f1f5f9' : '#0b0f17');
  }
}

export class LabStore {
  ready = $state(false);
  loadError = $state<string | null>(null);
  theme = $state<ThemeMode>('dark');
  vm = $state<LabViewModel>(createSsrFallbackViewModel());
  cycleReadout = $state('Locked / Ready');

  private controller: BallisticsLabController | null = null;
  private rafId: number | null = null;
  private disposed = false;

  private lastCutaway = true;
  private lastStacked = false;

  toggleTheme(): void {
    const next: ThemeMode = this.theme === 'light' ? 'dark' : 'light';
    this.theme = next;
    applyThemeToDocument(next);
    writeSavedTheme(next);
    this.controller?.refreshTheme();
  }

  private syncFromController(): void {
    if (!this.controller) return;
    const nextVm = this.controller.getViewModel();
    const layoutChanged =
      nextVm.cutawayEnabled !== this.lastCutaway || nextVm.xrayStacked !== this.lastStacked;
    this.lastCutaway = nextVm.cutawayEnabled;
    this.lastStacked = nextVm.xrayStacked;
    this.vm = nextVm;
    if (layoutChanged && nextVm.cutawayEnabled) {
      window.requestAnimationFrame(() => {
        if (!this.disposed) {
          this.controller?.forceXrayResize();
        }
      });
    }
  }

  async init(simCanvas: HTMLCanvasElement, xrayCanvas: HTMLCanvasElement): Promise<() => void> {
    this.disposed = false;
    this.theme = readSavedTheme();
    applyThemeToDocument(this.theme);

    const onKeyDown = (e: KeyboardEvent): void => {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (!this.controller) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.controller.beginKeyFire();
      } else if (!e.repeat && (e.key === 's' || e.key === 'S')) {
        this.controller.cycleTimeScale(e.shiftKey);
      } else if (!e.repeat && (e.key === 'x' || e.key === 'X')) {
        this.controller.toggleCutaway();
      } else if (!e.repeat && (e.key === 'g' || e.key === 'G')) {
        this.controller.toggleSchlieren();
      } else if (!e.repeat && (e.key === 'b' || e.key === 'B')) {
        this.controller.toggleFluidBoundaryMode();
      }
    };

    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.code === 'Space') {
        this.controller?.endKeyFire();
      }
    };

    const onPointerUp = (): void => {
      this.controller?.endHoldFire();
    };

    const onBlur = (): void => {
      this.controller?.stopAllFiring();
    };

    const onVisibilityChange = (): void => {
      if (document.hidden) {
        this.controller?.stopAllFiring();
      }
    };

    try {
      await initBrowserCore();
      if (this.disposed) return () => {};

      const ctrl = new BallisticsLabController(() => this.syncFromController());
      this.controller = ctrl;
      ctrl.attachRenderers(simCanvas, xrayCanvas);
      ctrl.refreshTheme();
      this.syncFromController();
      this.ready = true;

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('blur', onBlur);
      document.addEventListener('visibilitychange', onVisibilityChange);

      const tick = (nowMs: number): void => {
        if (this.disposed || !this.controller) return;
        const readout = this.controller.stepFrame(nowMs);
        if (readout !== this.cycleReadout) {
          this.cycleReadout = readout;
        }
        this.rafId = window.requestAnimationFrame(tick);
      };
      this.rafId = window.requestAnimationFrame(tick);
    } catch (err) {
      this.loadError = err instanceof Error ? err.message : String(err);
    }

    return () => {
      this.disposed = true;
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      this.controller?.detachRenderers();
      this.controller = null;
    };
  }

  selectWeapon(id: WeaponId): void {
    this.controller?.selectWeapon(id);
  }

  setRpm(rpm: number): void {
    this.controller?.setRpm(rpm);
  }

  setRpmFromSlider(sliderVal: number): void {
    this.controller?.setRpmFromSlider(sliderVal);
  }

  setTimeScale(scale: number): void {
    this.controller?.setTimeScale(scale);
  }

  setSuppressorMode(mode: SuppressorMode): void {
    this.controller?.setSuppressorMode(mode);
  }

  toggleCutaway(): void {
    this.controller?.toggleCutaway();
  }

  toggleSchlieren(): void {
    this.controller?.toggleSchlieren();
  }

  setFluidBoundaryMode(mode: FluidBoundaryMode): void {
    this.controller?.setFluidBoundaryMode(mode);
  }

  toggleFluidBoundaryMode(): void {
    this.controller?.toggleFluidBoundaryMode();
  }

  setWipeWetMode(mode: WipeWetMode): void {
    this.controller?.setWipeWetMode(mode);
  }

  replaceWipes(): void {
    this.controller?.replaceWipes();
  }

  rewetWipes(): void {
    this.controller?.rewetWipes();
  }

  setAmmoMode(mode: AmmoMode): void {
    this.controller?.setAmmoMode(mode);
  }

  setRangeMeters(range: number): void {
    this.controller?.setRangeMeters(range);
  }

  selectAmmoType(ammoId: string): void {
    this.controller?.selectAmmoType(ammoId);
  }

  beginHoldFire(): void {
    this.controller?.beginHoldFire();
  }

  endHoldFire(): void {
    this.controller?.endHoldFire();
  }

  triggerSingle(): void {
    this.controller?.triggerSingle();
  }

  triggerBurst(): void {
    this.controller?.triggerBurst();
  }

  toggleAuto(): void {
    this.controller?.toggleAuto();
  }

  toggleMute(): void {
    this.controller?.toggleMute();
  }

  setVolumePct(pct: number): void {
    this.controller?.setVolumePct(pct);
  }

  resetSession(): void {
    this.controller?.resetSession();
  }
}
