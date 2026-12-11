<script lang="ts">
  interface Props {
    actionLabel: string;
    cycleReadout: string;
    cutawayEnabled: boolean;
    xrayStacked: boolean;
    simCanvas: HTMLCanvasElement | null;
    xrayCanvas: HTMLCanvasElement | null;
    onToggleCutaway: () => void;
    onBeginHoldFire: () => void;
    onEndHoldFire: () => void;
  }

  let {
    actionLabel,
    cycleReadout,
    cutawayEnabled,
    xrayStacked,
    simCanvas = $bindable(),
    xrayCanvas = $bindable(),
    onToggleCutaway,
    onBeginHoldFire,
    onEndHoldFire
  }: Props = $props();

  function handleSimPointerDown(e: PointerEvent & { currentTarget: HTMLCanvasElement }): void {
    if (e.pointerType === 'touch') return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    onBeginHoldFire();
  }
</script>

<div class="bg-[var(--card)] border border-[var(--border)] rounded-lg p-2 space-y-2">
  <div class="relative w-full h-[290px] sm:h-[310px] rounded-md border border-[var(--card-border)] overflow-hidden cursor-crosshair">
    <canvas
      id="sim-canvas"
      bind:this={simCanvas}
      tabindex="0"
      onpointerdown={handleSimPointerDown}
      onpointerup={onEndHoldFire}
      onpointerleave={onEndHoldFire}
      onpointercancel={onEndHoldFire}
      oncontextmenu={(e) => e.preventDefault()}
      class="block w-full h-full touch-pan-y focus:outline-none"
    ></canvas>
  </div>

  <div class="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
    <div class="flex flex-wrap items-center gap-2">
      <span class="font-semibold text-[var(--foreground)]">Action &amp; Suppressor X-Ray Cutaway</span>
      <span
        id="xray-action-badge"
        class="px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] font-mono"
      >{actionLabel}</span>
    </div>
    <div class="flex items-center gap-2 font-mono">
      <span id="xray-cycle-readout" class="text-[var(--muted-foreground)]">{cycleReadout}</span>
      <button
        id="btn-xray-toggle"
        type="button"
        aria-pressed={cutawayEnabled}
        onclick={onToggleCutaway}
        class={`px-2 py-0.5 rounded border hover:border-[var(--primary)] cursor-pointer transition ${
          cutawayEnabled
            ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
            : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--border)]'
        }`}
      >{cutawayEnabled ? 'Cutaway X-Ray [X]: ON' : 'Cutaway X-Ray [X]: OFF'}</button>
    </div>
  </div>

  <div
    id="xray-panel"
    class="relative w-full h-[235px] sm:h-[275px] rounded-md border border-[var(--card-border)] overflow-hidden"
    class:hidden={!cutawayEnabled}
    class:xray-stacked={xrayStacked}
  >
    <canvas
      id="xray-canvas"
      bind:this={xrayCanvas}
      class="block w-full h-full touch-pan-y"
    ></canvas>
  </div>
</div>
