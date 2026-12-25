<script lang="ts">
  import '@material/web/icon/icon.js';
  import ListItem from '#lib/components/ListItem/ListItem.svelte';
  import { describeSession } from '#lib/core/sessions.js';
  import type { SessionDto } from '@screenreader-speech-capture/shared';

  type Props = {
    session: SessionDto;
    /** Epoch ms: the end of a live session's duration. */
    now: number;
    selected: boolean;
    live: boolean;
    onSelect: () => void;
  };

  let { session, now, selected, live, onSelect }: Props = $props();

  const meta = $derived(describeSession(session, now));
</script>

{#snippet subtitle()}
  <span class="meta" title={meta.line}>
    {#if live}<span class="dot"></span>{/if}
    <!-- Not colour alone: the icon and the word. The name says "failed" (aria-hidden here, as
         everything visible in the row). -->
    {#if meta.failed}<span class="failed">
        <md-icon aria-hidden="true">error</md-icon>failed
      </span>{/if}
    {#if meta.run !== null}<span class="run">{meta.run}</span>{/if}
    <span>{meta.duration}</span>
    <span>{meta.entries}</span>
    <span class="id">{meta.id}</span>
  </span>
{/snippet}

<ListItem
  title={session.name}
  shape="var(--md-sys-shape-corner-extra-large, 28px)"
  {subtitle}
  {selected}
  description={meta.spoken}
  {onSelect}
/>

<style>
  /* One line. The id gives way first, then the run name, with an ellipsis; the rest stays whole. */
  .meta {
    display: flex;
    align-items: center;
    min-width: 0;
  }

  .meta > span {
    flex: none;
    white-space: nowrap;
  }

  .meta > :not(:last-child)::after {
    content: '\00a0·\00a0';
  }

  /* The id brings its own separator, so none is left over when there is no room for it. */
  .meta > .dot::after,
  .meta > :nth-last-child(2)::after {
    content: none;
  }

  .meta > .id::before {
    content: '\00a0·\00a0';
  }

  .meta > .run,
  .meta > .id {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .meta > .id {
    flex-shrink: 100;
  }

  .failed {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--md-sys-color-error);
    font-weight: 500;
  }

  .failed md-icon {
    --md-icon-size: 16px;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    border-radius: 50%;
    background: var(--app-success);
    animation: pulse 1.6s ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dot {
      animation: none;
    }
  }

  /* Windows contrast themes drop the background. No pulse: it would fade the theme's color. */
  @media (forced-colors: active) {
    .dot {
      background: CanvasText;
      animation: none;
    }
  }
</style>
