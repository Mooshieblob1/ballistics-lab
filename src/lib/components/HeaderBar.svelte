<script lang="ts">
  import type { ThemeMode } from '$lib/state/labStore.svelte.js';

  interface Props {
    theme: ThemeMode;
    onToggleTheme: () => void;
  }

  let { theme, onToggleTheme }: Props = $props();
</script>

<header class="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
  <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
    <h1 class="text-sm font-semibold tracking-tight text-[var(--foreground)] m-0">
      Ballistics, Gas Dynamics &amp; RPM Lab
    </h1>
    <span class="font-mono text-[var(--muted-foreground)]">
      40 weapons &#183; 35 CAD cutaways &#183; Rust WASM + Web Audio DSP
    </span>
  </div>
  <div class="flex items-center gap-2">
    <button
      id="btn-theme"
      type="button"
      aria-pressed={theme === 'light'}
      onclick={onToggleTheme}
      class="px-2.5 py-1.5 sm:py-1 rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer transition"
    >
      {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
    </button>
    <a
      href="https://github.com/Mooshieblob1/ballistics-lab"
      target="_blank"
      rel="noopener noreferrer"
      class="px-2.5 py-1.5 sm:py-1 rounded border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition no-underline"
    >GitHub</a>
  </div>
</header>
