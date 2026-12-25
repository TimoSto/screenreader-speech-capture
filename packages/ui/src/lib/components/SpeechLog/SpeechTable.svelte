<script lang="ts">
  import '@material/web/icon/icon.js';
  import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
  import { formatReceivedTime, isErrorMarker, markerParts, MAX_ROWS } from '#lib/core/speech.js';

  type Props = {
    /** Oldest first. */
    entries: readonly SpeechEntryDto[];
    /** `seq`s of the entries a gap row comes before. */
    gaps?: readonly number[];
    /** A gap row after the last entry. */
    gapPending?: boolean;
    /** A row before the first entry: older ones are left out of the table. */
    olderHidden?: boolean;
    /** The bridge's clock (epoch ms), which `receivedAt` is from. */
    bridgeNow?: () => number;
  };

  let {
    entries,
    gaps = [],
    gapPending = false,
    olderHidden = false,
    bridgeNow = Date.now,
  }: Props = $props();

  const helpId = $props.id();

  /** What the long number in the seq column is: the "?" tooltip and the table's description. */
  const SEQ_HELP =
    "Seq is the entry's number in the API (since, --since). It is large because it starts at " +
    "the bridge's start time; only its order matters. Numbers can be skipped.";

  /** A row that arrived this recently gets the tint that fades out (see `--app-new-row-ms`). */
  const FRESH_MS = 2000;
  const fresh = (entry: SpeechEntryDto): boolean =>
    bridgeNow() - Date.parse(entry.receivedAt) < FRESH_MS;
</script>

<!-- Hidden: only read as the table's description, not as text of its own. -->
<p id={helpId} hidden>{SEQ_HELP}</p>

