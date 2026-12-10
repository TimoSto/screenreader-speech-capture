<script lang="ts">
  import '@material/web/textfield/outlined-text-field.js';
  import '#lib/components/material-field.js';
  import { API_LIMITS } from '@screenreader-speech-capture/shared';
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    /** Rejects with a message to show; resolves when the session has started. */
    onStart: (name: string, run: string | null) => Promise<void>;
    onClose: () => void;
  };

  let { open, onStart, onClose }: Props = $props();

  let name = $state('');
  let run = $state('');
  let nameError = $state('');

  $effect(() => {
    if (open) {
      name = '';
      run = '';
      nameError = '';
    }
  });

  function validate(): boolean {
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
>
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
</ActionDialog>

<style>
  .fields {
    display: flex;
    flex-direction: column;
    gap: 16px;
    /* With the dialog's own padding, this fits its width cap. */
    min-width: min(352px, 70vw);
  }
</style>
