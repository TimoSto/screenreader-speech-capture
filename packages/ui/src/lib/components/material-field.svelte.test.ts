import '@material/web/select/outlined-select.js';
import '@material/web/select/select-option.js';
import '@material/web/textfield/outlined-text-field.js';
import { afterEach, describe, expect, it } from 'vitest';
import './material-field.js';

// These check Material's internals that material-field.ts relies on: when an update of
// @material/web changes them, this fails (#684).
describe('material-field', () => {
  let element: HTMLElement & { updateComplete: Promise<boolean> };

  afterEach(() => element.remove());

  /** The field Material draws inside `element`, after it rendered. */
  const field = async () => {
    await element.updateComplete;
    const inner = element.shadowRoot!.querySelector<
      HTMLElement & { updateComplete: Promise<boolean> }
    >('.field');
    await inner!.updateComplete;
    return inner!.shadowRoot!;
  };
  const hidden = (root: ShadowRoot, selector: string) =>
    [...root.querySelectorAll(selector)].map((node) => node.getAttribute('aria-hidden'));

  const textField = (attributes: Record<string, string>) => {
    element = document.createElement('md-outlined-text-field');
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    document.body.append(element);
  };

  it('hides the drawn label and supporting text of a text field', async () => {
    textField({ label: 'Port', 'supporting-text': 'The port to listen on.', value: '4449' });
    const root = await field();
    expect(hidden(root, '.label-wrapper, .outline-label')).toEqual(['true', 'true']);
    expect(hidden(root, '.supporting-text')).toEqual(['true']);
    // What the screen reader gets instead: the name and the description.
    const input = element.shadowRoot!.querySelector('input')!;
    expect(input.getAttribute('aria-label')).toBe('Port');
    expect(element.shadowRoot!.querySelector('#description')!.textContent).toContain(
      'The port to listen on.',
    );
  });

  it('keeps them hidden when an empty field gets the focus and its label floats', async () => {
    textField({ label: 'Version', 'supporting-text': 'Leave empty for the bundled one.' });
    await field();
    element.focus();
    const root = await field();
    expect(root.querySelector('.label.floating')!.getAttribute('aria-hidden')).toBe('false');
    expect(hidden(root, '.label-wrapper, .outline-label')).toEqual(['true', 'true']);
  });

  it('lets the error be heard as an alert, and hides the text again when it is gone', async () => {
    textField({ label: 'Port', 'supporting-text': 'The port to listen on.' });
    await field();
    element.setAttribute('error', '');
    element.setAttribute('error-text', 'Not a port.');
    await field();
    // Material adds the alert's role a frame after the error: it re-renders then.
    await new Promise(requestAnimationFrame);
    let root = await field();
    const supporting = root.querySelector('.supporting-text')!;
    expect(supporting.getAttribute('role')).toBe('alert');
    expect(supporting.hasAttribute('aria-hidden')).toBe(false);
    element.removeAttribute('error');
    root = await field();
    expect(hidden(root, '.supporting-text')).toEqual(['true']);
  });

  it('leaves only the selected option as the value of a select', async () => {
    element = document.createElement('md-outlined-select');
    element.setAttribute('label', 'Level');
    element.setAttribute('supporting-text', 'How much the bridge logs.');
    element.innerHTML =
      '<md-select-option value="info" selected><div slot="headline">info</div></md-select-option>';
    document.body.append(element);
    const root = await field();
    const combobox = element.shadowRoot!.querySelector('[role="combobox"]')!;
    expect(combobox.classList.contains('field')).toBe(true);
    expect(combobox.getAttribute('aria-label')).toBe('Level');
    expect(hidden(root, '.label-wrapper, .outline-label')).toEqual(['true', 'true']);
    expect(hidden(root, '.supporting-text')).toEqual(['true']);
  });
});
