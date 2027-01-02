<script lang="ts">
  import '@material/web/textfield/outlined-text-field.js';
  import '#lib/components/material-field.js';
  import { API_LIMITS } from '@screenreader-speech-capture/shared';
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    /** A session is current: nothing can be started until it has ended. */
    running: boolean;
    /** Rejects with a message to show; resolves when the session has started. */
    onStart: (name: string, run: string | null) => Promise<void>;
    onClose: () => void;
  };

  let { open, running, onStart, onClose }: Props = $props();

  let name = $state('');
  let run = $state('');
  let nameError = $state('');
  /** How often Start was refused because of the running session: each time, it is said again. */
  let refusals = $state(0);

  // Read through a `$derived`, so nothing but the opening empties the fields.
  const opened = $derived(open);
  $effect(() => {
    if (opened) {
      name = '';
      run = '';
      nameError = '';
      refusals = 0;
    }
  });
  // Not on closing: the reason is still there then, and would move to the status and be said again.
  $effect(() => {
    if (!running) refusals = 0;
  });

  function validate(): boolean {
    if (running) {
      nameError = '';
      refusals++;
      return false;
    }
    nameError = name.trim() === '' ? 'Enter a name.' : '';
    return nameError === '';
  }
</script>

<ActionDialog
  {open}
  headline="Start a session"
  confirmLabel="Start"
  failureMessage="The session could not be started."
  {validate}
  onConfirm={() => onStart(name.trim(), run.trim() === '' ? null : run.trim())}
  {onClose}
  about={{ running }}
  failureAbout={running}
>
  {#snippet children(shown: { running: boolean })}
    <!-- One box: the form keeps a gap between its children, also before an empty one. -->
    <div>
      <div class="fields">
        <md-outlined-text-field
          label="Name"
          required
          maxlength={API_LIMITS.sessionLabelLength}
          value={name}
          error={nameError !== ''}
          error-text={nameError}
          oninput={(event: Event) => (name = (event.target as HTMLInputElement).value)}
        ></md-outlined-text-field>
        <md-outlined-text-field
          label="Run (optional)"
          supporting-text="Groups sessions, for example one run id per test run."
          maxlength={API_LIMITS.sessionLabelLength}
          value={run}
          oninput={(event: Event) => (run = (event.target as HTMLInputElement).value)}
        ></md-outlined-text-field>
      </div>
      <div class="reason">
        <!-- In the dialog: the page behind it is inert, so a live region there says nothing. The status
         is always there, as one that comes with its text isn't announced. -->
        <div role="status">
          {#if shown.running && refusals === 0}{@render reason()}{/if}
        </div>
        {#if shown.running && refusals > 0}
          {#key refusals}
            <div role="alert">{@render reason()}</div>
          {/key}
        {/if}
      </div>
    </div>
  {/snippet}
</ActionDialog>

{#snippet reason()}
  <p>
    A session is running, so this one can't start yet. Wait until it ends, or cancel and end it.
  </p>
{/snippet}

<style>
  .fields {
    display: flex;
    flex-direction: column;
    gap: 16px;
    /* With the dialog's own padding, this fits its width cap. */
    min-width: min(352px, 70vw);
  }

  .reason p {
    margin: 16px 0 0;
  }
</style>
