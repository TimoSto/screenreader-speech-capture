import { createRawSnippet, type Component, type Snippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../test/axe.js';
import GenericDialog from './ActionDialog.svelte';

/** The dialog's props without `about`: `render` can't infer the type parameter. */
type Props = {
  open: boolean;
  headline: string;
  question?: boolean;
  confirmLabel: string;
  failureMessage: string;
  onConfirm: () => Promise<void>;
  validate?: () => boolean;
  onClose: () => void;
  onClosed?: () => void;
  doneMessage?: string;
  children: Snippet;
};
const ActionDialog = GenericDialog as Component<Props>;

const props = (overrides: Partial<Props> = {}): Props => ({
  open: true,
  headline: 'Delete session?',
  confirmLabel: 'Delete',
  failureMessage: 'The session could not be deleted.',
  onConfirm: () => Promise.resolve(),
  onClose: () => {},
  children: createRawSnippet(() => ({ render: () => '<p>This cannot be undone.</p>' })),
  ...overrides,
});

const confirmButton = () => page.getByRole('button', { name: 'Delete', exact: true });
/** `md-text-button`s in order: the confirm button, then "Cancel". */
const host = (): HTMLElement => document.querySelectorAll<HTMLElement>('md-text-button')[0];

describe('ActionDialog', () => {
  it.each([
    [true, 'alertdialog'],
    [false, null],
  ])('is an alert dialog only for a question (%s)', async (question, role) => {
    await render(ActionDialog, props({ question }));
    const inner = document.querySelector('md-dialog')?.shadowRoot?.querySelector('dialog');
    await expect.poll(() => inner?.getAttribute('role') ?? null).toBe(role);
  });

  // NVDA reads an opened dialog through and stays on its end, where `Enter` presses what is there:
  // that has to be what has the focus.
  it('ends a question with Cancel, which has the focus', async () => {
    await render(ActionDialog, props({ question: true }));
    const [first, last] = document.querySelectorAll('md-text-button');
    expect(first).toHaveTextContent('Delete');
    expect(last).toHaveTextContent('Cancel');
    await expect.poll(() => document.activeElement).toBe(last);
  });

  it('closes once the action is done', async () => {
    const onClose = vi.fn();
    await render(ActionDialog, props({ onClose }));
    await confirmButton().click();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('soft-disables the confirm button while the action runs, which keeps the focus', async () => {
    let finish = (): void => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    await render(ActionDialog, props({ onConfirm }));
    await confirmButton().click();
    await expect.poll(() => host().hasAttribute('soft-disabled')).toBe(true);
    expect(document.activeElement).toBe(host());
    host().click();
    expect(onConfirm).toHaveBeenCalledOnce();
    finish();
  });

  it('leaves the buttons as they are while a quick action runs', async () => {
    const changes: string[] = [];
    const onClose = vi.fn();
    const onConfirm = () => new Promise<void>((resolve) => setTimeout(resolve, 100));
    await render(ActionDialog, props({ onConfirm, onClose }));
    const observer = new MutationObserver((records) =>
      changes.push(...records.map(({ attributeName }) => attributeName ?? '')),
    );
    for (const button of document.querySelectorAll('md-text-button')) {
      observer.observe(button, { attributeFilter: ['soft-disabled', 'disabled'] });
    }
    await confirmButton().click();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    observer.disconnect();
    expect(changes).toEqual([]);
  });

  it('makes the buttons available again when a slow action fails', async () => {
    let fail = (): void => {};
    const onConfirm = () =>
      new Promise<void>((_, reject) => (fail = () => reject(new Error('No'))));
    await render(ActionDialog, props({ onConfirm }));
    await confirmButton().click();
    await expect.poll(() => host().hasAttribute('soft-disabled')).toBe(true);
    fail();
    await expect.poll(() => host().hasAttribute('soft-disabled')).toBe(false);
  });

  describe('the message that the action is done', () => {
    const doneMessage = 'Session deleted.';
    const said = () => page.getByRole('status').element().textContent;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    it('comes after the dialog has gone and the focus has moved, and is emptied', async () => {
      const order: string[] = [];
      const screen = await render(ActionDialog, props({ doneMessage }));
      await screen.rerender({
        onClose: () => void screen.rerender({ open: false }),
        onClosed: () => order.push(`closed: ${said()}`),
      });
      const region = page.getByRole('status').element();
      await confirmButton().click();
      await expect.poll(said).toBe(doneMessage);
      expect(order).toEqual(['closed: ']);
      expect(page.getByRole('status').element()).toBe(region);
      await expect.poll(said, { timeout: 7000 }).toBe('');
    });

    it('also comes when the page withdraws the dialog before the action has answered', async () => {
      let finish = (): void => {};
      const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
      const screen = await render(ActionDialog, props({ doneMessage, onConfirm }));
      await confirmButton().click();
      await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
      await screen.rerender({ open: false });
      finish();
      await expect.poll(said).toBe(doneMessage);
    });

    it('does not come after Cancel', async () => {
      const onClosed = vi.fn();
      const screen = await render(ActionDialog, props({ doneMessage, onClosed }));
      await screen.rerender({ onClose: () => void screen.rerender({ open: false }) });
      await page.getByRole('button', { name: 'Cancel' }).click();
      await vi.waitFor(() => expect(onClosed).toHaveBeenCalledOnce());
      await wait(700);
      expect(said()).toBe('');
    });

    it('does not come when the action fails', async () => {
      const onConfirm = () => Promise.reject(new Error('The bridge is not reachable'));
      await render(ActionDialog, props({ doneMessage, onConfirm }));
      await confirmButton().click();
      await expect.element(page.getByRole('alert')).toBeInTheDocument();
      await wait(700);
      expect(document.querySelector('[role="status"]')?.textContent).toBe('');
    });
  });

  it('runs nothing on a second Enter while it closes', async () => {
    const onConfirm = vi.fn(() => Promise.resolve());
    const screen = await render(ActionDialog, props({ onConfirm }));
    const onClose = vi.fn(() => void screen.rerender({ open: false }));
    await screen.rerender({ onClose });
    const form = document.querySelector('form')!;
    await confirmButton().click();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    form.requestSubmit();
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('keeps its headline from the confirmation until it is opened again', async () => {
    let finish = (): void => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const headline = () => document.querySelector('[slot="headline"]')!.textContent;
    const screen = await render(ActionDialog, props({ onConfirm }));
    await screen.rerender({ headline: 'Delete two sessions?' });
    expect(headline()).toBe('Delete two sessions?');
    await confirmButton().click();
    // Material's button submits a moment after the click.
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    await screen.rerender({ headline: 'Delete nothing?' });
    expect(headline()).toBe('Delete two sessions?');
    await screen.rerender({ open: false });
    finish();
    await new Promise((resolve) => setTimeout(resolve));
    expect(headline()).toBe('Delete two sessions?');
    await screen.rerender({ open: true });
    expect(headline()).toBe('Delete nothing?');
  });

  it('stays open against Cancel and Escape while the action runs', async () => {
    let fail = (): void => {};
    const onConfirm = () =>
      new Promise<void>((_, reject) => (fail = () => reject(new Error('Too late to stop'))));
    const onClose = vi.fn();
    await render(ActionDialog, props({ onConfirm, onClose }));
    await confirmButton().click();
    await page.getByRole('button', { name: 'Cancel' }).click({ force: true });
    // Twice: Chromium closes on a second Escape when only the `cancel` event was refused.
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');
    fail();
    await expect.element(page.getByRole('alert')).toHaveTextContent('Too late to stop');
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector('md-dialog')!.open).toBe(true);
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('stays open against a click outside while the action runs', async () => {
    const onClose = vi.fn();
    await render(ActionDialog, props({ onClose, onConfirm: () => new Promise<void>(() => {}) }));
    await confirmButton().click();
    // The backdrop's clicks land on the `<dialog>` itself.
    document.querySelector('md-dialog')!.shadowRoot!.querySelector('dialog')!.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector('md-dialog')!.open).toBe(true);
  });

  it('starts fresh when withdrawn while busy, and ignores the late answer', async () => {
    let fail = (): void => {};
    const onConfirm = () =>
      new Promise<void>((_, reject) => (fail = () => reject(new Error('Too late'))));
    const screen = await render(ActionDialog, props({ onConfirm }));
    await confirmButton().click();
    await screen.rerender({ open: false });
    await screen.rerender({ open: true });
    await expect.poll(() => host().hasAttribute('soft-disabled')).toBe(false);
    fail();
    await new Promise((resolve) => setTimeout(resolve));
    expect(page.getByRole('alert').elements()).toHaveLength(0);
  });

  it.each([
    [new Error('The bridge is not reachable'), 'The bridge is not reachable'],
    ['no error object', 'The session could not be deleted.'],
  ])('stays open and says why when the action rejects with %s', async (cause, message) => {
    const onClose = vi.fn();
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    await render(ActionDialog, props({ onClose, onConfirm: () => Promise.reject(cause) }));
    await confirmButton().click();
    await expect.element(page.getByRole('alert')).toHaveTextContent(message);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('has forgotten the failure when opened again', async () => {
    const onConfirm = () => Promise.reject(new Error('The bridge is not reachable'));
    const screen = await render(ActionDialog, props({ onConfirm }));
    await confirmButton().click();
    await expect.element(page.getByRole('alert')).toBeInTheDocument();
    await screen.rerender({ open: false });
    await screen.rerender({ open: true });
    await expect.poll(() => page.getByRole('alert').elements()).toHaveLength(0);
  });

  it('does not run the action when the input is not valid', async () => {
    const onConfirm = vi.fn(() => Promise.resolve());
    const validate = vi.fn(() => false);
    await render(ActionDialog, props({ onConfirm, validate }));
    await confirmButton().click();
    await vi.waitFor(() => expect(validate).toHaveBeenCalled());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  describe('with a text field', () => {
    const withField = createRawSnippet(() => ({
      render: () => '<md-outlined-text-field label="Name"></md-outlined-text-field>',
    }));
    const input = () =>
      document.querySelector('md-outlined-text-field')!.shadowRoot!.querySelector('input')!;

    it('confirms with Enter in the field, as a native form does', async () => {
      await import('@material/web/textfield/outlined-text-field.js');
      const onConfirm = vi.fn(() => Promise.resolve());
      await render(ActionDialog, props({ onConfirm, children: withField }));
      await expect
        .poll(() =>
          document.querySelector('md-outlined-text-field')?.shadowRoot?.querySelector('input'),
        )
        .toBeTruthy();
      input().focus();
      await userEvent.keyboard('{Enter}');
      await vi.waitFor(() => expect(onConfirm).toHaveBeenCalledOnce());
    });

    it('validates first when Enter is pressed in the field', async () => {
      await import('@material/web/textfield/outlined-text-field.js');
      const onConfirm = vi.fn(() => Promise.resolve());
      const validate = vi.fn(() => false);
      await render(ActionDialog, props({ onConfirm, validate, children: withField }));
      await expect
        .poll(() =>
          document.querySelector('md-outlined-text-field')?.shadowRoot?.querySelector('input'),
        )
        .toBeTruthy();
      input().focus();
      await userEvent.keyboard('{Enter}');
      await vi.waitFor(() => expect(validate).toHaveBeenCalled());
      expect(onConfirm).not.toHaveBeenCalled();
    });
  });

  it('is no form landmark', async () => {
    await render(ActionDialog, props());
    await expect.element(page.getByText('This cannot be undone.')).toBeVisible();
    expect(page.getByRole('form').elements()).toHaveLength(0);
  });

  it('has no axe violations', async () => {
    const { container } = await render(ActionDialog, props());
    await expect.element(page.getByText('This cannot be undone.')).toBeVisible();
    await expectNoAxeViolations(container);
  });
});
