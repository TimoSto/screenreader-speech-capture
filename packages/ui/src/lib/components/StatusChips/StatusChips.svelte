<script lang="ts">
  import type { Chip } from '#lib/core/status.js';

  type Props = { chips: Chip[]; announcement: string };

  let { chips, announcement }: Props = $props();
</script>

{#if chips.length > 0}
  <ul aria-label="Bridge status">
    {#each chips as chip (chip.id)}
      <li class={chip.tone} class:down={chip.down}>
        <!-- The tooltip sits on the hidden part, so it is never read next to the description. -->
        <span class="face" title={chip.text} aria-hidden="true">
          <span class="dot {chip.dot}"></span>
          <span class="chip-label">{chip.text}</span>
        </span>
        <!-- As text: screen readers can skip an `aria-label` on a list item. -->
        <span class="visually-hidden">{chip.description}</span>
      </li>
    {/each}
  </ul>
{/if}
<!-- Empty on load: the chips say the state. Only the result of a refresh speaks here. -->
<span class="visually-hidden" role="status">{announcement}</span>

<style>
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
    display: inline-flex;
    min-height: 32px;
    border: 1px solid var(--md-sys-color-outline-variant);
    border-width: max(1px, var(--app-border-width));
    border-radius: var(--md-sys-shape-corner-small);
    background: var(--md-sys-color-surface-container-lowest, transparent);
    color: var(--md-sys-color-on-surface);
    font-family: var(--app-font-mono);
    font-size: var(--app-mono-size);
  }

  li.ok {
    --dot: var(--app-success);
  }
  li.warning {
    --dot: var(--app-warning);
    background: var(--app-warning-container);
    color: var(--app-on-warning-container);
    border-color: var(--app-warning);
  }
  li.error {
    --dot: var(--md-sys-color-error);
    background: var(--md-sys-color-error-container);
    color: var(--md-sys-color-on-error-container);
    border-color: var(--md-sys-color-error);
  }
  li.neutral {
    --dot: var(--md-sys-color-outline);
    color: var(--md-sys-color-on-surface-variant);
  }

  li.down {
    --dot: var(--md-sys-color-error);
  }

  /* Fills the chip, so the tooltip shows wherever the pointer is on it. */
  .face {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
  }

  .dot {
    box-sizing: border-box;
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--dot);
    border: 2px solid var(--dot);
  }
  .dot.hollow {
    background: transparent;
  }

  /* The compact layout (`+layout.svelte`): only the dot stays, so the chip fits beside the title. The
     hidden description still says what it is. */
  @media (width < 800px), (height < 500px) {
    .chip-label {
      display: none;
    }
  }

  /* Windows contrast themes drop the background and the tones: the dot is filled or hollow, and the
     label, which names a problem, stays in a small window too. */
  @media (forced-colors: active) {
    .dot {
      background: CanvasText;
    }

    .dot.hollow {
      background: Canvas;
    }

    .chip-label {
      display: inline;
    }
  }
</style>
