<script lang="ts">
  import type { FluidBoundaryMode, SuppressorMode, WipeWetMode } from '$lib/generated/index.js';
  import type { LabViewModel } from '$lib/state/labController.js';

  interface Props {
    vm: LabViewModel;
    onSetSuppressorMode: (mode: SuppressorMode) => void;
    onToggleCutaway: () => void;
    onToggleSchlieren: () => void;
    onSetFluidBoundaryMode: (mode: FluidBoundaryMode) => void;
    onSetWipeWetMode: (mode: WipeWetMode) => void;
    onReplaceWipes: () => void;
    onRewetWipes: () => void;
  }

  let {
    vm,
    onSetSuppressorMode,
    onToggleCutaway,
    onToggleSchlieren,
    onSetFluidBoundaryMode,
    onSetWipeWetMode,
    onReplaceWipes,
    onRewetWipes
  }: Props = $props();

  function segmentClass(active: boolean, disabled: boolean, withLeftBorder: boolean): string {
    const base = `px-2 py-2 sm:py-1.5 text-center transition ${withLeftBorder ? 'border-l border-[var(--border)] ' : ''}`;
    if (disabled) {
      return `${base}bg-[var(--background)] text-[var(--muted-foreground)] opacity-40 cursor-not-allowed`;
    }
    if (active) {
      return `${base}bg-[var(--primary)] text-[var(--primary-foreground)] cursor-pointer`;
    }
    return `${base}bg-[var(--background)] text-[var(--foreground)] cursor-pointer`;
  }

  function wetSegmentClass(active: boolean, disabled: boolean, withLeftBorder: boolean): string {
    const base = `px-2 py-1.5 sm:py-1 text-center transition ${withLeftBorder ? 'border-l border-[var(--border)] ' : ''}`;
    if (disabled) {
      return `${base}bg-[var(--background)] text-[var(--muted-foreground)] opacity-40 cursor-not-allowed`;
    }
    if (active) {
      return `${base}bg-[var(--primary)] text-[var(--primary-foreground)] cursor-pointer`;
    }
    return `${base}bg-[var(--background)] text-[var(--foreground)] cursor-pointer`;
  }
</script>

