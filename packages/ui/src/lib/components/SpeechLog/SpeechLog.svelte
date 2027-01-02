<script lang="ts">
  import '@material/web/button/filled-tonal-button.js';
  import '@material/web/icon/icon.js';
  import '@material/web/iconbutton/icon-button.js';
  import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
  import { OUTSIDE_SESSIONS, type SessionScope } from '#lib/core/sessions.js';
  import { localLogState, type FeedState } from '#lib/core/speech.js';
  import ClearSpeechDialog from './ClearSpeechDialog.svelte';
  import DeleteSessionDialog from './DeleteSessionDialog.svelte';
  import MarkerDialog from './MarkerDialog.svelte';
  import { untrack } from 'svelte';
  import SpeechTable from './SpeechTable.svelte';

  type Props = {
    /** What the log shows. It changes by itself when the page follows the current session. */
    scope: SessionScope;
    /** `Checkout flow #3`, or `Records outside sessions`. */
    heading: string;
    /**
     * The page is opened on the screen reader's own machine: the screen reader would read new
     * rows, and that speech would be logged again. The rows are hidden from it while they can
     * still grow (`localLogState`).
     */
    local?: boolean;
    /** Oldest first. */
    entries: readonly SpeechEntryDto[];
    /** `seq`s of the entries a gap row precedes (the bridge no longer had what came before). */
    gaps?: readonly number[];
    /** A gap came after the last entry; its row shows at the end. */
    gapPending?: boolean;
    /** Older entries were dropped from the log. */
    olderHidden?: boolean;
    connection: FeedState;
    /** The rows are kept as they are; new ones show when the log resumes. */
    paused?: boolean;
    /** Entries that arrived since the pause. */
    newer?: number;
    /** Whether the log can be paused (see `canPauseLog`). A paused one can always resume. */
    canPause?: boolean;
    onPause?: () => void;
    onResume?: () => void;
    /** Loads the log again after it failed. */
    onRetry: () => void;
    /** The bridge's clock (epoch ms), to tell which rows just arrived. */
    bridgeNow?: () => number;
    /** Whether a marker added now shows up in this log (see `canAddMarker`). */
    canMark: boolean;
    /** Rejects with a message to show; resolves when the marker is in. */
    onAddMarker: (label: string) => Promise<void>;
    /** Whether the shown scope is an ended session that can be deleted (see `canDeleteSession`). */
    canDelete: boolean;
    /** Whether the shown scope can be cleared: the current session, or the speech outside sessions. */
    canClear: boolean;
    /** Rejects with a message to show; resolves when the speech is cleared. */
    onClear: () => Promise<void>;
    /** Rejects with a message to show; resolves when the session is deleted. */
    onDelete: () => Promise<void>;
  };

  let {
    scope,
    heading,
    local = false,
    entries,
    gaps = [],
    gapPending = false,
    olderHidden = false,
    connection,
    paused = false,
    newer = 0,
    canPause = false,
    onPause,
    onResume,
    onRetry,
    bridgeNow,
    canMark,
    onAddMarker,
    canDelete,
    onDelete,
    canClear,
    onClear,
  }: Props = $props();

  /** The rows are kept from the screen reader: read, they would become new rows without end. */
  const hidden = $derived(local && localLogState(connection, paused) === 'hidden');

  const pauseLabel = $derived(paused ? 'Resume log' : 'Pause log');

  let markerOpen = $state(false);
  let deleteOpen = $state(false);
  let clearOpen = $state(false);

  // "Clear" and "Delete" act on the scope shown when confirmed, so an open question about another
  // scope is withdrawn. Done before the DOM update, so the dialog never shows the new heading. Read
  // through a `$derived`, so the effect only runs when the scope changes.
  const shownScope = $derived(scope);
  $effect.pre(() => {
    void shownScope;
    clearOpen = false;
    deleteOpen = false;
  });

  // A dialog whose action is no longer offered closes, and doesn't come back with the next offer.
  $effect.pre(() => {
    if (!canMark) markerOpen = false;
    if (!canClear) clearOpen = false;
    if (!canDelete) deleteOpen = false;
  });

  let headingElement: HTMLElement | undefined = $state();
  let pauseButton: HTMLElement | undefined = $state();

  // The pause button goes away when the shown session has ended, or when its paused log resumes:
  // the heading takes the focus from it, before the DOM update drops it to the page.
  const pausable = $derived(canPause || paused);
  $effect.pre(() => {
    if (pausable || !pauseButton) return;
    if (pauseButton.ownerDocument.activeElement === pauseButton) headingElement?.focus();
  });

  /** The toolbar button whose dialog was opened last: its action may disable it or take it away. */
  let opener: HTMLElement | null = null;

  function openDialog(event: Event, open: () => void): void {
    opener = event.currentTarget as HTMLElement;
    open();
  }

  /**
   * After "Clear speech" (now unavailable) or "Delete session" (gone with its session), the focus
   * would fall to the page, where a screen reader says nothing useful: the log's heading takes it,
   * and says which log is shown. Run when a dialog has closed and when the log changes, as either
   * may come first.
   */
  function keepFocus(): void {
    if (opener === null) return;
    const { activeElement: active, body } = opener.ownerDocument;
    // A closed dialog keeps the focus until it is hidden, unless the button it came from takes it.
    const dialog = active?.closest<HTMLElement & { open: boolean }>('md-dialog');
    const lost = active === null || active === body || active === opener || dialog?.open === false;
    if (!lost) {
      // In an open dialog the action may still come; anywhere else the user has moved on.
      if (!dialog) opener = null;
      return;
    }
    if (opener.isConnected && !(opener as HTMLElement & { disabled: boolean }).disabled) return;
    // Until a closing dialog has let go of the page, the heading can't take the focus: the dialog's
    // `closed` event tries again.
    headingElement?.focus();
    if (opener.ownerDocument.activeElement === headingElement) opener = null;
  }

  $effect(() => {
    void entries.length;
    void canClear;
    void canDelete;
    untrack(keepFocus);
  });

  /** Scrolled up further than this from the end, the log stops following new rows. */
  const FOLLOW_SLACK_PX = 48;

  let scroller: HTMLElement | undefined = $state();
  let following = $state(true);

  function onScroll(): void {
    if (!scroller) return;
    following =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= FOLLOW_SLACK_PX;
  }

  /**
   * How long "Connected again." stays in the status. Spoken by then, it is emptied, so reading the
   * log later doesn't come across it.
   */
  const RECONNECTED_KEPT_MS = 5000;

  /** The stream came back after it was lost: said, or a screen reader user never learns it. */
  let reconnected = $state(false);
  let lost = false;
  let reconnectedTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const back = connection === 'live' && lost;
    lost = connection === 'reconnecting';
    clearTimeout(reconnectedTimer);
    // Not read here, so writing it doesn't run this again.
    reconnected = back;
    if (back) reconnectedTimer = setTimeout(() => (reconnected = false), RECONNECTED_KEPT_MS);
  });
  $effect(() => () => clearTimeout(reconnectedTimer));

  /** The status's text: empty, without a blank, so that `:empty` keeps it out of the layout. */
  const statusText = $derived(
    connection === 'reconnecting'
      ? 'Connection lost, reconnecting…'
      : reconnected
        ? 'Connected again.'
        : '',
  );

  function retry(): void {
    // The button goes away with the failure.
    headingElement?.focus();
    onRetry();
  }

  function jumpToLatest(): void {
    following = true;
    scroller?.scrollTo({ top: scroller.scrollHeight });
    // The button goes away now: the focus goes to the log it scrolled, not to the page.
    scroller?.focus({ preventScroll: true });
  }

  // After the new row is in the DOM, stay at the end while following. An empty table is a new
  // scope (or a wipe): start following again.
  $effect(() => {
    if (entries.length === 0) following = true;
    if (following && scroller) scroller.scrollTop = scroller.scrollHeight;
  });
