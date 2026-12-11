<script lang="ts">
  import { onMount } from 'svelte';
  import AudioSessionCard from '$lib/components/AudioSessionCard.svelte';
  import BallisticsCard from '$lib/components/BallisticsCard.svelte';
  import CanvasStage from '$lib/components/CanvasStage.svelte';
  import FireControlBar from '$lib/components/FireControlBar.svelte';
  import HeaderBar from '$lib/components/HeaderBar.svelte';
  import SuppressorCard from '$lib/components/SuppressorCard.svelte';
  import { LabStore } from '$lib/state/labStore.svelte.js';

  const store = new LabStore();

  let simCanvas = $state<HTMLCanvasElement | null>(null);
  let xrayCanvas = $state<HTMLCanvasElement | null>(null);

  onMount(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;

    if (simCanvas && xrayCanvas) {
      store.init(simCanvas, xrayCanvas).then((fn) => {
        if (cancelled) {
          fn();
        } else {
          cleanup = fn;
        }
      });
    }

    return () => {
      cancelled = true;
      if (cleanup) cleanup();
    };
  });
</script>

<main class="max-w-5xl mx-auto space-y-3 min-w-0">
  <HeaderBar theme={store.theme} onToggleTheme={() => store.toggleTheme()} />

  {#if store.loadError}
    <div
      role="alert"
      class="bg-[var(--card)] border border-[var(--error)] rounded-lg p-3 text-xs text-[var(--error)]"
    >
      Failed to initialize Rust WASM ballistics engine: {store.loadError}
    </div>
  {/if}

  <FireControlBar
    vm={store.vm}
    onSelectWeapon={(id) => store.selectWeapon(id)}
    onBeginHoldFire={() => store.beginHoldFire()}
    onEndHoldFire={() => store.endHoldFire()}
    onTriggerSingle={() => store.triggerSingle()}
    onTriggerBurst={() => store.triggerBurst()}
    onToggleAuto={() => store.toggleAuto()}
    onSliderInput={(v) => store.setRpmFromSlider(v)}
    onSetRpm={(rpm) => store.setRpm(rpm)}
    onSetTimeScale={(s) => store.setTimeScale(s)}
  />

  <CanvasStage
    actionLabel={store.vm.actionLabel}
    cycleReadout={store.cycleReadout}
    cutawayEnabled={store.vm.cutawayEnabled}
    xrayStacked={store.vm.xrayStacked}
    bind:simCanvas
    bind:xrayCanvas
    onToggleCutaway={() => store.toggleCutaway()}
    onBeginHoldFire={() => store.beginHoldFire()}
    onEndHoldFire={() => store.endHoldFire()}
  />

  <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
    <SuppressorCard
      vm={store.vm}
      onSetSuppressorMode={(m) => store.setSuppressorMode(m)}
      onToggleCutaway={() => store.toggleCutaway()}
      onToggleSchlieren={() => store.toggleSchlieren()}
      onSetFluidBoundaryMode={(m) => store.setFluidBoundaryMode(m)}
      onSetWipeWetMode={(w) => store.setWipeWetMode(w)}
      onReplaceWipes={() => store.replaceWipes()}
      onRewetWipes={() => store.rewetWipes()}
    />

    <BallisticsCard
      vm={store.vm}
      onSetAmmoMode={(a) => store.setAmmoMode(a)}
      onSetRangeMeters={(r) => store.setRangeMeters(r)}
      onSelectAmmoType={(id) => store.selectAmmoType(id)}
    />

    <AudioSessionCard
      muted={store.vm.muted}
      volumePct={store.vm.volumePct}
      physicsStatus={store.vm.physicsStatus}
      onToggleMute={() => store.toggleMute()}
      onSetVolumePct={(p) => store.setVolumePct(p)}
      onResetSession={() => store.resetSession()}
    />
  </div>
</main>
