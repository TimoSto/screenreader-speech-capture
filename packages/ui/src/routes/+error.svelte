<script lang="ts">
  import { page } from '$app/state';
</script>

<!-- What SvelteKit's own error page shows, with a title: `app.html` has none to fall back on. -->
<svelte:head>
  <title>{page.status} · Speech Capture</title>
</svelte:head>

<h1>{page.status}</h1>
<p>{page.error?.message}</p>
