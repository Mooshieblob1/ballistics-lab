<script lang="ts">
  import { page } from '$app/state';
</script>

<main class="max-w-md mx-auto mt-12 p-5 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-3 text-xs">
  <h1 class="text-sm font-semibold text-[var(--foreground)] m-0">
    {page.status} {page.status === 404 ? 'Page Not Found' : 'Unexpected Error'}
  </h1>
  <p class="text-[var(--muted-foreground)] leading-relaxed m-0">
    {page.error?.message || 'The requested ballistics lab route could not be found.'}
  </p>
  <div>
    <a
      href="/"
      class="inline-flex items-center px-3 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] text-[var(--primary)] hover:bg-[var(--secondary)] transition no-underline"
    >Return to Ballistics Lab</a>
  </div>
</main>
