<script lang="ts">
  import '@material/web/icon/icon.js';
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
          <md-icon>{chip.icon}</md-icon>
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
    --chip-icon: var(--app-success);
  }
  li.warning {
    --chip-icon: var(--app-warning);
    background: var(--app-warning-container);
    color: var(--app-on-warning-container);
    border-color: var(--app-warning);
  }
  li.error {
    --chip-icon: var(--md-sys-color-error);
    background: var(--md-sys-color-error-container);
    color: var(--md-sys-color-on-error-container);
    border-color: var(--md-sys-color-error);
  }
  li.neutral {
    --chip-icon: var(--md-sys-color-outline);
    color: var(--md-sys-color-on-surface-variant);
  }

  li.down {
    --chip-icon: var(--md-sys-color-error);
  }

  /* Fills the chip, so the tooltip shows wherever the pointer is on it. */
  .face {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
  }

  /* The size also for the placeholder (`global.css`), so the chip doesn't change its width. */
  .face md-icon {
    --md-icon-size: 20px;
    flex: none;
    inline-size: 20px;
    block-size: 20px;
  }

  /* Not on the placeholder, which hides the icon's name with a transparent color. */
  :global(html[data-icons-ready]) .face md-icon:defined {
    color: var(--chip-icon);
  }

  /* The compact layout (`+layout.svelte`): only the icon stays, so the chip fits beside the title. Its
     shape says the state without color, and the hidden description says it in words. */
  @media (width < 800px), (height < 500px) {
    .face {
      padding: 0 6px;
    }

    .chip-label {
      display: none;
    }
  }

  /* Windows contrast themes drop the background and the tones, so the label, which names a problem,
     stays in a small window too. */
  @media (forced-colors: active) {
    .face {
      padding: 0 12px;
    }

    .chip-label {
      display: inline;
    }
  }
</style>
