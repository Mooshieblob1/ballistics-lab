<script lang="ts">
  interface Props {
    muted: boolean;
    volumePct: number;
    physicsStatus: string;
    onToggleMute: () => void;
    onSetVolumePct: (pct: number) => void;
    onResetSession: () => void;
  }

  let {
    muted,
    volumePct,
    physicsStatus,
    onToggleMute,
    onSetVolumePct,
    onResetSession
  }: Props = $props();
</script>

<div class="bg-[var(--card)] border border-[var(--border)] rounded-lg p-3 space-y-2.5 min-w-0">
  <div class="flex items-center justify-between gap-2">
    <span class="font-medium text-[var(--foreground)]">Audio &amp; Session</span>
    <button
      id="btn-reset"
      type="button"
      onclick={onResetSession}
      class="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
    >Reset Session</button>
  </div>

  <div class="flex items-center gap-2">
    <button
      id="btn-mute"
      type="button"
      aria-pressed={muted}
      onclick={onToggleMute}
      class={`px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] cursor-pointer shrink-0 ${
        muted ? 'text-[var(--error)]' : 'text-[var(--foreground)]'
      }`}
    >{muted ? 'Muted' : 'Mute'}</button>
    <label for="vol-slider" class="sr-only">Master volume</label>
    <input
      id="vol-slider"
      type="range"
      min="0"
      max="100"
      value={volumePct}
      oninput={(e) => onSetVolumePct(Number(e.currentTarget.value))}
      class="flex-1 min-w-0 accent-[var(--primary)] cursor-pointer"
    />
    <span id="vol-readout" class="font-mono tabular-nums text-[var(--muted-foreground)] w-9 text-right shrink-0">
      {volumePct}%
    </span>
  </div>

  <p id="physics-status" class="text-[var(--muted-foreground)] leading-snug min-h-[2.25rem]">
    {physicsStatus}
  </p>

  <div class="pt-1 border-t border-[var(--card-border)] text-[var(--muted-foreground)] flex flex-wrap gap-x-3 gap-y-1 font-mono">
    <span>[Space] Fire</span>
    <span>[S] Slow-Mo</span>
    <span>[X] Cutaway</span>
    <span>[G] Schlieren</span>
    <span>[B] Bounds</span>
  </div>
</div>
