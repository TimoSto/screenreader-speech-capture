<!--
  The shell of every dialog: a `question` or a short form, with one confirm button and "Cancel".
-->
<script lang="ts" generics="About = undefined">
  import '@material/web/button/text-button.js';
  import '@material/web/dialog/dialog.js';
  import type { Snippet } from 'svelte';

  type Props = {
    open: boolean;
    headline: string;
    /**
     * The dialog only asks something, with no field: an alert dialog, whose text a screen reader
     * reads when it opens.
     */
    question?: boolean;
    confirmLabel: string;
    /** Shown when `onConfirm` rejects with something that is no `Error`. */
    failureMessage: string;
    /** Rejects with a message to show; the dialog closes when it resolves. */
    onConfirm: () => Promise<void>;
    /** `false` keeps the dialog from confirming; the caller shows why. */
    validate?: () => boolean;
    /** Asks the caller to set `open` to `false`. It can come more than once. */
    onClose: () => void;
    /** The dialog is gone and the page behind it can take the focus again. Once per closing. */
    onClosed?: () => void;
    /**
     * Says that the action is done, after the dialog has gone. For a question whose action leaves
     * nothing to hear but the new focus
     * (docs/implementation/decisions.md#a-confirmed-question-says-that-it-is-done).
     */
    doneMessage?: string;
    /**
     * What the text of `children` is about, if that can change. It is handed back to them as it was
     * when the user confirmed, so the text doesn't change while the dialog closes.
     */
    about?: About;
    /** A failure is no longer shown once this changes: what it was about has changed. */
    failureAbout?: string | number | boolean | null;
    /** The text or the fields. */
    children: Snippet<[About]>;
  };

  let {
    open,
    headline,
    question = false,
    confirmLabel,
    failureMessage,
    onConfirm,
    validate,
    onClose,
    onClosed,
    doneMessage,
    about,
    failureAbout,
    children,
  }: Props = $props();

  const formId = $props.id();

  /** How long an action runs before its buttons show it. */
  const SLOW_MS = 500;
  /** From the closed dialog to its message: said together with the new focus, one may be lost. */
  const SAY_AFTER_MS = 500;
  /** How long the message stays. Spoken by then, it is emptied, so reading the page doesn't meet it. */
  const SAID_KEPT_MS = 5000;

  let failure = $state('');
  /** From the confirmation until the action has failed or the dialog is opened again. */
  let busy = $state(false);
  /**
   * The action takes a while. Only then the buttons become unavailable: a screen
   * reader may say each change of the focused one, and a quick action would only add noise.
   */
  let slow = $state(false);
  let slowTimer: ReturnType<typeof setTimeout> | undefined;
  let done = $state(false);
  let gone = $state(false);
  let said = $state('');
  /** Which opening the running action belongs to. */
  let opening = 0;

  function settle(): void {
    clearTimeout(slowTimer);
    busy = false;
    slow = false;
  }

  // Each question starts fresh, also when the caller withdrew the last one while its action ran:
  // the late answer no longer touches it. On opening, not on closing: the page often withdraws the
  // question itself, because the action has changed what it was about, and then it is still done.
  // Read through a `$derived`, so another prop's change doesn't start a running question again.
  const asking = $derived(open);
  $effect.pre(() => {
    if (!asking) return;
    opening++;
    settle();
    failure = '';
    done = false;
    gone = false;
  });
  $effect(() => () => clearTimeout(slowTimer));

  const failedAbout = $derived(failureAbout);
  $effect.pre(() => {
    void failedAbout;
    failure = '';
  });

  $effect(() => {
    if (!done || !gone) return;
    const say = setTimeout(() => (said = doneMessage ?? ''), SAY_AFTER_MS);
    const empty = setTimeout(() => (said = ''), SAY_AFTER_MS + SAID_KEPT_MS);
    return () => {
      clearTimeout(say);
      clearTimeout(empty);
      said = '';
    };
  });

  /**
   * What the dialog shows: followed while it asks, kept from the confirmation until it is opened
   * again. The action changes what the question was about, and the dialog is still there then.
   */
  let kept: { headline: string; about: About } | undefined;
  const shown = $derived.by(() => {
    if (kept === undefined || (open && !busy)) kept = { headline, about: about! };
    return kept;
  });

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    // While it closes, the dialog still takes keys: a second Enter would run the action again, on
    // what the page shows by then.
    if (!open || busy) return;
    failure = '';
    if (validate?.() === false) return;
    busy = true;
    slowTimer = setTimeout(() => (slow = true), SLOW_MS);
    const asked = opening;
    try {
      await onConfirm();
      if (asked !== opening) return;
      clearTimeout(slowTimer);
      done = true;
      onClose();
    } catch (cause) {
      if (asked !== opening) return;
      settle();
      failure = cause instanceof Error ? cause.message : failureMessage;
    }
  }

  function closed(): void {
    onClose();
    gone = true;
    onClosed?.();
  }

  // A running action can't be called off, so the dialog stays until it has answered: closed, it
  // would let the action happen anyway and hide its failure.
  function cancel(): void {
    if (!busy) onClose();
  }

  /** Escape: stopped at the key, as Chromium closes on a second one despite a refused `cancel`. */
  function holdEscape(event: KeyboardEvent): void {
    if (busy && event.key === 'Escape') event.preventDefault();
  }

  /**
   * Enter in a text field submits, as in a native form. Material's input is in the field's shadow
   * root, where the browser doesn't submit the form by itself.
   */
  function submitOnEnter(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing) return;
    const field = event.target;
    if (!(field instanceof HTMLElement) || field.localName !== 'md-outlined-text-field') return;
    if (field.getAttribute('type') === 'textarea') return;
    event.preventDefault();
    (event.currentTarget as HTMLFormElement).requestSubmit();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<md-dialog
  {open}
  type={question ? 'alert' : undefined}
  oncancel={(event: Event) => busy && event.preventDefault()}
  onkeydown={holdEscape}
  onclosed={closed}
