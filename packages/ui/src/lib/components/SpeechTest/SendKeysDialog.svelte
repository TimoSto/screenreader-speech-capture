<script lang="ts">
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';
  import { CHECK_CHORD } from '#lib/core/setup.js';

  type Props = {
    open: boolean;
    /** `false`: the bridge didn't say whether a session is running. */
    sessionKnown: boolean;
    onSend: () => void;
    onClose: () => void;
  };

  let { open, sessionKnown, onSend, onClose }: Props = $props();
</script>

<ActionDialog
  {open}
  question
  headline={sessionKnown ? `Send ${CHECK_CHORD} during a session?` : `Send ${CHECK_CHORD}?`}
  confirmLabel="Send"
  failureMessage="The keys could not be sent."
  onConfirm={() => Promise.resolve(onSend())}
  {onClose}
>
  <p>
    {#if sessionKnown}
      A session is running. The keys go to the window in front on the bridge's machine, and the
      speech they cause is recorded in that session.
    {:else}
      The bridge didn't answer whether a session is running. The keys go to the window in front on
      the bridge's machine, and the speech they cause is recorded in a session that is running.
    {/if}
  </p>
</ActionDialog>
