<script lang="ts">
  import type { WeaponId } from '$lib/generated/index.js';
  import type { LabViewModel } from '$lib/state/labController.js';

  interface Props {
    vm: LabViewModel;
    onSelectWeapon: (id: WeaponId) => void;
    onBeginHoldFire: () => void;
    onEndHoldFire: () => void;
    onTriggerSingle: () => void;
    onTriggerBurst: () => void;
    onToggleAuto: () => void;
    onSliderInput: (sliderVal: number) => void;
    onSetRpm: (rpm: number) => void;
    onSetTimeScale: (scale: number) => void;
  }

  let {
    vm,
    onSelectWeapon,
    onBeginHoldFire,
    onEndHoldFire,
    onTriggerSingle,
    onTriggerBurst,
    onToggleAuto,
    onSliderInput,
    onSetRpm,
    onSetTimeScale
  }: Props = $props();

  function formatScaleLabel(scale: number): string {
    return `${scale}x`;
  }

  function handleFirePointerDown(e: PointerEvent): void {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    onBeginHoldFire();
  }

  function handleWeaponChange(e: Event & { currentTarget: HTMLSelectElement }): void {
    onSelectWeapon(e.currentTarget.value as WeaponId);
  }

  function handleRpmInput(e: Event & { currentTarget: HTMLInputElement }): void {
    const val = Number(e.currentTarget.value);
    if (Number.isFinite(val) && val >= vm.minRpm && val <= vm.maxRpm) {
      onSetRpm(val);
    }
  }

  function handleRpmCommit(e: Event & { currentTarget: HTMLInputElement }): void {
    const val = Number(e.currentTarget.value);
    onSetRpm(Number.isFinite(val) ? val : vm.rpm);
    e.currentTarget.value = String(vm.rpm);
  }
</script>

<div class="bg-[var(--card)] border border-[var(--border)] rounded-lg p-3 space-y-2.5 min-w-0">
  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
    <div class="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto">
      <label class="flex items-center gap-1.5 text-[var(--muted-foreground)] min-w-0 w-full sm:w-auto">
        <span class="font-medium text-[var(--foreground)] shrink-0">Weapon</span>
        <select
          id="weapon-select"
          value={vm.weaponId}
          onchange={handleWeaponChange}
          class="px-2 py-1.5 min-h-[38px] sm:min-h-0 flex-1 sm:flex-none rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] sm:max-w-[220px] min-w-0 cursor-pointer focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
        >
          {#each vm.weaponGroups as group (group.label)}
            <optgroup label={group.label}>
              {#each group.items as item (item.id)}
                <option value={item.id}>{item.label}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </label>

      <div class="grid grid-cols-3 sm:flex sm:flex-wrap sm:items-center gap-1.5 w-full sm:w-auto">
        <button
          id="btn-fire"
          type="button"
          title={vm.fireTitle}
          onpointerdown={handleFirePointerDown}
          onpointerup={onEndHoldFire}
          onpointerleave={onEndHoldFire}
          onpointercancel={onEndHoldFire}
          oncontextmenu={(e) => e.preventDefault()}
          class="col-span-3 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded font-medium bg-[var(--primary)] text-[var(--primary-foreground)] hover:opacity-90 active:scale-[0.98] transition cursor-pointer touch-none"
        >
          <span
            id="fire-dot"
            class={`inline-block w-2 h-2 rounded-full bg-current opacity-85 ${vm.isFiring ? 'animate-pulse' : ''}`}
          ></span>
          <span>Hold to Fire</span>
        </button>

        <button
          id="btn-single"
          type="button"
          onclick={onTriggerSingle}
          class="inline-flex items-center justify-center px-2.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 rounded font-medium border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--secondary)] active:scale-[0.98] transition cursor-pointer"
        >
          Single
        </button>

        <button
          id="btn-burst"
          type="button"
          title={vm.burstTitle}
          onclick={onTriggerBurst}
          class="inline-flex items-center justify-center px-2.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 rounded font-medium border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--secondary)] active:scale-[0.98] transition cursor-pointer"
        >
          {vm.burstLabel}
        </button>

        <button
          id="btn-auto"
          type="button"
          aria-pressed={vm.isAuto}
          onclick={onToggleAuto}
          class={`inline-flex items-center justify-center px-2.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 rounded font-medium border hover:bg-[var(--secondary)] transition cursor-pointer ${
            vm.isAuto
              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
              : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--border)]'
          }`}
        >
          Auto
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2.5 min-w-0 w-full sm:w-auto">
      <div class="flex items-center gap-1.5 min-w-0 w-full sm:w-auto">
        <label for="rpm-slider" class="text-[var(--muted-foreground)] shrink-0">RPM</label>
        <input
          id="rpm-slider"
          type="range"
          min="0"
          max="1000"
          value={vm.rpmSliderValue}
          oninput={(e) => onSliderInput(Number(e.currentTarget.value))}
          class="flex-1 sm:flex-none sm:w-32 accent-[var(--primary)] cursor-pointer min-w-0"
        />
        <input
          id="rpm-input"
          type="number"
          min={vm.minRpm}
          max={vm.maxRpm}
          step="1"
          value={vm.rpm}
          aria-label="RPM value"
          oninput={handleRpmInput}
          onchange={handleRpmCommit}
          class="w-[68px] px-1.5 py-1 min-h-[36px] sm:min-h-0 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono tabular-nums text-right focus:outline-none focus:ring-1 focus:ring-[var(--primary)] shrink-0"
        />
      </div>

      <div id="timescale-group" class="flex flex-wrap gap-1 w-full sm:w-auto">
        {#each vm.timeScales as scale (scale)}
          {@const active = vm.timeScale === scale}
          <button
            type="button"
            data-scale={scale}
            aria-pressed={active}
            onclick={() => onSetTimeScale(scale)}
            class={`px-2.5 py-1.5 sm:px-2 sm:py-1 rounded border border-[var(--border)] font-mono cursor-pointer transition ${
              active
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                : 'bg-[var(--background)] text-[var(--foreground)]'
            }`}
          >{formatScaleLabel(scale)}</button>
        {/each}
      </div>
    </div>
  </div>
</div>