<div class="bg-[var(--card)] border border-[var(--border)] rounded-lg p-3 space-y-2.5 min-w-0">
  <div class="flex items-center justify-between gap-2">
    <span class="font-medium text-[var(--foreground)]">Suppressor &amp; Gas Optics</span>
    <span id="supp-db-badge" class="font-mono tabular-nums text-[var(--muted-foreground)]">
      {vm.suppDbText}
    </span>
  </div>

  <div id="supp-mode-group" class="grid grid-cols-3 rounded border border-[var(--border)] overflow-hidden">
    <button
      type="button"
      data-supp="none"
      disabled={vm.noneSuppDisabled}
      aria-pressed={vm.suppressorMode === 'none'}
      onclick={() => onSetSuppressorMode('none')}
      class={segmentClass(vm.suppressorMode === 'none', vm.noneSuppDisabled, false)}
    >None</button>
    <button
      type="button"
      data-supp="baffles"
      disabled={vm.bafflesSuppDisabled}
      aria-pressed={vm.suppressorMode === 'baffles'}
      onclick={() => onSetSuppressorMode('baffles')}
      class={segmentClass(vm.suppressorMode === 'baffles', vm.bafflesSuppDisabled, true)}
    >Baffles</button>
    <button
      type="button"
      data-supp="baffles_wipes"
      disabled={vm.bafflesWipesDisabled}
      title={vm.bafflesWipesTitle}
      aria-pressed={vm.suppressorMode === 'baffles_wipes'}
      onclick={() => onSetSuppressorMode('baffles_wipes')}
      class={segmentClass(vm.suppressorMode === 'baffles_wipes', vm.bafflesWipesDisabled, true)}
    >Baffles+Wipes</button>
  </div>

  <p
    id="supp-compat-note"
    class="text-[var(--warning)] leading-snug"
    class:hidden={!vm.suppCompatNote}
  >{vm.suppCompatNote}</p>

  <div class="flex flex-wrap items-center gap-2">
    <button
      id="btn-cutaway"
      type="button"
      aria-pressed={vm.cutawayEnabled}
      onclick={onToggleCutaway}
      class={`px-2.5 py-1.5 sm:py-1 rounded border cursor-pointer transition ${
        vm.cutawayEnabled
          ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
          : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--border)]'
      }`}
    >Cutaway X-Ray</button>
    <button
      id="btn-schlieren"
      type="button"
      aria-pressed={vm.schlierenEnabled}
      onclick={onToggleSchlieren}
      class={`px-2.5 py-1.5 sm:py-1 rounded border cursor-pointer transition ${
        vm.schlierenEnabled
          ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
          : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--border)]'
      }`}
    >Schlieren Optics</button>
  </div>

  <div class="flex items-center justify-between gap-2">
    <span class="text-[var(--muted-foreground)] shrink-0">Gas Bounds [B]</span>
    <div id="gas-boundary-group" class="grid grid-cols-2 rounded border border-[var(--border)] overflow-hidden">
      <button
        type="button"
        data-boundary="open"
        aria-pressed={vm.fluidBoundaryMode === 'open'}
        title="Open outdoor field: plumes and shockwaves exit freely past canvas edges"
        onclick={() => onSetFluidBoundaryMode('open')}
        class={wetSegmentClass(vm.fluidBoundaryMode === 'open', false, false)}
      >Open Field</button>
      <button
        type="button"
        data-boundary="box"
        aria-pressed={vm.fluidBoundaryMode === 'box'}
        title="Enclosed box: solid walls deflect smoke and reflect acoustic shockwaves"
        onclick={() => onSetFluidBoundaryMode('box')}
        class={wetSegmentClass(vm.fluidBoundaryMode === 'box', false, true)}
      >Enclosed Box</button>
    </div>
  </div>

  <div
    id="wipe-panel"
    class="space-y-2 pt-1.5 border-t border-[var(--card-border)]"
    class:opacity-45={!vm.wipeActive}
  >
    <div id="wipe-medium-group" class="grid grid-cols-2 rounded border border-[var(--border)] overflow-hidden">
      <button
        type="button"
        data-wet="dry"
        disabled={!vm.wipeActive}
        aria-pressed={vm.wipeWetMode === 'dry'}
        onclick={() => onSetWipeWetMode('dry')}
        class={wetSegmentClass(vm.wipeWetMode === 'dry', !vm.wipeActive, false)}
      >Dry Wipes</button>
      <button
        type="button"
        data-wet="wet"
        disabled={!vm.wipeActive}
        aria-pressed={vm.wipeWetMode === 'wet'}
        onclick={() => onSetWipeWetMode('wet')}
        class={wetSegmentClass(vm.wipeWetMode === 'wet', !vm.wipeActive, true)}
      >Wet Wipes (Ablative)</button>
    </div>

    <div class="flex items-center justify-between gap-2">
      <span class="text-[var(--muted-foreground)]">Wipe Integrity</span>
      <div class="flex items-center gap-2">
        <span id="wipe-pct" class="font-mono tabular-nums text-[var(--foreground)]">{vm.wipePct}%</span>
        <button
          id="btn-replace-wipes"
          type="button"
          disabled={!vm.wipeActive}
          onclick={onReplaceWipes}
          class="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >Replace Wipes</button>
      </div>
    </div>

    <progress
      id="wipe-bar"
      max="100"
      value={vm.wipePct}
      aria-label="Wipe Integrity"
      class={`w-full h-2 block meter-bar ${vm.wipeMeterClass}`}
    ></progress>

    <p
      id="wipe-wear-rate"
      class="font-mono text-[var(--muted-foreground)] leading-snug"
      class:hidden={!vm.wipeWearText}
    >{vm.wipeWearText}</p>

    <div id="wet-meter-wrap" class="space-y-1 pt-0.5" class:hidden={!vm.isWetActive}>
      <div class="flex items-center justify-between gap-2">
        <span class="text-[var(--muted-foreground)]">Ablative Coolant</span>
        <div class="flex items-center gap-2">
          <span id="wet-pct" class="font-mono tabular-nums text-[var(--foreground)]">{vm.wetPct}%</span>
          <button
            id="btn-rewet"
            type="button"
            disabled={!vm.isWetActive}
            onclick={onRewetWipes}
            class="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >Re-Wet</button>
        </div>
      </div>
      <progress
        id="wet-bar"
        max="100"
        value={vm.wetPct}
        aria-label="Ablative Coolant"
        class="w-full h-1.5 block meter-bar meter-wet"
      ></progress>
    </div>
  </div>
</div>
