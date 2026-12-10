import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import ErrorPage from './ErrorPage.svelte';

describe('ErrorPage', () => {
  it('names a missing page and links back to the Monitor', async () => {
    await render(ErrorPage, { status: 404, message: 'Not Found', homeHref: '/ui/' });
    await expect
      .element(page.getByRole('heading', { level: 1, name: 'Page not found' }))
      .toBeVisible();
    await expect.element(page.getByText('There is no page at this address.')).toBeVisible();
    const link = page.getByRole('link', { name: 'Back to Monitor' });
    await expect.element(link).toBeVisible();
    await expect.element(link).toHaveAttribute('href', '/ui/');
  });

  it('shows any other error with its message and status', async () => {
    await render(ErrorPage, { status: 500, message: 'Internal Error', homeHref: '/ui/' });
    await expect
      .element(page.getByRole('heading', { level: 1, name: 'Something went wrong' }))
      .toBeVisible();
    await expect.element(page.getByText('Internal Error')).toBeVisible();
    await expect.element(page.getByText('Error 500')).toBeVisible();
  });

  it('hides the illustration from a screen reader', async () => {
    const { container } = await render(ErrorPage, { status: 404, homeHref: '/ui/' });
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('md-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('has no axe violations', async () => {
    const { container } = await render(ErrorPage, { status: 404, homeHref: '/ui/' });
    await expectNoAxeViolations(container);
  });
});
