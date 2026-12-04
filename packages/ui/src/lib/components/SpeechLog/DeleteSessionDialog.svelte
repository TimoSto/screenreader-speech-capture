<script lang="ts">
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    /** `#3 Checkout flow` */
    heading: string;
    /** Rejects with a message to show; resolves when the session is deleted. */
    onDelete: () => Promise<void>;
    onClose: () => void;
  };

  let { open, heading, onDelete, onClose }: Props = $props();
</script>

<ActionDialog
  {open}
  headline="Delete session?"
  confirmLabel="Delete"
  failureMessage="The session could not be deleted."
  onConfirm={onDelete}
  {onClose}
>
  <p>
    <strong>{heading}</strong> and its speech are removed from the bridge. This cannot be undone.
  </p>
</ActionDialog>
