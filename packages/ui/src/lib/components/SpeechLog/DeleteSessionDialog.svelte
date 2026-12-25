<script lang="ts">
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    /** `Checkout flow #3` */
    heading: string;
    /** Rejects with a message to show; resolves when the session is deleted. */
    onDelete: () => Promise<void>;
    onClose: () => void;
    /** The dialog is gone, and the page can take the focus again. */
    onClosed: () => void;
  };

  let { open, heading, onDelete, onClose, onClosed }: Props = $props();
</script>

<ActionDialog
  {open}
  question
  headline="Delete session?"
  confirmLabel="Delete"
  failureMessage="The session could not be deleted."
  onConfirm={onDelete}
  {onClose}
  {onClosed}
  doneMessage="Session deleted."
  about={{ heading }}
>
  {#snippet children(asked: { heading: string })}
    <p>
      <strong>{asked.heading}</strong> and its speech are removed from the bridge. This cannot be undone.
    </p>
  {/snippet}
</ActionDialog>
