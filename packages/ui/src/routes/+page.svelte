<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import LoopbackBanner from '#lib/components/LoopbackBanner/LoopbackBanner.svelte';
  import SpeechLog from '#lib/components/SpeechLog/SpeechLog.svelte';
  import SessionsPane from '#lib/components/SessionsPane/SessionsPane.svelte';
  import { appStores } from '#lib/composition.js';
  import { scopeAfterDelete, selectedScope, type SessionScope } from '#lib/core/sessions.js';
  import {
    canAddMarker,
    canClearSpeech,
    canDeleteSession,
    isLiveScope,
    logHeading,
  } from '#lib/core/speech.js';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const {
    sessions: sessionsStore,
    speech: speechStore,
    sessionsPane: sessionsPaneStore,
  } = appStores();

  // The list the load read (`+page.server.ts`), already while rendering: the stores are per
  // request, so the server's HTML has the sessions and the first browser render matches it.
  untrack(() => sessionsStore.seed(data.sessions, data.now));
  const list = $derived({
    sessions: sessionsStore.sessions,
    currentId: sessionsStore.currentId,
    outsideEntries: sessionsStore.outsideEntries,
  });
  const now = $derived(sessionsStore.now);

  // The URL names the selected session (or `none`, the speech outside any session); without it the
  // pane follows the current session, and with no current session it shows the speech outside.
  const selectedId = $derived(
    selectedScope(page.url.searchParams.get('session'), list.sessions, list.currentId),
  );

  const heading = $derived(logHeading(selectedId, list.sessions));
  const canMark = $derived(canAddMarker(selectedId, list.currentId));
  const canClear = $derived(canClearSpeech(selectedId, list.currentId));
  const canDelete = $derived(canDeleteSession(selectedId, list.currentId));

  onMount(() => {
    sessionsPaneStore.init();
    return sessionsStore.init();
  });

  // The log follows the selected scope; it only runs in the browser (effects never run on the
  // server). Whether the scope is live is read once, when it opens: a session that ends while it
  // is shown keeps what it has, and is read as an ended one the next time it is selected.
  $effect(() =>
    speechStore.open(
      selectedId,
      untrack(() => isLiveScope(selectedId, list.currentId)),
    ),
  );

  function select(id: SessionScope | null): Promise<void> {
    // Always spelled out, even for the current session: a clean URL only follows the current
    // session, so it would jump to the speech outside once that session ends.
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    return goto(id === null ? resolve('/') : `${resolve('/')}?session=${id}`, { reset: false });
  }

  async function end(): Promise<void> {
    const ended = list.currentId;
    await sessionsStore.end();
    // A session without entries is dropped by the bridge: don't leave its id in the URL.
    if (ended !== null && !list.sessions.some((session) => session.id === ended)) {
      await select(null);
    }
  }

  async function clear(): Promise<void> {
    await speechStore.clear(selectedId);
    // The table empties through the feed; the counts in the list don't wait for the next poll.
    await sessionsStore.refresh();
  }

  async function remove(): Promise<void> {
    if (typeof selectedId !== 'number') return;
    const next = scopeAfterDelete(selectedId, list.sessions);
    await sessionsStore.delete(selectedId);
    // Without a neighbour the URL is dropped, and the pane follows the current session (or the
    // speech outside any session).
    await select(next);
  }

  async function start(name: string, run: string | null): Promise<void> {
    const started = await sessionsStore.start(name, run);
    await select(started.id); // pinned in the URL, so it stays selected after it ends
  }
</script>

<svelte:head>
  <title>Monitor · Speech Capture</title>
</svelte:head>

<div class="monitor">
  <!-- The page's heading, only for screen readers, as in `Pane`: the panes name themselves. -->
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
      onSelect={(id: SessionScope) => void select(id)}
      onStart={start}
      onEnd={end}
    />
  </div>
  <div class="log">
    {#if data.local}
      <LoopbackBanner />
    {/if}
    <div class="log-body">
      <SpeechLog
        {heading}
        local={data.local}
        entries={speechStore.entries}
        connection={speechStore.connection}
        {canMark}
        onAddMarker={(label: string) => speechStore.addMarker(label)}
        {canClear}
        onClear={clear}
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
    min-height: 0;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
