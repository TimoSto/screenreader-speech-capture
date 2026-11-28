<script lang="ts">
  // A native checkbox drawn like `md-checkbox`, not that element: it passes only its name to the
  // control inside, so the text under it would not be announced with it.
  import '@material/web/ripple/ripple.js';

  type Props = {
    path: string;
    label: string;
    checked: boolean;
    /** The text under the checkbox, announced with it. */
    help: string;
    /** Why the value was refused; empty if it wasn't. */
    error: string;
    onChange: (checked: boolean) => void;
  };

  let { path, label, checked, help, error, onChange }: Props = $props();

  const id = $props.id();
</script>

<div>
  <label id="{id}-row">
    <span class="box">
      <input
        type="checkbox"
        data-setting={path}
        {checked}
        aria-describedby={error === '' ? `${id}-help` : `${id}-error ${id}-help`}
        aria-invalid={error === '' ? undefined : true}
        onchange={(event) => onChange(event.currentTarget.checked)}
      />
      <svg viewBox="0 0 18 18" aria-hidden="true">
        <path d="M7 14 3 10l1.41-1.41L7 11.17l6.59-6.58L15 6z" />
      </svg>
      <!-- The whole row is clickable, so the whole row shows the state layer. -->
      <md-ripple for="{id}-row" aria-hidden="true"></md-ripple>
    </span>
    <span>{label}</span>
  </label>
  <p class="help" id="{id}-help">{help}</p>
  {#if error !== ''}<p class="error" id="{id}-error" role="alert">{error}</p>{/if}
</div>

<style>
  /* The row leaves 4px under the 18px box: as far as a text field's supporting text is from its
     field. */
  label {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 26px;
    color: var(--md-sys-color-on-surface);
    font-size: 16px;
    line-height: 24px;
    cursor: pointer;
  }

  /* The state layer is larger than the box and takes no room. */
  .box {
    position: relative;
    flex: none;
    width: 18px;
    height: 18px;
  }

  input {
    appearance: none;
    display: block;
    width: 18px;
    height: 18px;
    margin: 0;
    border: 2px solid var(--md-sys-color-on-surface-variant);
    border-radius: 2px;
    cursor: pointer;
    transition: background-color var(--md-sys-motion-duration-short1) linear;
  }

  label:hover input,
  label:active input,
  input:focus-visible {
    border-color: var(--md-sys-color-on-surface);
  }

  .box input:checked {
    border-color: var(--md-sys-color-primary);
    background: var(--md-sys-color-primary);
  }

  svg {
    position: absolute;
    inset: 0;
    width: 18px;
    height: 18px;
    fill: var(--md-sys-color-on-primary);
    opacity: 0;
    transform: scale(0.6);
    pointer-events: none;
    transition:
      transform var(--md-sys-motion-duration-short3)
        var(--md-sys-motion-easing-emphasized-accelerate),
      opacity var(--md-sys-motion-duration-short1) linear;
  }

  input:checked ~ svg {
    opacity: 1;
    transform: scale(1);
    transition:
      transform var(--md-sys-motion-duration-medium3)
        var(--md-sys-motion-easing-emphasized-decelerate),
      opacity var(--md-sys-motion-duration-short1) linear;
  }

  /* The 40px state layer, centred on the box. */
  md-ripple {
    inset: -11px;
    width: 40px;
    height: 40px;
    border-radius: var(--md-sys-shape-corner-full);
    --md-ripple-hover-color: var(--md-sys-color-on-surface);
    --md-ripple-pressed-color: var(--md-sys-color-primary);
    --md-ripple-hover-opacity: var(--md-sys-state-hover-state-layer-opacity);
    --md-ripple-pressed-opacity: var(--md-sys-state-pressed-state-layer-opacity);
  }

  input:checked ~ md-ripple {
    --md-ripple-hover-color: var(--md-sys-color-primary);
    --md-ripple-pressed-color: var(--md-sys-color-on-surface);
  }

  @media (forced-colors: active) {
    input,
    label:hover input,
    label:active input,
    input:focus-visible {
      border-color: CanvasText;
    }

    .box input:checked {
      border-color: CanvasText;
      background: CanvasText;
    }

    svg {
      fill: Canvas;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    input,
    svg,
    input:checked ~ svg {
      transition: none;
    }
  }

  /* Indented like a text field's supporting text. */
  .help,
  .error {
    margin: 0;
    padding: 0 16px;
    color: var(--md-sys-color-on-surface-variant);
    font-size: 13px;
    line-height: 18px;
  }

  .error {
    color: var(--md-sys-color-error);
  }
</style>
