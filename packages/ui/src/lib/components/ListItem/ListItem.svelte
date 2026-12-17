<script lang="ts">
  import '@material/web/icon/icon.js';
  import '@material/web/ripple/ripple.js';
  import type { Snippet } from 'svelte';

  type Props = {
    /** One line, cut off with an ellipsis. */
    title: string;
    /** The muted monospace line under the title. */
    subtitle?: Snippet;
    /** Highlights the row, shows an eye and sets `aria-selected`. */
    selected?: boolean;
    /** What a screen reader hears after the title. Nothing visible is read, the subtitle included. */
    description: string;
    /**
     * The row's corner radius as a CSS value. Defaults to 8px, the radius of md-list-item's
     * focus ring (md-list-item itself has no container shape).
     */
    shape?: string;
    onSelect: () => void;
  };

  let { title, subtitle, selected = false, description, shape, onSelect }: Props = $props();

  const id = $props.id();
  const nameId = `${id}-name`;
</script>

<!-- An option of the caller's listbox, which handles the arrow keys. A button, so Enter and Space
     select it. Everything visible is aria-hidden, so the sentence at the end is all there is to
     hear. Named by that sentence alone: from the content, Chromium also reads the eye's ligature
     text ("visibility a, Session 7"), despite its aria-hidden. -->
<button
  type="button"
  role="option"
  class="option"
  class:selected
  style:--list-item-shape={shape}
  aria-selected={selected}
  aria-labelledby={nameId}
  onclick={onSelect}
>
  <md-ripple aria-hidden="true"></md-ripple>
  <!-- Selection without colour. The room is always there, so the text doesn't move. -->
  <span class="marker">
    {#if selected}<md-icon aria-hidden="true">visibility</md-icon>{/if}
  </span>
  <span class="text" aria-hidden="true">
    <span class="title" title="{title}">{title}</span>
    {#if subtitle}
      <span class="subtitle">{@render subtitle()}</span>
    {/if}
  </span>
  <!-- One text, title included: from two, a screen reader makes two lines, and says the list's name
       before each. -->
  <span id={nameId} class="visually-hidden">{title}, {description}</span>
</button>

<style>
  .option {
    position: relative;
    display: flex;
    flex: none;
    gap: 8px;
    align-items: center;
    width: 100%;
    min-height: 60px;
    padding: 8px 16px 8px 12px;
    border: 0;
    border-radius: var(--list-item-shape, var(--md-sys-shape-corner-small, 8px));
    background: transparent;
    color: var(--md-sys-color-on-surface);
    font: inherit;
    text-align: left;
    cursor: pointer;
    /* The layer follows the text colour, so it shows on the selected row too. */
    --md-ripple-hover-color: currentColor;
    --md-ripple-pressed-color: currentColor;
  }

  .option.selected {
    outline: var(--app-border-width) solid var(--md-sys-color-outline);
    outline-offset: calc(var(--app-border-width) * -1);
    background: var(--md-sys-color-secondary-container);
    color: var(--md-sys-color-on-secondary-container);
  }

  /* Inside the row: a scrolling list clips what sticks out. After .selected, whose outline it
     replaces. */
  .option:focus-visible,
  .option.selected:focus-visible {
    outline: var(--md-sys-state-focus-indicator-thickness) solid var(--md-sys-color-secondary);
    outline-offset: calc(-1 * var(--md-sys-state-focus-indicator-thickness));
  }

  .marker {
    display: flex;
    flex: none;
    width: 24px;
  }

  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    font-size: var(--md-sys-typescale-label-large-size, 14px);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Font, size and colour are inherited by whatever the subtitle snippet renders. */
  .subtitle {
    overflow: hidden;
    color: var(--md-sys-color-on-surface-variant);
    font-family: var(--app-font-mono);
    font-size: var(--app-mono-size);
    white-space: nowrap;
  }

  .selected .subtitle {
    color: inherit;
  }
</style>