</script>

<!-- Not named by the heading: as a landmark of that name, a screen reader would say it twice. -->
<section class="log">
  <header>
    <!-- Takes the focus when the button of a log action is taken away (`keepFocus`). -->
    <h2 class="trunc" tabindex="-1" bind:this={headingElement} title={heading}>{heading}</h2>
    {#if canMark || canClear || canDelete || pausable}
      <div role="toolbar" aria-label="Log actions">
        {#if canMark}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <md-icon-button
            title="Add marker"
            aria-label="Add marker"
            onclick={(event: Event) => openDialog(event, () => (markerOpen = true))}
          >
            <md-icon aria-hidden="true">bookmark_add</md-icon>
          </md-icon-button>
        {/if}
        {#if canClear}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <md-icon-button
            title="Clear speech"
            aria-label="Clear speech"
            disabled={entries.length === 0}
            onclick={(event: Event) => openDialog(event, () => (clearOpen = true))}
          >
            <md-icon aria-hidden="true">delete_sweep</md-icon>
          </md-icon-button>
        {/if}
        {#if canDelete}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <md-icon-button
            title="Delete session"
            aria-label="Delete session"
            onclick={(event: Event) => openDialog(event, () => (deleteOpen = true))}
          >
            <md-icon aria-hidden="true">delete</md-icon>
          </md-icon-button>
        {/if}
        {#if pausable}
          <!-- Icon and name say what a press does. No pressed state: "Resume log, pressed" would
               sound as if it ran. Last, so the log is the next tab stop. -->
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <md-icon-button
            bind:this={pauseButton}
            title={pauseLabel}
            aria-label={pauseLabel}
            onclick={() => (paused ? onResume?.() : onPause?.())}
          >
            <md-icon aria-hidden="true">{paused ? 'play_arrow' : 'pause'}</md-icon>
          </md-icon-button>
        {/if}
      </div>
    {/if}
  </header>

  <!-- Draws the scroll area's focus ring: an outline of its own would be clipped by the log and
       covered by the table's sticky header. -->
  <div class="frame">
    <!-- Focusable so the keyboard can scroll it. Where its rows are hidden it is an application: a
         screen reader then passes the arrow keys on to scroll, instead of speaking at each press,
         which would be recorded as a new row. Elsewhere it stays a region, so the table can be
         read. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class="scroll"
      bind:this={scroller}
      onscroll={onScroll}
      role={hidden ? 'application' : 'region'}
      aria-label="Speech log"
      aria-live="off"
      tabindex="0"
    >
      <!-- Hidden here, not on the scroll area: a focused element is read despite `aria-hidden`. -->
      <div aria-hidden={hidden ? 'true' : undefined}>
        <!-- Always there, so its header row doesn't come and go while another scope loads. -->
        <SpeechTable {entries} {gaps} {gapPending} {olderHidden} {bridgeNow} />
        <!-- After a failed read the footer says so: what the scope holds isn't known. -->
        {#if entries.length === 0 && connection !== 'failed'}
          <div class="empty">
            <md-icon aria-hidden="true">mic</md-icon>
            {#if connection === 'ended'}
              <p class="title">No entries left</p>
              <p>This session's entries are no longer in the buffer.</p>
            {:else if connection === 'connecting'}
              <p class="title">Loading the speech…</p>
            {:else}
              <p class="title">No speech yet</p>
              <p>Make the screen reader speak.</p>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </div>

  <!-- Always there, and with it the status: a live region that comes with its text isn't
       announced. Without anything to show it takes no room. -->
  <footer
    class:idle={connection !== 'reconnecting' &&
      connection !== 'failed' &&
      !reconnected &&
      !paused &&
      following}
  >
    <p role="status" class="mono">{statusText}</p>
    {#if connection === 'failed'}
      <p role="alert" class="mono failed">The speech could not be loaded.</p>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <md-filled-tonal-button onclick={retry}>Try again</md-filled-tonal-button>
    {/if}
    {#if paused}
      <!-- Not in the status: the count would be announced each time it changes. -->
      <p class="mono">
        Log paused. {newer === 1 ? '1 new entry' : `${newer} new entries`}.
      </p>
    {/if}
    {#if !following}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <md-filled-tonal-button onclick={jumpToLatest}>
        <md-icon slot="icon" aria-hidden="true">arrow_downward</md-icon>
        Jump to latest
      </md-filled-tonal-button>
    {/if}
  </footer>
</section>

<!-- Always there, so a dialog that closes does so properly and gives the focus back. -->
<MarkerDialog open={markerOpen} onAdd={onAddMarker} onClose={() => (markerOpen = false)} />
<ClearSpeechDialog
  open={clearOpen}
  {heading}
  session={scope !== OUTSIDE_SESSIONS}
  {onClear}
  onClose={() => (clearOpen = false)}
  onClosed={keepFocus}
/>
<DeleteSessionDialog
  open={deleteOpen}
  {heading}
  {onDelete}
  onClose={() => (deleteOpen = false)}
  onClosed={keepFocus}
/>

<style>
  .log {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    border: 1px solid var(--md-sys-color-outline-variant);
    border-width: max(1px, var(--app-border-width));
    border-radius: var(--md-sys-shape-corner-large);
    background: var(--md-sys-color-surface-container-lowest);
  }

  header {
    box-sizing: border-box;
    flex: none;
    /* The icon button (40px) is only there in some scopes: always reserve its height, so the
       table doesn't jump when the selected session changes. */
    min-height: 64px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 16px 12px 8px 24px;
  }

  h2 {
    flex: 1;
    min-width: 0;
    margin: 0;
    color: var(--md-sys-color-on-surface);
    font-size: var(--md-sys-typescale-title-large-size);
    font-weight: 500;
    line-height: var(--md-sys-typescale-title-large-line-height);
  }

  .trunc {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .frame {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .scroll {
    container-type: inline-size;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .scroll:focus-visible {
    outline: none;
  }

  .frame:has(> .scroll:focus-visible)::after {
    content: '';
    position: absolute;
    inset: 0;
    /* Above the sticky header. */
    z-index: 2;
    border: var(--md-sys-state-focus-indicator-thickness) solid var(--md-sys-color-secondary);
    pointer-events: none;
  }

  /* Hidden for a moment: while another scope's rows load there is no point in saying "No speech". */
  .empty {
    animation: reveal 0s 250ms backwards;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 96px 24px;
    color: var(--md-sys-color-on-surface-variant);
    text-align: center;
  }

  @keyframes reveal {
    from {
      visibility: hidden;
    }
  }

  .empty md-icon {
    --md-icon-size: 40px;
    font-size: 40px;
  }

  .empty p {
    margin: 4px 0 0;
    font-size: var(--md-sys-typescale-body-medium-size);
  }

  .empty .title {
    color: var(--md-sys-color-on-surface);
    font-size: var(--md-sys-typescale-title-medium-size);
    font-weight: 500;
  }

  footer {
    flex: none;
    display: flex;
    align-items: center;
    padding: 8px 12px 8px 24px;
    border-top: 1px solid var(--md-sys-color-outline-variant);
    background: var(--md-sys-color-surface-container-low);
  }

  footer.idle {
    padding: 0;
    border-top: 0;
  }

  footer p:empty {
    margin: 0;
  }

  /* At the right end, also while the status is empty. */
  footer md-filled-tonal-button {
    margin-left: auto;
  }

  footer p.failed {
    color: var(--md-sys-color-error);
  }

  footer p {
    margin: 0 12px 0 0;
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--app-mono-size);
  }

  /* The compact layout (`+layout.svelte`): the page scrolls, so nothing gives the log a height. */
  @media (width < 800px), (height < 500px) {
    .log {
      height: auto;
    }

    /* A height, not a minimum: growing with its rows, the log would never scroll, and new rows
       would be followed out of sight. Lower than the window, so the page can be scrolled beside it.
       `svh` doesn't change while a phone's address bar goes away. */
    .frame {
      flex: none;
      height: min(100svh - 24px, max(60svh, 10rem));
    }

    header {
      flex-wrap: wrap;
    }

    h2 {
      flex: 1 1 160px;
    }

    .trunc {
      overflow-wrap: anywhere;
      white-space: normal;
    }
  }
</style>
