<script lang="ts">
  import '@material/web/icon/icon.js';
  import ExternalLink from '#lib/components/ExternalLink/ExternalLink.svelte';
  import { repoFileUrl } from '#lib/core/setup.js';

  /** The bridge's version, for the statement of its release; `null` while unknown. */
  let { version }: { version: string | null } = $props();
</script>

<!-- Static: it is rendered once, and must not be read as a live announcement itself. -->
<div class="banner" role="note">
  <md-icon aria-hidden="true">warning</md-icon>
  <p>
    <strong>The speech log is hidden from the screen reader.</strong>
    This page is opened on the bridge's own machine (loopback or its own network address): the screen
    reader would read new rows aloud and they would be recorded again. Open the UI from another machine
    to read the log with a screen reader.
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
