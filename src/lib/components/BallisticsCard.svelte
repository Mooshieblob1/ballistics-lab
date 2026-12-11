<script lang="ts">
  import type { AmmoMode } from '$lib/generated/index.js';
  import type { LabViewModel } from '$lib/state/labController.js';

  interface Props {
    vm: LabViewModel;
    onSetAmmoMode: (mode: AmmoMode) => void;
    onSetRangeMeters: (range: number) => void;
    onSelectAmmoType: (ammoId: string) => void;
  }

  let {
    vm,
    onSetAmmoMode,
    onSetRangeMeters,
    onSelectAmmoType
  }: Props = $props();

  function formatRangeLabel(rm: number): string {
    if (rm === 5) return '5m (Close)';
    if (rm === 300) return '300m (5x V)';
    return `${rm}m (1:1)`;
  }

  function ammoSegmentClass(active: boolean, disabled: boolean, withLeftBorder: boolean): string {
    const base = `px-2 py-2 sm:py-1.5 text-center transition ${withLeftBorder ? 'border-l border-[var(--border)] ' : ''}`;
    if (disabled) {
      return `${base}bg-[var(--background)] text-[var(--muted-foreground)] opacity-40 cursor-not-allowed`;
    }
    if (active) {
      return `${base}bg-[var(--primary)] text-[var(--primary-foreground)] cursor-pointer`;
    }
    return `${base}bg-[var(--background)] text-[var(--foreground)] cursor-pointer`;
  }

  function loadButtonClass(
    idx: number,
    cols: number,
    active: boolean,
    disabled: boolean
  ): string {
    const borders = `${idx % cols !== 0 ? 'border-l border-[var(--border)] ' : ''}${idx >= cols ? 'border-t border-[var(--border)] ' : ''}`;
    const base = `px-2 py-1.5 sm:py-1 text-center transition truncate ${borders}`;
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
    <span class="font-medium text-[var(--foreground)]">Ammunition &amp; Ballistics</span>
    <span id="caliber-badge" class="font-mono text-[var(--muted-foreground)]">{vm.caliberLabel}</span>
  </div>

  <div id="ammo-mode-group" class="grid grid-cols-2 rounded border border-[var(--border)] overflow-hidden">
    <button
      type="button"
      data-ammo="super"
      disabled={vm.superAmmoDisabled}
      aria-pressed={vm.ammoMode === 'super'}
      onclick={() => onSetAmmoMode('super')}
      class={ammoSegmentClass(vm.ammoMode === 'super', vm.superAmmoDisabled, false)}
    >Supersonic</button>
    <button
      type="button"
      data-ammo="sub"
      aria-pressed={vm.ammoMode === 'sub'}
      onclick={() => onSetAmmoMode('sub')}
      class={ammoSegmentClass(vm.ammoMode === 'sub', false, true)}
    >Subsonic</button>
  </div>

  <p
    id="ammo-compat-note"
    class="text-[var(--warning)] leading-snug"
    class:hidden={!vm.ammoCompatNote}
  >{vm.ammoCompatNote}</p>

  <div class="flex flex-wrap items-center justify-between gap-2">
    <span class="text-[var(--muted-foreground)]">Range Scale</span>
    <div id="range-scale-group" class="grid grid-cols-3 w-full sm:w-auto sm:inline-flex rounded border border-[var(--border)] overflow-hidden">
      {#each vm.rangeScales as rm, idx (rm)}
        {@const active = vm.rangeMeters === rm}
        <button
          type="button"
          data-range={rm}
          aria-pressed={active}
          onclick={() => onSetRangeMeters(rm)}
          class={`px-2 py-1.5 sm:py-1 font-mono text-center cursor-pointer transition ${
            idx > 0 ? 'border-l border-[var(--border)] ' : ''
          }${
            active
              ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
              : 'bg-[var(--background)] text-[var(--foreground)]'
          }`}
        >{formatRangeLabel(rm)}</button>
      {/each}
    </div>
  </div>

  <div id="ammo-type-wrap" class="space-y-1" class:hidden={!vm.hasAmmoTypes}>
    <div class="flex items-center justify-between gap-2">
      <span id="ammo-type-label" class="text-[var(--muted-foreground)]">{vm.ammoTypeLabel}</span>
      <span id="ammo-profile-badge" class="font-mono text-[var(--muted-foreground)]">
        {vm.ammoProfileBadge}
      </span>
    </div>
    <div
      id="ammo-type-group"
      class={`grid rounded border border-[var(--border)] overflow-hidden ${
        vm.ammoButtons.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
      }`}
    >
      {#each vm.ammoButtons as btn, idx (btn.id)}
        {@const cols = vm.ammoButtons.length === 3 ? 3 : 2}
        <button
          type="button"
          data-ammotype={btn.id}
          title={btn.title}
          disabled={btn.disabled}
          aria-pressed={btn.active}
          onclick={() => onSelectAmmoType(btn.id)}
          class={loadButtonClass(idx, cols, btn.active, btn.disabled)}
        >{btn.label}</button>
      {/each}
    </div>
    <p
      id="ammo-load-note"
      class="text-[var(--warning)] leading-snug"
      class:hidden={!vm.ammoLoadNote}
    >{vm.ammoLoadNote}</p>
  </div>

  <div class="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1 border-t border-[var(--card-border)] font-mono tabular-nums">
    <div class="flex items-center justify-between">
      <span class="text-[var(--muted-foreground)]">Velocity</span>
      <span id="telem-vel">{vm.velText}</span>
    </div>
    <div class="flex items-center justify-between">
      <span class="text-[var(--muted-foreground)]">Mach</span>
      <span id="telem-mach">{vm.machText}</span>
    </div>
    <div class="flex items-center justify-between">
      <span class="text-[var(--muted-foreground)]">Energy</span>
      <span id="telem-energy">{vm.energyText}</span>
    </div>
    <div class="flex items-center justify-between">
      <span class="text-[var(--muted-foreground)]">Shock Cone</span>
      <span id="telem-cone">{vm.coneText}</span>
    </div>
    <div class="col-span-2 flex items-center justify-between pt-0.5 border-t border-[var(--card-border)]">
      <span id="telem-drop-label" class="text-[var(--muted-foreground)]">{vm.dropLabel}</span>
      <span id="telem-drop">{vm.dropText}</span>
    </div>
  </div>
</div>
