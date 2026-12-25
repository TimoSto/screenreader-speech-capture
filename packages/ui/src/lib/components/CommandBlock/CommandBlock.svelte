<script lang="ts">
  import '@material/web/button/text-button.js';
  import '@material/web/icon/icon.js';
  import { tick } from 'svelte';

  type Props = {
    /** What the block holds, for the button's name: `Copy <label>`. */
    label: string;
    text: string;
    /** Resolves `false` when the browser didn't take it. */
    onCopy: (text: string) => Promise<boolean>;
  };

  let { label, text, onCopy }: Props = $props();

  /** What the last copy did, and of which text: a changed command has not been copied. */
  let copied = $state<{ text: string; ok: boolean } | null>(null);
  const result = $derived(
    copied === null || copied.text !== text
      ? ''
      : copied.ok
        ? 'Copied.'
        : 'Copying failed: select the text and copy it.',
  );

  let status: HTMLParagraphElement;

  /** Resolves once a frame has been drawn with what the page shows now. */
  function afterFrame(): Promise<void> {
    const view = status.ownerDocument.defaultView;
    if (view === null) return Promise.resolve();
    return new Promise((done) =>
      view.requestAnimationFrame(() => view.requestAnimationFrame(() => done())),
    );
  }

  async function copy(): Promise<void> {
    const wanted = text;
    // Copied at once, while the click still counts as the user's. Then the status is empty for a
    // frame, so the same message is announced again: the browser tells the screen reader what
    // changed between frames, and "Copied." to "" to "Copied." within one is no change.
    copied = null;
    const ok = await onCopy(wanted);
    await tick();
    await afterFrame();
    copied = { text: wanted, ok };
  }
</script>

<div class="command">
  <pre><code>{text}</code></pre>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <md-text-button type="button" aria-label="Copy {label}" onclick={() => void copy()}>
    <md-icon slot="icon" aria-hidden="true">content_copy</md-icon>
    Copy
  </md-text-button>
</div>
<p class="note" role="status" bind:this={status}>{result}</p>

<style>
  .command {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: flex-end;
    gap: 4px 8px;
    margin: 0 0 4px;
    padding: 8px 8px 8px 12px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-sys-color-surface-container-low);
  }

  pre {
    flex: 1 1 320px;
    min-width: 0;
    margin: 0;
    align-self: center;
    color: var(--md-sys-color-on-surface);
    font-family: var(--app-font-mono);
    font-size: var(--app-mono-size);
    line-height: var(--app-mono-line-height);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  code {
    font-family: inherit;
  }

  p {
    margin: 0 0 8px;
  }

  p:empty {
    margin: 0 0 4px;
  }

  /* Windows contrast themes drop the background: the edge shows the block. */
  @media (forced-colors: active) {
    .command {
      border: 1px solid CanvasText;
    }
  }
</style>
