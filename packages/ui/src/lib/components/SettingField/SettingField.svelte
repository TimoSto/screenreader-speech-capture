<script lang="ts">
  // Native fields drawn like Material's outlined text field and select, not those elements: their
  // label and supporting text are text inside the control, which a screen reader reading the page
  // says on every line with the control's name (e2e/screenreader/settings/structure.spec.ts). As in
  // `CheckboxField`, the label and the help are elements of their own here.
  import CheckboxField from '#lib/components/CheckboxField/CheckboxField.svelte';
  import { selectOptions, type Setting } from '#lib/core/settings.js';

  type Props = {
    setting: Setting;
    /** What the control holds: the draft, or the saved value. */
    value: string;
    /** The saved value, as the control holds it. */
    savedValue: string;
    /** The text under the control. */
    help: string;
    /** The value in use while the saved one waits for a restart. */
    pendingValue?: string | undefined;
    /** Why the value was refused; empty if it wasn't. */
    error: string;
    /**
     * Set when a flag or variable sets the setting: it can't be changed here, so the field is a
     * read-only row with the value in use.
     */
    fixed?: { by: string; value: string } | undefined;
    onInput: (value: string) => void;
    /** Enter in a text field. */
    onSubmit: () => void;
  };

  let { setting, value, savedValue, help, pendingValue, error, fixed, onInput, onSubmit }: Props =
    $props();

  const id = $props.id();

  // The text under the field, which a screen reader says when the field gets the focus.
  const supporting = $derived(
    pendingValue === undefined ? help : `Restart pending, in use: ${pendingValue}. ${help}`,
  );
  const describedBy = $derived(error === '' ? `${id}-help` : `${id}-error ${id}-help`);
</script>

{#if fixed !== undefined}
  <!-- Text, not a disabled control: Tab skips those, and the value in use is what counts. -->
  <dl>
    <dt>{setting.label}</dt>
    <dd class="value">{fixed.value}</dd>
    <dd class="note">Set by <code>{fixed.by}</code>. Change it where the bridge is started.</dd>
  </dl>
{:else}
  <div class:pending={pendingValue !== undefined}>
    {#if setting.control.kind === 'checkbox'}
      <CheckboxField
        path={setting.path}
        label={setting.label}
        checked={value === 'true'}
        help={supporting}
        {error}
        onChange={(checked: boolean) => onInput(String(checked))}
      />
    {:else}
      <div class="outlined" class:invalid={error !== ''}>
        <label for={id}>{setting.label}</label>
        {#if setting.control.kind === 'select'}
          <select
            {id}
            data-setting={setting.path}
            aria-describedby={describedBy}
            aria-invalid={error === '' ? undefined : true}
            onchange={(event) => onInput(event.currentTarget.value)}
          >
            {#each selectOptions(setting.control.options, savedValue) as option (option.value)}
              <option value={option.value} selected={option.value === value}>{option.label}</option>
            {/each}
          </select>
          <svg class="arrow" viewBox="7 10 10 5" aria-hidden="true">
            <polygon points="7 10 12 15 17 10" />
          </svg>
        {:else}
          <input
            {id}
            type="text"
            data-setting={setting.path}
            inputmode={setting.control.inputmode}
            autocomplete="off"
            {value}
            aria-describedby={describedBy}
            aria-invalid={error === '' ? undefined : true}
            onkeydown={(event) => {
              // Enter saves: the form has no native submit button for it.
              if (event.key !== 'Enter') return;
              event.preventDefault();
              onSubmit();
            }}
            oninput={(event) => onInput(event.currentTarget.value)}
          />
          {#if setting.control.suffix !== undefined}
            <span class="suffix">{setting.control.suffix}</span>
          {/if}
        {/if}
      </div>
      <p class="note help" id="{id}-help">{supporting}</p>
      {#if error !== ''}<p class="note error" id="{id}-error" role="alert">{error}</p>{/if}
    {/if}
  </div>
{/if}

<style>
  /* The outlined field: a 56px box with its label on the top border. */
  .outlined {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
    height: 56px;
    border: 1px solid var(--md-sys-color-outline);
    border-radius: var(--md-sys-shape-corner-extra-small, 4px);
    box-sizing: border-box;
    color: var(--md-sys-color-on-surface);
  }

  .outlined:hover {
    border-color: var(--md-sys-color-on-surface);
  }

  .outlined:focus-within {
    border: 2px solid var(--md-sys-color-primary);
  }

  .outlined.invalid {
    border-color: var(--md-sys-color-error);
  }

  /* On the border, over it: the background is the pane's. */
  label {
    position: absolute;
    top: 0;
    left: 12px;
    max-width: calc(100% - 32px);
    padding: 0 4px;
    overflow: hidden;
    background: var(--md-sys-color-surface-container-lowest);
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--md-sys-typescale-body-small-size);
    line-height: var(--md-sys-typescale-body-small-line-height);
    white-space: nowrap;
    text-overflow: ellipsis;
    transform: translateY(-50%);
    pointer-events: none;
  }

  .outlined:focus-within label {
    left: 11px;
    color: var(--md-sys-color-primary);
  }

  .outlined.invalid label {
    color: var(--md-sys-color-error);
  }

  input,
  select {
    flex: 1;
    min-width: 0;
    height: 100%;
    margin: 0;
    padding: 0 16px;
    border: 0;
    outline: none;
    background: transparent;
    color: inherit;
    font-family: inherit;
    font-size: var(--md-sys-typescale-body-large-size);
    line-height: var(--md-sys-typescale-body-large-line-height);
  }

  /* The 2px border of the focus takes 1px more on each side: the text stays where it is. */
  .outlined:focus-within :is(input, select) {
    padding: 0 15px;
  }

  select {
    appearance: none;
    padding-right: 48px;
    cursor: pointer;
  }

  .outlined:focus-within select {
    padding-right: 47px;
  }

  option {
    background: var(--md-sys-color-surface-container);
    color: var(--md-sys-color-on-surface);
  }

  .arrow {
    position: absolute;
    right: 16px;
    width: 10px;
    height: 5px;
    fill: var(--md-sys-color-on-surface-variant);
    pointer-events: none;
  }

  .suffix {
    flex: none;
    padding-right: 16px;
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--md-sys-typescale-body-large-size);
    line-height: var(--md-sys-typescale-body-large-line-height);
  }

  .help,
  .error {
    margin: 4px 16px 0;
  }

  .error {
    margin-top: 2px;
  }

  p.error {
    color: var(--md-sys-color-error);
  }

  @media (forced-colors: active) {
    .outlined,
    .outlined:hover,
    .outlined:focus-within {
      border-color: CanvasText;
    }

    label {
      background: Canvas;
      color: CanvasText;
    }

    .arrow {
      fill: CanvasText;
    }
  }

  .pending {
    padding-left: 12px;
    border-left: 4px solid var(--app-warning);
  }

  dl {
    margin: 0;
  }

  dt {
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--app-note-size);
    line-height: var(--app-note-line-height);
  }

  dd {
    margin: 0;
  }

  .value {
    margin: 2px 0;
    color: var(--md-sys-color-on-surface);
    font-size: var(--md-sys-typescale-body-large-size);
    line-height: var(--md-sys-typescale-body-large-line-height);
  }

  code {
    font-family: var(--app-font-mono);
    font-size: 0.95em;
  }
</style>
