// Material Web's text fields and selects (2.5.0) say their label and supporting text twice
// (#684). The control already has both: its name from `aria-label`, its description from a hidden
// copy of the supporting text. But the field also draws them as text a screen reader reads: in
// the page, and in a select also as the combobox's value, since `role="combobox"` is on the whole
// field. This hides the drawn copies. It relies on Material's internals (`Field`'s shadow DOM):
// `material-field.svelte.test.ts` fails when an update changes them.
// Import it wherever a Material text field or select is used.
import { Field } from '@material/web/field/internal/field.js';

/**
 * Hides what `root`, a field's shadow root, draws for the eye only. The label's containers never
 * change, but the supporting text becomes the error alert: while it is one, it has to be heard.
 */
export function hideDrawnText(root: ShadowRoot): void {
  for (const label of root.querySelectorAll('.label-wrapper, .outline-label')) {
    label.setAttribute('aria-hidden', 'true');
  }
  const supporting = root.querySelector('.supporting-text');
  if (supporting === null) return;
  if (supporting.getAttribute('role') === 'alert') supporting.removeAttribute('aria-hidden');
  else supporting.setAttribute('aria-hidden', 'true');
}

type Updated = (this: Field, changed: Map<PropertyKey, unknown>) => void;
// `updated` is protected: Lit calls it after every render, so the alert's role is current.
const prototype = Field.prototype as unknown as { updated: Updated; hidesDrawnText?: true };
if (prototype.hidesDrawnText === undefined) {
  const updated = prototype.updated;
  prototype.updated = function (this: Field, changed) {
    updated.call(this, changed);
    if (this.shadowRoot !== null) hideDrawnText(this.shadowRoot);
  };
  prototype.hidesDrawnText = true;
}