{#snippet gap()}
  <tr class="gap">
    <td colspan="3">Entries missing here: the bridge no longer has them.</td>
  </tr>
{/snippet}

<table aria-label="Speech" aria-describedby={helpId}>
  <thead>
    <tr>
      <th scope="col">Received</th>
      <th scope="col">Spoken text</th>
      <!-- Named by its label: Chromium reads the icon's ligature despite `aria-hidden`, and a
           screen reader repeats the column name while navigating. -->
      <th scope="col" class="seq" aria-label="Seq">
        <span class="seq-head">
          Seq
          <span class="help" title={SEQ_HELP} aria-hidden="true">
            <md-icon aria-hidden="true">help</md-icon>
          </span>
        </span>
      </th>
    </tr>
  </thead>
  <tbody>
    {#if olderHidden}
      <tr class="gap">
        <td colspan="3">
          Older entries are not shown: the log keeps the newest {MAX_ROWS} rows.
        </td>
      </tr>
    {/if}
    {#each entries as entry (entry.seq)}
      {#if gaps.includes(entry.seq)}
        {@render gap()}
      {/if}
      {@const error = isErrorMarker(entry)}
      <tr class:fresh={fresh(entry)} class:marker={entry.kind === 'marker'}>
        <td class="time mono">{formatReceivedTime(entry.receivedAt)}</td>
        <td class="text">
          {#if entry.kind === 'marker'}
            {@const { headline, details } = markerParts(entry.text)}
            <!-- An error marker (a failed test) differs in more than colour: its icon, and what a
                 screen reader hears. -->
            <span class="pill" class:error>
              <md-icon aria-hidden="true">{error ? 'error' : 'bookmark'}</md-icon>
              <!-- One text with the label: a hidden "Marker: " of its own loses its space at the
                   end of the flex item, and the screen reader reads "Marker:step 2". -->
              <span class="visually-hidden">{error ? 'Error marker' : 'Marker'}: {headline}</span>
              <span class="label mono" aria-hidden="true">{headline}</span>
            </span>
            {#if details}
              <div class="details mono">{details}</div>
            {/if}
          {:else}
            {entry.text}
          {/if}
        </td>
        <td class="seq mono"><span class="seq-text">#{entry.seq}</span></td>
      </tr>
    {/each}
    {#if gapPending}
      {@render gap()}
    {/if}
  </tbody>
</table>

<style>
  table {
    width: 100%;
    /* `collapse` would leave the borders of the sticky header behind when scrolling. */
    border-collapse: separate;
    border-spacing: 0;
  }

  thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 6px 12px;
    border-top: 1px solid var(--md-sys-color-outline-variant);
    border-bottom: 1px solid var(--md-sys-color-outline-variant);
    background: var(--md-sys-color-surface-container-low);
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--md-sys-typescale-label-small-size);
    font-weight: 500;
    letter-spacing: 0.5px;
    text-align: left;
    text-transform: uppercase;
  }

  thead th:first-child {
    padding-left: 24px;
  }

  th.seq,
  td.seq {
    padding-right: 24px;
    text-align: left;
  }

  /* The "?" is at the right end of the header cell, centred on the line of "Seq". */
  .seq-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
  }

  .help {
    display: flex;
    /* Taller than the header's text line: the negative margin keeps the row's height. */
    margin-block: -2px;
  }

  .help md-icon {
    --md-icon-size: 16px;
    font-size: var(--md-sys-typescale-body-large-size);
    /* The header's uppercase and letter spacing would break the ligature. */
    letter-spacing: normal;
    text-transform: none;
  }

  tbody tr:hover {
    background: var(--md-sys-color-surface-container);
  }

  td {
    padding: 7px 12px;
    vertical-align: baseline;
  }

  /* Time and seq are as wide as their text (seq is a 13-digit number); the text takes the rest. */
  td.time,
  td.seq {
    width: 1%;
    white-space: nowrap;
  }

  td.time {
    padding-left: 24px;
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--app-mono-size);
    line-height: var(--app-mono-line-height);
  }

  td.text {
    color: var(--md-sys-color-on-surface);
    font-size: var(--app-log-text-size);
    line-height: var(--app-log-text-line-height);
    overflow-wrap: anywhere;
  }

  td.seq {
    /* Not `outline`: on the light theme's log that is just under 4.5:1. */
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--md-sys-typescale-label-small-size);
  }

  tr.gap td {
    padding: 6px 24px;
    border-block: 1px dashed var(--md-sys-color-outline-variant);
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--md-sys-typescale-label-small-size);
    text-align: center;
  }

  tr.fresh {
    animation: fade-new calc(var(--app-new-row-ms) * 1ms) ease-out;
  }

  /* High-contrast themes: a left edge marks the new row too (the tint alone is a weak cue). */
  tr.fresh td:first-child {
    animation: fade-new-edge calc(var(--app-new-row-ms) * 1ms) ease-out;
  }

  @keyframes fade-new {
    from {
      background: var(--app-new-row);
    }
  }

  @keyframes fade-new-edge {
    from {
      box-shadow: inset calc(var(--app-border-width) * 2) 0 0 var(--md-sys-color-primary);
    }
  }

  /* In a narrow log the sequence number is the first thing to go (the log pane is the container).
     Out of sight only: the column stays in the table, so a screen reader reads the same log as in a
     wide window. Its contents leave the layout like `.visually-hidden`, and the empty cells take no
     room. */
  @container (max-width: 520px) {
    thead th:first-child,
    td.time {
      padding-left: 12px;
    }

    th.seq,
    td.seq {
      /* Not the 1% of a wide log, which keeps a few pixels. */
      width: 0;
      padding: 0;
    }

    td.seq {
      /* Keeps the hidden number in its row, inside the log's scroll area. */
      position: relative;
    }

    .seq-head,
    .seq-text {
      position: absolute;
      /* Inside its cell: beside it, the log would scroll sideways by a pixel. */
      right: 0;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    tr.fresh {
      animation: none;
    }
  }

  .pill {
    /* Contains the hidden "Marker:" label: outside, it escapes the log's scroll area and
       stretches the page. */
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-height: 24px;
    box-sizing: border-box;
    padding: 3px 8px 3px 4px;
    border-radius: 6px;
    background: var(--md-sys-color-tertiary-container);
    color: var(--md-sys-color-on-tertiary-container);
    font-size: var(--md-sys-typescale-body-small-size);
    font-weight: 500;
    line-height: var(--md-sys-typescale-body-small-line-height);
    vertical-align: middle;
  }

  .pill.error {
    background: var(--md-sys-color-error-container);
    color: var(--md-sys-color-on-error-container);
  }

  .pill md-icon {
    --md-icon-size: 16px;
    font-size: var(--md-sys-typescale-body-large-size);
  }

  .pill md-icon {
    flex: none;
  }

  .label {
    min-width: 0;
  }

  /* Under the pill's text, with the line breaks and indentation of the marker. */
  .details {
    margin-top: 4px;
    padding-left: 24px;
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--app-mono-size);
    line-height: var(--app-mono-line-height);
    white-space: pre-wrap;
  }

  /* Windows contrast themes drop the background: the edge shows the block. */
  @media (forced-colors: active) {
    .pill {
      border: 1px solid CanvasText;
    }
  }
</style>
