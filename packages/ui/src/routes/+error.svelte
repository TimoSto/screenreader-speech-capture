<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import ErrorPage from '#lib/components/ErrorPage/ErrorPage.svelte';
</script>

<!-- A title of its own: `app.html` has none to fall back on. -->
<svelte:head>
  <title>{page.status === 404 ? 'Page not found' : 'Error'} · Screenreader Speech Capture</title>
</svelte:head>

<ErrorPage status={page.status} message={page.error?.message} homeHref={resolve('/')} />
