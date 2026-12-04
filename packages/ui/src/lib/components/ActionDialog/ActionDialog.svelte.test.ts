import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ActionDialog from './ActionDialog.svelte';

const props = (overrides: Partial<Parameters<typeof render<typeof ActionDialog>>[1]> = {}) => ({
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
/** `md-text-button`s in order: "Cancel", then the confirm button. */
const host = (): HTMLElement => document.querySelectorAll<HTMLElement>('md-text-button')[1];

describe('ActionDialog', () => {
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
    await expect.poll(() => host().hasAttribute('soft-disabled')).toBe(false);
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

  it('has no axe violations', async () => {
    const { container } = await render(ActionDialog, props());
    await expect.element(page.getByText('This cannot be undone.')).toBeVisible();
    const results = await axe.run(container);
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
});
