<script lang="ts">
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    /** Ended sessions that go with the speech. */
    endedSessions: number;
    /** Whether a session is running; it stays, empty. */
    live: boolean;
    /** Rejects with a message to show; resolves when everything is cleared. */
    onClear: () => Promise<void>;
    onClose: () => void;
    /** The dialog is gone, and the page can take the focus again. */
    onClosed: () => void;
  };

  let { open, endedSessions, live, onClear, onClose, onClosed }: Props = $props();

  const sessionsText = $derived(
    endedSessions === 1 ? '1 ended session' : `${endedSessions} ended sessions`,
  );
</script>

<ActionDialog
  {open}
  question
  headline="Clear all speech?"
  confirmLabel="Clear all"
  failureMessage="The speech could not be cleared."
  onConfirm={onClear}
  {onClose}
  {onClosed}
  doneMessage="All speech cleared."
  about={{ sessionsText, live }}
>
  {#snippet children(asked: { sessionsText: string; live: boolean })}
    <p>
      All speech is removed from the bridge, with <strong>{asked.sessionsText}</strong>.{asked.live
        ? ' The running session stays, empty.'
        : ''} This cannot be undone.
    </p>
  {/snippet}
</ActionDialog>
