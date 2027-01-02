<script lang="ts">
  import '@material/web/icon/icon.js';
  import '@material/web/iconbutton/icon-button.js';
  import type { SessionDto } from '@screenreader-speech-capture/shared';
  import { arrowNavigation } from '#lib/components/arrow-navigation.js';
  import ListItem from '#lib/components/ListItem/ListItem.svelte';
  import { hasSpeech, OUTSIDE_SESSIONS, type SessionScope } from '#lib/core/sessions.js';
  import ClearAllDialog from './ClearAllDialog.svelte';
  import EndSessionDialog from './EndSessionDialog.svelte';
  import SessionRow from './SessionRow.svelte';
  import StartSessionDialog from './StartSessionDialog.svelte';

  type Props = {
    /** Newest first. */
    sessions: SessionDto[];
    currentId: number | null;
    /** Entries in the buffer recorded outside any session. */
    outsideEntries: number;
    /** The session the log shows, or `'none'` for the speech outside any session. */
    selectedId: SessionScope;
    /** Epoch ms, for the duration of the live session. */
    now: number;
    /** Whether the last read of the list got an answer. */
    reachable: boolean;
    /** Whether a list was read yet; until then an empty `sessions` says nothing. */
    loaded: boolean;
    /** Only the header buttons show; the list and the heading are hidden. */
    collapsed?: boolean;
    onToggleCollapse?: () => void;
    onSelect: (id: SessionScope) => void;
    onStart: (name: string, run: string | null) => Promise<void>;
    /** Ends the session `id`, if it is still the current one. */
    onEnd: (id: number) => Promise<void>;
    /** Wipes all speech and all ended sessions; the current session stays, empty. */
    onClearAll: () => Promise<void>;
  };

  let {
    sessions,
    currentId,
    outsideEntries,
    selectedId,
    now,
    reachable,
    loaded,
    collapsed = false,
    onToggleCollapse,
    onSelect,
    onStart,
    onEnd,
    onClearAll,
  }: Props = $props();

  let startOpen = $state(false);
  let endOpen = $state(false);
  let clearAllOpen = $state(false);
  let headingElement = $state<HTMLElement>();

  // Runs once the "Clear all" dialog is gone, the first moment the heading can take the focus.
  // A disabled button can't have it back, and it would fall to the page.
  function keepFocus(): void {
    if (!speechPresent) headingElement?.focus();
  }

  // The question is about the session that was current when it was asked: it is withdrawn once
  // another session, or none, is current (docs/usage/web-ui.md#context-pane). Read through a
  // `$derived`, so the effect only runs when the value changes.
  const shownCurrent = $derived(currentId);
  $effect.pre(() => {
    void shownCurrent;
    endOpen = false;
  });
  /** The height of the row pinned over the bottom of the list. */
  let pinnedHeight = $state(0);

  const toggleLabel = $derived(
    currentId === null ? 'Start a session' : `End session #${currentId}`,
  );

  const collapseLabel = $derived(collapsed ? 'Expand sessions' : 'Collapse sessions');

  const speechPresent = $derived(hasSpeech(sessions, outsideEntries));
  const endedSessions = $derived(sessions.filter((session) => session.id !== currentId).length);

  const entries = $derived(outsideEntries === 1 ? '1 entry' : `${outsideEntries} entries`);

  // Without a current session the speech outside grows, also with a screen reader's reading of
  // this row. With the count in its name, the row would be read again for each new entry, without
  // end; so it is left out then, as for a live session (`describeSession`).
  const outsideSpoken = $derived(
    ['Speech captured while no session was running', ...(currentId === null ? [] : [entries])].join(
      ', ',
    ),
  );
</script>

