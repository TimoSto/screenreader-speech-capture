import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { Chip } from '#lib/core/status.js';
import '#lib/styles/global.css';
import { expectNoAxeViolations } from '../../../test/axe.js';
import StatusChips from './StatusChips.svelte';

const chips: Chip[] = [
  {
    id: 'playwright',
    text: 'Playwright 1.65.0',
    tone: 'ok',
    icon: 'check_circle',
    description: 'Playwright 1.65.0, running',
  },
  {
    id: 'bridge',
    text: 'Bridge 0.9.0',
    tone: 'neutral',
    icon: 'radio_button_unchecked',
    description: 'Bridge 0.9.0, stopped',
    down: true,
  },
];

const items = () => page.getByRole('listitem').elements();

/** The text a screen reader reads in an item: its content without the `aria-hidden` parts. */
function spokenText(item: Element): string {
  const copy = item.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent.trim();
}

describe('StatusChips', () => {
  // On the content, not the item's accessible name: NVDA skips an `aria-label` on a list item.
  it('lists one chip per entry, with its description as the text to read', async () => {
    await render(StatusChips, { chips, announcement: '' });
    await expect.element(page.getByRole('list', { name: 'Bridge status' })).toBeInTheDocument();
    expect(items().map(spokenText)).toEqual([
      'Playwright 1.65.0, running',
      'Bridge 0.9.0, stopped',
    ]);
  });

  it('shows the short text, hidden from screen readers and as the tooltip', async () => {
    await render(StatusChips, { chips, announcement: '' });
    const face = page.getByTitle('Playwright 1.65.0');
    await expect.element(face.getByText('Playwright 1.65.0', { exact: true })).toBeInTheDocument();
    await expect.element(face).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the icon of the state, hidden from screen readers', async () => {
    await render(StatusChips, { chips, announcement: '' });
    const icons = items().map((item) => item.querySelector('[aria-hidden="true"] md-icon'));
    expect(icons.map((icon) => icon?.textContent)).toEqual([
      'check_circle',
      'radio_button_unchecked',
    ]);
  });

  it('marks only down chips', async () => {
    await render(StatusChips, { chips, announcement: '' });
    const [playwright, bridge] = items();
    expect(bridge.classList.contains('down')).toBe(true);
    expect(playwright.classList.contains('down')).toBe(false);
  });

  it('speaks the announcement through a status region, and nothing when it is empty', async () => {
    const screen = await render(StatusChips, { chips, announcement: '' });
    await expect.element(page.getByRole('status')).toHaveTextContent('');
    await screen.rerender({ chips, announcement: 'Bridge 0.9.0, failed.' });
    await expect.element(page.getByRole('status')).toHaveTextContent('Bridge 0.9.0, failed.');
  });

  it('renders no list without chips', async () => {
    await render(StatusChips, { chips: [], announcement: '' });
    await expect.element(page.getByRole('list')).not.toBeInTheDocument();
  });
});

describe('StatusChips accessibility', () => {
  it('has no axe violations', async () => {
    const { container } = await render(StatusChips, { chips, announcement: '' });
    await expectNoAxeViolations(container);
  });
});
