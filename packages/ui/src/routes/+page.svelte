<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import LoopbackBanner from '#lib/components/LoopbackBanner/LoopbackBanner.svelte';
  import SpeechLog from '#lib/components/SpeechLog/SpeechLog.svelte';
  import SessionsPane from '#lib/components/SessionsPane/SessionsPane.svelte';
  import { appStores } from '#lib/app-context.js';
  import { selectedScope, type SessionScope } from '#lib/core/sessions.js';
  import { createMonitor } from '#lib/stores/monitor.svelte.js';
  import {
    canAddMarker,
    canClearSpeech,
    canDeleteSession,
    canPauseLog,
    isLiveScope,
    localLogState,
    logHeading,
  } from '#lib/core/speech.js';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const {
    sessions: sessionsStore,
    speech: speechStore,
    sessionsPane: sessionsPaneStore,
    status: statusStore,
  } = appStores();

  // The list the load read (`+page.server.ts`), already while rendering: the stores are per
  // request, so the server's HTML has the sessions and the first browser render matches it.
  untrack(() => {
    sessionsStore.seed(data.sessions);
    sessionsPaneStore.seed(data.paneCollapsed);
  });
  const list = $derived({
    sessions: sessionsStore.sessions,
    currentId: sessionsStore.currentId,
    outsideEntries: sessionsStore.outsideEntries,
  });
  const now = $derived(sessionsStore.now);

  // The URL names the selected session (or `none`, the speech outside any session); without it the
  // pane follows the current session, and with no current session it shows the speech outside.
  const requested = $derived(page.url.searchParams.get('session'));

  // A paused log keeps its scope, so a session that starts meanwhile doesn't replace what is being
  // read; choosing another one (a new URL) does.
  let pin = $state.raw<{ requested: string | null; scope: SessionScope } | null>(null);
  const selectedId = $derived(
    speechStore.paused && pin !== null && pin.requested === requested
      ? pin.scope
      : selectedScope(requested, list.sessions, list.currentId),
  );

  function pause(): void {
    pin = { requested, scope: selectedId };
    speechStore.pause();
  }

  const heading = $derived(logHeading(selectedId, list.sessions));
  const canMark = $derived(canAddMarker(selectedId, list.currentId));
  const canClear = $derived(canClearSpeech(selectedId, list.currentId));
  const canDelete = $derived(canDeleteSession(selectedId, list.currentId));

  const canPause = $derived(canPauseLog(selectedId, list.currentId, speechStore.connection));

  onMount(() => sessionsStore.init());

  // The log follows the selected scope; it only runs in the browser (effects never run on the
  // server). Whether the scope is live is read once, when it opens: a session that ends while it
  // is shown keeps its rows, and the effect below finishes its log.
  $effect(() =>
    speechStore.open(
      selectedId,
      untrack(() => isLiveScope(selectedId, list.currentId)),
    ),
  );

  // After the effect above, so a newly selected scope is already open: `finish` only acts on one
  // that was opened live.
  const live = $derived(isLiveScope(selectedId, list.currentId));
  $effect(() => {
    if (!live) untrack(() => speechStore.finish());
  });

  function select(id: SessionScope | null): Promise<void> {
    // Always spelled out, even for the current session: a clean URL only follows the current
    // session, so it would jump to the speech outside once that session ends.
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    return goto(id === null ? resolve('/') : `${resolve('/')}?session=${id}`, { reset: false });
  }

  const monitor = createMonitor(sessionsStore, speechStore, select);

  async function remove(): Promise<void> {
    await monitor.remove(selectedId);
    // A pause would keep showing the deleted session if the URL didn't change.
    speechStore.resume();
  }
</script>

<svelte:head>
  <title>Monitor · Screenreader Speech Capture</title>
</svelte:head>

<div class="monitor">
  <!-- The page's heading, only for screen readers, as in `Pane`: the panes have headings of
    their own. -->
  <h1 class="visually-hidden">Monitor</h1>
  <!-- Not an `aside`: the pane is a region of its own, and a complementary landmark inside `main`
       would only be a second, unnamed one around it. -->
  <div class="sessions" class:collapsed={sessionsPaneStore.collapsed}>
    <SessionsPane
      collapsed={sessionsPaneStore.collapsed}
      onToggleCollapse={() => sessionsPaneStore.toggle()}
      sessions={list.sessions}
      currentId={list.currentId}
      outsideEntries={list.outsideEntries}
      {selectedId}
      {now}
      reachable={sessionsStore.reachable}
      loaded={sessionsStore.loaded}
      onSelect={(id: SessionScope) => void select(id)}
      onStart={(name: string, run: string | null) => monitor.start(name, run)}
      onEnd={(id: number) => monitor.end(id)}
      onClearAll={() => monitor.clearAll()}
    />
  </div>
  <div class="log">
    {#if data.local}
      <LoopbackBanner
        version={statusStore.status?.bridge.version ?? null}
        log={localLogState(speechStore.connection, speechStore.paused)}
      />
    {/if}
    <div class="log-body">
      <SpeechLog
        scope={selectedId}
        {heading}
        local={data.local}
        entries={speechStore.entries}
        gaps={speechStore.gaps}
        gapPending={speechStore.gapPending}
        olderHidden={speechStore.olderHidden}
        onRetry={() => speechStore.retry(isLiveScope(selectedId, list.currentId))}
        connection={speechStore.connection}
        paused={speechStore.paused}
        newer={speechStore.newer}
        {canPause}
        onPause={pause}
        onResume={() => speechStore.resume()}
        bridgeNow={() => sessionsStore.bridgeNow()}
        {canMark}
        onAddMarker={(label: string) => speechStore.addMarker(label)}
        {canClear}
        onClear={() => monitor.clear(selectedId)}
        {canDelete}
        onDelete={remove}
      />
    </div>
  </div>
</div>

<style>
  /* The same gap above as below, and the one the rail keeps above its active item, so the pane
     starts level with it. */
  .monitor {
    display: flex;
    gap: 16px;
    align-items: stretch;
    height: 100%;
    padding: var(--app-gutter) 0;
  }

  .sessions {
    flex: none;
    width: var(--app-sessions-width);
    min-height: 0;
    transition: width 200ms ease;
  }

  .sessions.collapsed {
    width: var(--app-sessions-collapsed-width);
  }

  @media (prefers-reduced-motion: reduce) {
    .sessions {
      transition: none;
    }
  }

  .log {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    min-height: 0;
  }

  /* The log fills what the banner (when there is one) leaves. */
  .log-body {
    flex: 1;
    /* In a window just too large for the compact layout, `main` scrolls instead. */
    min-height: 15rem;
  }

  /* The compact layout (`+layout.svelte`): the sessions above the log, each as high as it needs. */
  @media (width < 800px), (height < 500px) {
    .monitor {
      flex-direction: column;
      height: auto;
    }

    .sessions,
    .sessions.collapsed {
      display: flex;
      flex-direction: column;
      width: auto;
      /* Its list scrolls, so that many sessions don't push the log far down. */
      max-height: min(16rem, 100svh - 24px);
      transition: none;
    }

    .log,
    .log-body {
      flex: none;
    }
  }
</style>
