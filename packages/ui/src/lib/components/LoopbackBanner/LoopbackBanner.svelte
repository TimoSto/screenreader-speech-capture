<script lang="ts">
  import '@material/web/icon/icon.js';
  import ExternalLink from '#lib/components/ExternalLink/ExternalLink.svelte';
  import { repoFileUrl } from '#lib/core/setup.js';
  import type { LocalLogState } from '#lib/core/speech.js';

  type Props = {
    /** The bridge's version, for the statement of its release; `null` while unknown. */
    version: string | null;
    /** Whether the screen reader can read the log below, and why. */
    log: LocalLogState;
  };

  let { version, log }: Props = $props();
</script>

<!-- Not a live region: its text changes with the log's state, which the name of the Pause log button says. -->
<div class="banner" role="note">
  <md-icon aria-hidden="true">warning</md-icon>
  <p>
    {#if log === 'hidden'}
      <strong>The live speech log is hidden from the screen reader.</strong>
      This page is opened on the bridge's own machine (loopback or its own network address): with the
      socket voice selected, whatever the screen reader reads here is recorded as new rows, without end.
      Choose
      <strong>Pause log</strong> to read what has arrived so far.
    {:else}
      <strong>
        {log === 'paused'
          ? 'The log is paused: a screen reader can read it.'
          : 'This session has ended: a screen reader can read its log.'}
      </strong>
      This page is opened on the bridge's own machine: with the socket voice selected, what the screen
      reader reads here is still recorded, but not added to these rows.
    {/if}
    <ExternalLink href={repoFileUrl(version, 'ACCESSIBILITY.md#known-limitations')}>
      Accessibility statement: what you can do instead
    </ExternalLink>
  </p>
</div>

<style>
  .banner {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 16px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--app-warning-container);
    color: var(--app-on-warning-container);
    font-size: var(--md-sys-typescale-body-medium-size);
    line-height: var(--md-sys-typescale-body-medium-line-height);
  }

  p {
    flex: 1;
    min-width: 0;
    margin: 0;
  }

  /* On the banner's own color, the primary color of the link may not have the contrast. */
  p :global(a) {
    color: inherit;
  }

  md-icon {
    flex: none;
  }

  /* Windows contrast themes drop the background: the edge shows the block. */
  @media (forced-colors: active) {
    .banner {
      border: 1px solid CanvasText;
    }
  }
</style>
