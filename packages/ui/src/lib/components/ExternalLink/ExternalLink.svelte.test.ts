import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import '#lib/styles/global.css';
import ExternalLink from './ExternalLink.svelte';

const props = { href: 'https://example.test/docs', text: 'Updating the bridge' };

describe('ExternalLink', () => {
  it('opens a new tab and says so after its text', async () => {
    await render(ExternalLink, props);
    const link = page.getByRole('link', {
      name: 'Updating the bridge (opens in new tab)',
      exact: true,
    });
    await expect.element(link).toHaveAttribute('href', props.href);
    await expect.element(link).toHaveAttribute('target', '_blank');
  });

  it('says a hint between the text and the new tab', async () => {
    await render(ExternalLink, { ...props, text: 'robotjs', hint: 'on GitHub' });
    await expect
      .element(
        page.getByRole('link', { name: 'robotjs on GitHub (opens in new tab)', exact: true }),
      )
      .toBeVisible();
  });

  // Chrome drops a space at the edge of a hidden span from what the screen reader gets.
  it('has the whole name in the hidden span, and hides the rest from a screen reader', async () => {
    const { container } = await render(ExternalLink, props);
    const [text, hidden, icon] = container.querySelector('a')!.children;
    expect(text.textContent).toBe('Updating the bridge');
    expect(text.getAttribute('aria-hidden')).toBe('true');
    expect(hidden.textContent).toBe('Updating the bridge (opens in new tab)');
    expect(icon.textContent).toBe('open_in_new');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows the icon as large as the text', async () => {
    const { container } = await render(ExternalLink, props);
    const link = container.querySelector('a')!;
    const { width, height } = link.querySelector('md-icon')!.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(link).fontSize);
    expect(width).toBeCloseTo(size, 0);
    expect(height).toBeCloseTo(size, 0);
  });

  it('has no accessibility violations', async () => {
    const { container } = await render(ExternalLink, props);
    await expectNoAxeViolations(container);
  });
});
