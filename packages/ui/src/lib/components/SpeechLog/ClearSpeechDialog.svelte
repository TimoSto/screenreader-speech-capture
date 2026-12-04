<script lang="ts">
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    /** `#3 Checkout flow` */
    heading: string;
    /** Rejects with a message to show; resolves when the speech is cleared. */
    onClear: () => Promise<void>;
    onClose: () => void;
  };

  let { open, heading, onClear, onClose }: Props = $props();
</script>

<ActionDialog
  {open}
  headline="Clear speech?"
  confirmLabel="Clear"
  failureMessage="The speech could not be cleared."
  onConfirm={onClear}
  {onClose}
>
  <p>
    The speech of <strong>{heading}</strong> is removed from the bridge. The session keeps running. This
    cannot be undone.
  </p>
</ActionDialog>
