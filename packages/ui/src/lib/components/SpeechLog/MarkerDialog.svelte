<script lang="ts">
  import '@material/web/textfield/outlined-text-field.js';
  import '#lib/components/material-field.js';
  import { API_LIMITS } from '@screenreader-speech-capture/shared';
  import ActionDialog from '#lib/components/ActionDialog/ActionDialog.svelte';

  type Props = {
    open: boolean;
    /** Rejects with a message to show; resolves when the marker is in. */
    onAdd: (label: string) => Promise<void>;
    onClose: () => void;
  };

  let { open, onAdd, onClose }: Props = $props();

  let label = $state('');
  let labelError = $state('');

  $effect(() => {
    if (open) {
      label = '';
      labelError = '';
    }
  });

  function validate(): boolean {
    labelError = label.trim() === '' ? 'Enter a label.' : '';
    return labelError === '';
  }
</script>

<ActionDialog
  {open}
  headline="Add a marker"
  confirmLabel="Add"
  failureMessage="The marker could not be added."
  {validate}
  onConfirm={() => onAdd(label.trim())}
  {onClose}
>
  <div class="fields">
    <md-outlined-text-field
      label="Label"
      required
      maxlength={API_LIMITS.markerLength}
      supporting-text="Shows in the log as a row of its own, for example “step 3”."
      value={label}
      error={labelError !== ''}
      error-text={labelError}
      oninput={(event: Event) => (label = (event.target as HTMLInputElement).value)}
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
