<script lang="ts">
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';
  import { CHECK_CHORD } from '#lib/core/setup.js';

  type Props = {
    open: boolean;
    onSend: () => void;
    onClose: () => void;
  };

  let { open, onSend, onClose }: Props = $props();
</script>

<ActionDialog
  {open}
  question
  headline="Send {CHECK_CHORD} during a session?"
  confirmLabel="Send"
  failureMessage="The keys could not be sent."
  onConfirm={() => Promise.resolve(onSend())}
  {onClose}
>
  <p>
    A session is running. The keys go to the window in front on the bridge's machine, and the speech
    they cause is recorded in that session.
  </p>
</ActionDialog>
