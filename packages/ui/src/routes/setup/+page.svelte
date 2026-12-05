<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import SetupStatus from '#lib/components/SetupStatus/SetupStatus.svelte';
  import SpeechTest from '#lib/components/SpeechTest/SpeechTest.svelte';
  import { appStores } from '#lib/app-context.js';
  import { deriveCheckRows } from '#lib/core/setup.js';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const { status: statusStore, voiceCheck } = appStores();

  const status = $derived(statusStore.status);
  const rows = $derived(status === null ? null : deriveCheckRows(status));

  onMount(() => {
    // The layout's status dates from the app's first page load; this page needs the current one.
    void statusStore.refresh();
    return () => voiceCheck.stop();
  });

  // Speech arrived: the voice row has something new to say.
  $effect(() => {
    if (voiceCheck.phase === 'heard') untrack(() => void statusStore.refresh());
  });

  async function isSessionRunning(): Promise<boolean> {
    await statusStore.refresh();
    return statusStore.status?.session.current != null;
  }
</script>

<svelte:head>
  <title>Setup · Speech Capture</title>
</svelte:head>

<section class="part" aria-labelledby="status-heading">
  <h2 id="status-heading">Status</h2>
  <SetupStatus {rows} reachable={statusStore.reachable} onRefresh={() => statusStore.refresh()} />
</section>

<section class="part" aria-labelledby="test-heading">
  <h2 id="test-heading">Speech test</h2>
  <SpeechTest
    phase={voiceCheck.phase}
    via={voiceCheck.via}
    entries={voiceCheck.entries}
    reconnecting={voiceCheck.reconnecting}
    failure={voiceCheck.failure}
    local={data.local}
    input={status?.input.native ?? null}
    port={status?.tcp.port ?? null}
    version={status?.bridge.version ?? null}
    onListen={() => void voiceCheck.start('manual')}
    onSendKeys={() => void voiceCheck.start('keys')}
    onStop={() => voiceCheck.stop()}
    {isSessionRunning}
  />
</section>
