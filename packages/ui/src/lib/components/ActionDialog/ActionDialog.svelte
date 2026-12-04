<!--
  The shell of every dialog: a question or a short form, with "Cancel" and one confirm button.
-->
<script lang="ts">
  import '@material/web/button/text-button.js';
  import '@material/web/dialog/dialog.js';
  import type { Snippet } from 'svelte';

  type Props = {
    open: boolean;
    headline: string;
    confirmLabel: string;
    /** Shown when `onConfirm` rejects with something that is no `Error`. */
    failureMessage: string;
    /** Rejects with a message to show; the dialog closes when it resolves. */
    onConfirm: () => Promise<void>;
    /** `false` keeps the dialog from confirming; the caller shows why. */
    validate?: () => boolean;
    onClose: () => void;
    /** The text or the fields. */
    children: Snippet;
  };

  let {
    open,
    headline,
    confirmLabel,
    failureMessage,
    onConfirm,
    validate,
    onClose,
    children,
  }: Props = $props();

  const formId = $props.id();

  let failure = $state('');
  let busy = $state(false);

  $effect(() => {
    if (open) failure = '';
  });

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy || validate?.() === false) return;
    failure = '';
    busy = true;
    try {
      await onConfirm();
      onClose();
    } catch (cause) {
      failure = cause instanceof Error ? cause.message : failureMessage;
    } finally {
      busy = false;
    }
  }
</script>

<md-dialog {open} onclosed={onClose}>
  <div slot="headline">{headline}</div>
  <form slot="content" id={formId} novalidate onsubmit={submit}>
    {@render children()}
    {#if failure !== ''}<p role="alert" class="failure">{failure}</p>{/if}
  </form>
  <div slot="actions">
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <md-text-button type="button" onclick={onClose}>Cancel</md-text-button>
    <!-- Soft-disabled: a disabled button would drop the focus it has after a click. -->
    <md-text-button type="submit" form={formId} soft-disabled={busy ? true : undefined}>
      {confirmLabel}
    </md-text-button>
  </div>
</md-dialog>

<style>
  md-dialog {
    /* The dialog is as wide as its longest line by default; a cap makes the text wrap. */
    max-width: min(400px, calc(100% - 48px));
    --md-dialog-container-color: var(--md-sys-color-surface-container-high);
    --md-dialog-headline-color: var(--md-sys-color-on-surface);
    --md-dialog-supporting-text-color: var(--md-sys-color-on-surface-variant);
  }

  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  form :global(p) {
    margin: 0;
  }

  .failure {
    color: var(--md-sys-color-error);
  }
</style>
