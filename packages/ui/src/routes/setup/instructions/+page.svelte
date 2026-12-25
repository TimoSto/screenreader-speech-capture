<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import ScreenReaderSteps from '#lib/components/ScreenReaderSteps/ScreenReaderSteps.svelte';
  import TestMachineInstructions from '#lib/components/TestMachineInstructions/TestMachineInstructions.svelte';
  import UpdateInstructions from '#lib/components/UpdateInstructions/UpdateInstructions.svelte';
  import VoiceInstructions from '#lib/components/VoiceInstructions/VoiceInstructions.svelte';
  import { appStores } from '#lib/app-context.js';
  import {
    bridgeAddress,
    DEFAULT_HTTP_PORT,
    listensOnLoopbackOnly,
  } from '#lib/core/instructions.js';
  import { SCREEN_READER_ID } from '#lib/core/setup.js';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const { status: statusStore, clipboard } = appStores();

  const status = $derived(statusStore.status);
  const httpPort = $derived(data.http?.port ?? DEFAULT_HTTP_PORT);
  const copy = (text: string) => clipboard.copy(text);

  // The layout's status dates from the app's first page load; the steps need the current values.
  onMount(() => void statusStore.refresh());
</script>

<svelte:head>
  <title>Setup instructions · Screenreader Speech Capture</title>
</svelte:head>

<section class="part" aria-labelledby="voice-heading">
  <h2 id="voice-heading">Socket voice</h2>
  <VoiceInstructions
    tcp={status?.tcp ?? null}
    version={status?.bridge.version ?? null}
    onCopy={copy}
  />
</section>

<section class="part" aria-labelledby={SCREEN_READER_ID}>
  <!-- Focusable: the check's links jump here. -->
  <h2 id={SCREEN_READER_ID} tabindex="-1">Screen reader</h2>
  <ScreenReaderSteps tcp={status?.tcp ?? null} version={status?.bridge.version ?? null} />
</section>

<section class="part" aria-labelledby="machine-heading">
  <h2 id="machine-heading">Test machine</h2>
  <TestMachineInstructions
    address={bridgeAddress(page.url, httpPort, data.host)}
    local={data.local}
    loopbackOnly={data.http !== null && listensOnLoopbackOnly(data.http.host)}
    {httpPort}
    playwright={status?.playwright ?? null}
    version={status?.bridge.version ?? null}
    onCopy={copy}
  />
</section>

<section class="part" aria-labelledby="update-heading">
  <h2 id="update-heading">Update the bridge</h2>
  <UpdateInstructions version={status?.bridge.version ?? null} onCopy={copy} />
</section>
