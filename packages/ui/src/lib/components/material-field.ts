// Material Web's text fields and selects (2.5.0) say their label and supporting text twice
// (#684). The control has its name from `aria-label` and its description from a hidden copy of
// the supporting text, but the field also draws both as text a screen reader reads: in the page,
// and in a select as the combobox's value, since `role="combobox"` is on the whole field.
// This hides the drawn label and supporting text. NVDA doesn't read a description in browse mode,
// so the help is put back as text of the page: a visually hidden copy after the field, outside the
// combobox, which the control's `aria-describedby` points to, like a native field's help. JAWS
// reads such a description once. A field's character counter isn't read at all.
// It relies on Material's internals (`Field`'s shadow DOM, the control's static
// `aria-describedby`): `material-field.svelte.test.ts` fails when an update changes them.
// Import it wherever a Material text field or select is used.
import { Field } from '@material/web/field/internal/field.js';

/** The id of the help copy, in the control's shadow root. */
export const HELP_ID = 'readable-help';

/**
 * On a text field or select that is about to get the focus: its error is then no alert. The focus
 * reads it as the field's description, so the alert would say it a second time, and JAWS once said
 * only the alert and not the field. Set it before the error.
 */
export const ERROR_READ_ON_FOCUS = 'data-error-read-on-focus';

/** Visually hidden, but read: the usual screen-reader-only styles. */
const SCREEN_READER_ONLY: Partial<CSSStyleDeclaration> = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
};

/**
 * Hides what `field` draws for the eye only, and gives the control its help as text after the
 * field. The label's containers never change, but the supporting text becomes the error alert:
 * while it is one, it has to be heard, and the copy is hidden instead (still the description).
 */
export function fixField(field: HTMLElement): void {
  const drawn = field.shadowRoot;
  if (drawn === null) return;
  for (const label of drawn.querySelectorAll('.label-wrapper, .outline-label')) {
    label.setAttribute('aria-hidden', 'true');
  }
  const root = field.getRootNode();
  if (!(root instanceof ShadowRoot)) return;
  // The input, or in a select the field itself.
  const control = root.querySelector(
    '[aria-describedby="description"], [aria-describedby="' + HELP_ID + '"]',
  );
  const supporting = drawn.querySelector('.supporting-text');
  // The counter of a field with a `maxlength` ("0 / 1000") is for the eye: a native field says
  // nothing of its limit either, which stops the typing anyway. Material puts it in the supporting
  // text, after the help, and in its own description (`description`), so neither is used.
  drawn.querySelector('.counter')?.setAttribute('aria-hidden', 'true');
  const text = supporting?.querySelector(':scope > span:not(.counter)')?.textContent?.trim() ?? '';
  let help = root.getElementById(HELP_ID);
  if (control === null || supporting === null || text === '') {
    help?.remove();
    // Without help it points at no element, so it has no description.
    control?.setAttribute('aria-describedby', HELP_ID);
    return;
  }
  if (help === null) {
    help = document.createElement('div');
    help.id = HELP_ID;
    Object.assign(help.style, SCREEN_READER_ONLY);
    field.after(help);
  }
  if (help.textContent !== text) help.textContent = text;
  control.setAttribute('aria-describedby', HELP_ID);
  if (root.host.hasAttribute(ERROR_READ_ON_FOCUS)) supporting.removeAttribute('role');
  const alert = supporting.getAttribute('role') === 'alert';
  const [heard, hidden] = alert ? [supporting, help] : [help, supporting];
  heard.removeAttribute('aria-hidden');
  hidden.setAttribute('aria-hidden', 'true');
}

type Updated = (this: Field, changed: Map<PropertyKey, unknown>) => void;
// `updated` is protected: Lit calls it after every render, so the text and the alert's role are
// current.
const prototype = Field.prototype as unknown as { updated: Updated; fixesField?: true };
if (prototype.fixesField === undefined) {
  const updated = prototype.updated;
  prototype.updated = function (this: Field, changed) {
    updated.call(this, changed);
    fixField(this);
  };
  prototype.fixesField = true;
}
