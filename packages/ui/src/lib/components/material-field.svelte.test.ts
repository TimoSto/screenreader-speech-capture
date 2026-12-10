import '@material/web/select/outlined-select.js';
import '@material/web/select/select-option.js';
import '@material/web/textfield/outlined-text-field.js';
import { afterEach, describe, expect, it } from 'vitest';
import { HELP_ID } from './material-field.js';

// These check Material's internals that material-field.ts relies on: when an update of
// @material/web changes them, this fails (#684).
describe('material-field', () => {
  type Lit = HTMLElement & { updateComplete: Promise<boolean> };
  let element: Lit;

  afterEach(() => element.remove());

  /** The shadow root of the field Material draws inside `element`, after both rendered. */
  const field = async () => {
    await element.updateComplete;
    const inner = element.shadowRoot!.querySelector<Lit>('.field');
    await inner!.updateComplete;
    return inner!.shadowRoot!;
  };
  const hidden = (root: ShadowRoot, selector: string) =>
    [...root.querySelectorAll(selector)].map((node) => node.getAttribute('aria-hidden'));
  const help = () => element.shadowRoot!.getElementById(HELP_ID);

  const create = (tag: string, attributes: Record<string, string>, html = '') => {
    element = document.createElement(tag) as Lit;
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    element.innerHTML = html;
    document.body.append(element);
  };

  it('hides the drawn label and help of a text field, and gives its help as text after it', async () => {
    create('md-outlined-text-field', {
      label: 'Port',
      'supporting-text': 'The port to listen on.',
      value: '4449',
    });
    const root = await field();
    expect(hidden(root, '.label-wrapper, .outline-label')).toEqual(['true', 'true']);
    expect(hidden(root, '.supporting-text')).toEqual(['true']);
    const input = element.shadowRoot!.querySelector('input')!;
    expect(input.getAttribute('aria-label')).toBe('Port');
    expect(input.getAttribute('aria-describedby')).toBe(HELP_ID);
    expect(help()!.textContent).toBe('The port to listen on.');
    expect(help()!.hasAttribute('aria-hidden')).toBe(false);
    expect(help()!.previousElementSibling).toBe(element.shadowRoot!.querySelector('.field'));
  });

  it('keeps the label hidden when an empty field gets the focus and its label floats', async () => {
    create('md-outlined-text-field', {
      label: 'Version',
      'supporting-text': 'Leave empty for the bundled one.',
    });
    await field();
    element.focus();
    const root = await field();
    expect(root.querySelector('.label.floating')!.getAttribute('aria-hidden')).toBe('false');
    expect(hidden(root, '.label-wrapper, .outline-label')).toEqual(['true', 'true']);
  });

  it('follows a changed help, and drops the copy without one', async () => {
    create('md-outlined-text-field', { label: 'Port', 'supporting-text': 'Old.' });
    await field();
    element.setAttribute('supporting-text', 'New.');
    await field();
    expect(help()!.textContent).toBe('New.');
    element.removeAttribute('supporting-text');
    await field();
    expect(help()).toBeNull();
    // Material's own description isn't used: it also holds the counter.
    expect(element.shadowRoot!.querySelector('input')!.getAttribute('aria-describedby')).toBe(
      HELP_ID,
    );
  });

  it("doesn't read the counter of a field with a maxlength, with help or without", async () => {
    create('md-outlined-text-field', {
      label: 'Run',
      'supporting-text': 'Groups sessions.',
      maxlength: '1000',
    });
    let root = await field();
    expect(root.querySelector('.counter')!.textContent).toBe('0 / 1000');
    expect(hidden(root, '.counter')).toEqual(['true']);
    expect(help()!.textContent).toBe('Groups sessions.');
    element.removeAttribute('supporting-text');
    root = await field();
    expect(hidden(root, '.counter')).toEqual(['true']);
    expect(help()).toBeNull();
    const input = element.shadowRoot!.querySelector('input')!;
    expect(input.getAttribute('aria-describedby')).toBe(HELP_ID);
    expect(element.shadowRoot!.getElementById(HELP_ID)).toBeNull();
  });

  it('lets the error be heard as an alert, and hides the help copy meanwhile', async () => {
    create('md-outlined-text-field', {
      label: 'Port',
      'supporting-text': 'The port to listen on.',
    });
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
    expect(help()!.textContent).toBe('Not a port.');
    expect(help()!.getAttribute('aria-hidden')).toBe('true');
    element.removeAttribute('error');
    root = await field();
    expect(hidden(root, '.supporting-text')).toEqual(['true']);
    expect(help()!.textContent).toBe('The port to listen on.');
    expect(help()!.hasAttribute('aria-hidden')).toBe(false);
  });

  it('leaves only the selected option in a select, its help after the combobox', async () => {
    create(
      'md-outlined-select',
      { label: 'Level', 'supporting-text': 'How much the bridge logs.' },
      '<md-select-option value="info" selected><div slot="headline">info</div></md-select-option>',
    );
    const root = await field();
    const combobox = element.shadowRoot!.querySelector('[role="combobox"]')!;
    expect(combobox.classList.contains('field')).toBe(true);
    expect(combobox.getAttribute('aria-label')).toBe('Level');
    expect(combobox.getAttribute('aria-describedby')).toBe(HELP_ID);
    expect(hidden(root, '.label-wrapper, .outline-label')).toEqual(['true', 'true']);
    expect(hidden(root, '.supporting-text')).toEqual(['true']);
    expect(combobox.contains(help())).toBe(false);
    expect(help()!.textContent).toBe('How much the bridge logs.');
  });
});