{#snippet subtitle()}
  <span>{entries}</span>
{/snippet}

<section aria-labelledby="sessions-heading" class:collapsed>
  <header>
    <!-- First, so it stays where it is when the pane collapses and the buttons stack. -->
    {#if onToggleCollapse}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <md-icon-button
        class="collapse"
        title={collapseLabel}
        aria-label={collapseLabel}
        aria-expanded={!collapsed}
        onclick={onToggleCollapse}
      >
        <md-icon aria-hidden="true">{collapsed ? 'left_panel_open' : 'left_panel_close'}</md-icon>
      </md-icon-button>
    {/if}
    <!-- Takes the focus when "Clear all speech" left its button disabled (`keepFocus`). -->
    <h2
      id="sessions-heading"
      class:visually-hidden={collapsed}
      tabindex="-1"
      bind:this={headingElement}
    >
      Sessions
    </h2>
    {#if !collapsed}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <md-icon-button
        title="Clear all speech"
        aria-label="Clear all speech"
        disabled={!speechPresent}
        onclick={() => (clearAllOpen = true)}
      >
        <md-icon aria-hidden="true">delete_sweep</md-icon>
      </md-icon-button>
    {/if}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <md-icon-button
      class={currentId === null ? 'start' : 'stop'}
      title={toggleLabel}
      aria-label={toggleLabel}
      onclick={() => (currentId === null ? (startOpen = true) : (endOpen = true))}
    >
      <md-icon aria-hidden="true">{currentId === null ? 'play_arrow' : 'stop'}</md-icon>
    </md-icon-button>
  </header>

  {#if collapsed}
    <!-- Only the header shows while collapsed. -->
  {:else}
    <!-- Not in the listbox, which holds options only. -->
    {#if !reachable}
      <p class="unreachable" role="alert">
        The bridge is not reachable.{loaded ? ' This is the last list that was read.' : ''}
      </p>
    {:else if loaded && sessions.length === 0}
      <p class="empty">No sessions in the buffer. Start one with the play button.</p>
    {/if}
    <!-- One selection, so one listbox and one tab stop, "Records outside sessions" included. No
         group around the session rows: a screen reader then reads the list like a native one, by
         its selected option
         (docs/implementation/decisions.md#the-ui-builds-its-own-lists-instead-of-using-md-list).
         The padding keeps a row that gets the focus from scrolling under the pinned one. -->
    <div
      class="listbox"
      role="listbox"
      aria-label="Session to show"
      style:scroll-padding-bottom="{pinnedHeight}px"
      {@attach arrowNavigation('[role="option"]', {
        singleTabStop: true,
        wrap: true,
        leftRight: true,
      })}
    >
      {#each sessions as session (session.id)}
        <SessionRow
          {session}
          {now}
          live={session.id === currentId}
          selected={session.id === selectedId}
          onSelect={() => onSelect(session.id)}
        />
      {/each}
      <!-- Pinned to the bottom of the list: not a session, so it stays out of the newest-first
           order. Always shown while expanded, so it doesn't vanish when a session starts. -->
      <div class="outside" bind:offsetHeight={pinnedHeight}>
        <ListItem
          title="Records outside sessions"
          shape="var(--md-sys-shape-corner-extra-large, 28px)"
          {subtitle}
          selected={selectedId === OUTSIDE_SESSIONS}
          description={outsideSpoken}
          onSelect={() => onSelect(OUTSIDE_SESSIONS)}
        />
      </div>
    </div>
  {/if}
</section>

<StartSessionDialog
  open={startOpen}
  running={currentId !== null}
  {onStart}
  onClose={() => (startOpen = false)}
/>
<EndSessionDialog
  open={endOpen}
  sessionId={currentId}
  entries={sessions.find((session) => session.id === currentId)?.entries ?? null}
  onEnd={() => (currentId === null ? Promise.resolve() : onEnd(currentId))}
  onClose={() => (endOpen = false)}
/>
<ClearAllDialog
  open={clearAllOpen}
  {endedSessions}
  live={currentId !== null}
  onClear={onClearAll}
  onClose={() => (clearAllOpen = false)}
  onClosed={keepFocus}
/>

<style>
  section {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    padding: 16px 12px;
    border: var(--app-border-width) solid var(--md-sys-color-outline);
    border-radius: var(--md-sys-shape-corner-extra-large);
    background: var(--md-sys-color-surface-container-low);
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    padding: 0 4px 8px 0;
  }

  /* The buttons stack; the section's 12px padding and the 72px strip keep the first one at the
     same x (and y) as when expanded. */
  section.collapsed {
    align-items: flex-start;
  }

  .collapsed header {
    flex-direction: column;
    padding: 0;
  }

  h2 {
    flex: 1;
    margin: 0 0 0 8px;
    font-size: var(--md-sys-typescale-title-medium-size, 16px);
    font-weight: 500;
  }

  .start {
    --md-icon-button-icon-color: var(--md-sys-color-primary);
    --md-icon-button-hover-icon-color: var(--md-sys-color-primary);
    --md-icon-button-focus-icon-color: var(--md-sys-color-primary);
  }

  .stop {
    --md-icon-button-icon-color: var(--md-sys-color-error);
    --md-icon-button-hover-icon-color: var(--md-sys-color-error);
    --md-icon-button-focus-icon-color: var(--md-sys-color-error);
  }

  /* The list scrolls itself: as it always holds the tab stop, Chromium doesn't make it one. */
  .listbox {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-height: 0;
    overflow-y: auto;
  }

  /* At the bottom of the list: pushed there under few (or no) rows, sticking there over many. */
  .outside {
    position: sticky;
    bottom: 0;
    z-index: 1;
    flex: none;
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px solid var(--md-sys-color-outline-variant);
    background: var(--md-sys-color-surface-container-low);
  }

  .empty,
  .unreachable {
    margin: 0;
    padding: 8px 16px;
    color: var(--md-sys-color-on-surface-variant);
  }

  .unreachable {
    color: var(--md-sys-color-error);
  }

  /* The compact layout (`+layout.svelte`): the pane is as wide as the page, but low. */
  @media (width < 800px), (height < 500px) {
    .collapsed header {
      flex-direction: row;
    }

    /* Pinned, it would cover most of the list. */
    .outside {
      position: static;
    }
  }
</style>
