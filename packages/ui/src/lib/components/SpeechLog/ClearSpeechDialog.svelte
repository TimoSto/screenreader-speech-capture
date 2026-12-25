<script lang="ts">
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    /** `Checkout flow #3` */
    heading: string;
    /** Whether the cleared speech is a session's, which goes on running. */
    session: boolean;
    /** Rejects with a message to show; resolves when the speech is cleared. */
    onClear: () => Promise<void>;
    onClose: () => void;
    /** The dialog is gone, and the page can take the focus again. */
    onClosed: () => void;
  };

  let { open, heading, session, onClear, onClose, onClosed }: Props = $props();
</script>

<ActionDialog
  {open}
  question
  headline="Clear speech?"
  confirmLabel="Clear"
  failureMessage="The speech could not be cleared."
  onConfirm={onClear}
  {onClose}
  {onClosed}
  doneMessage="Speech cleared."
  about={{ heading, session }}
>
  {#snippet children(asked: { heading: string; session: boolean })}
    <p>
      The speech of <strong>{asked.heading}</strong> is removed from the bridge.
      {#if asked.session}The session keeps running.{/if}
      This cannot be undone.
    </p>
  {/snippet}
</ActionDialog>