>
  <div slot="headline">{shown.headline}</div>
  <!-- `none`: Chromium makes a landmark of a form, which the screen reader announces on entering
       the first field. The dialog names what it is about, as the Settings sections do. -->
  <form
    slot="content"
    id={formId}
    role="none"
    novalidate
    onsubmit={submit}
    onkeydown={submitOnEnter}
  >
    {@render children(shown.about)}
    {#if failure !== ''}<p role="alert" class="failure">{failure}</p>{/if}
  </form>
  <!-- Cancel is last: NVDA reads an opened dialog through and stays on its end, where `Enter`
       presses what is there, whatever has the focus. -->
  <div slot="actions">
    <!-- Soft-disabled: a disabled button would drop the focus it has after a click. -->
    <md-text-button type="submit" form={formId} soft-disabled={slow ? true : undefined}>
      {confirmLabel}
    </md-text-button>
    <!-- A dialog is where autofocus belongs: it says which of its buttons has the focus. -->
    <!-- svelte-ignore a11y_autofocus, a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <md-text-button
      type="button"
      autofocus={question ? true : undefined}
      soft-disabled={slow ? true : undefined}
      onclick={cancel}
    >
      Cancel
    </md-text-button>
  </div>
</md-dialog>
{#if doneMessage !== undefined}
  <!-- Always there: a live region that comes with its text isn't announced. Outside the dialog,
       which is gone by then. -->
  <p role="status" class="visually-hidden">{said}</p>
{/if}

<style>
  md-dialog {
    /* The dialog is as wide as its longest line by default; a cap makes the text wrap. */
    max-width: min(400px, calc(100% - 48px));
    --md-dialog-container-color: var(--md-sys-color-surface-container-high);
    --md-dialog-headline-color: var(--md-sys-color-on-surface);
    --md-dialog-supporting-text-color: var(--md-sys-color-on-surface-variant);
  }

  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  form :global(p) {
    margin: 0;
  }

  .failure {
    color: var(--md-sys-color-error);
  }
</style>
