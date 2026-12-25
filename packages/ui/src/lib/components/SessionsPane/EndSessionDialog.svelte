<script lang="ts">
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    sessionId: number | null;
    /** The session's entry count; the bridge forgets a session that ends with none. */
    entries: number | null;
    /** Rejects with a message to show; resolves when the session has ended. */
    onEnd: () => Promise<void>;
    onClose: () => void;
  };

  let { open, sessionId, entries, onEnd, onClose }: Props = $props();

  const empty = $derived(entries === 0);
</script>

<ActionDialog
  {open}
  question
  headline="{empty ? 'Drop' : 'End'} session {sessionId === null ? '' : `#${sessionId}`}?"
  confirmLabel="End session"
  failureMessage="The session could not be ended."
  onConfirm={onEnd}
  {onClose}
  doneMessage="Session ended."
  about={{ empty }}
>
  {#snippet children(asked: { empty: boolean })}
    {#if asked.empty}
      <p>This session has no entries, so ending it deletes it. Its number is not reused.</p>
    {:else}
      <p>Speech captured after this belongs to no session.</p>
    {/if}
  {/snippet}
</ActionDialog>
