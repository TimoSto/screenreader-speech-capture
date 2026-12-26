import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/global.css';
import { expectNoAxeViolations } from '../../../test/axe.js';
import ListItem from './ListItem.svelte';

const text = (html: string) => createRawSnippet(() => ({ render: () => html }));
const subtitle = text('<span>#7 · 4 s</span>');
/** The props every row needs. */
const row = { title: 'a', description: 'Session 7', onSelect: () => {} };

/** The option's text without what is hidden from a screen reader. */
const spokenText = () => {
  const spoken = document.querySelector('[role="option"]')!.cloneNode(true) as Element;
  for (const hidden of spoken.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return spoken.textContent.trim();
};

describe('ListItem', () => {
  it('shows the title and the subtitle', async () => {
    await render(ListItem, { ...row, title: 'checkout test', subtitle });
    await expect.element(page.getByText('checkout test', { exact: true })).toBeVisible();
    await expect.element(page.getByText('#7 · 4 s')).toBeVisible();
  });

  it('is an option that says whether it is selected', async () => {
    const screen = await render(ListItem, { ...row, selected: true });
    const option = page.getByRole('option', { name: 'a, Session 7' });
    await expect.element(option).toHaveAttribute('aria-selected', 'true');
    await screen.rerender({ ...row, selected: false });
    await expect.element(option).toHaveAttribute('aria-selected', 'false');
  });

  it('shows an eye only while selected, without moving the title', async () => {
    const screen = await render(ListItem, row);
    const left = () => document.querySelector('.title')!.getBoundingClientRect().left;
    const unselected = left();
    expect(document.querySelector('md-icon')).toBeNull();
    await screen.rerender({ ...row, selected: true });
    expect(document.querySelector('md-icon')?.textContent).toBe('visibility');
    expect(left()).toBe(unselected);
  });

  // One text: two would be two lines in a screen reader's browse mode.
  it('speaks the title and the description as one text, and nothing visible', async () => {
    await render(ListItem, { ...row, subtitle, selected: true });
    // On the DOM: Playwright computes the name without the icon text either way.
    expect(spokenText()).toBe('a, Session 7');
    await expect.element(page.getByRole('option', { name: 'a, Session 7' })).toBeInTheDocument();
  });

  // From the content, Chromium also reads the eye's ligature text, despite its aria-hidden.
  // Checked on the attribute: Playwright computes the name without the icon text either way.
  it('is named by that text alone', async () => {
    await render(ListItem, { ...row, selected: true });
    const labelledBy = document.querySelector('[role="option"]')!.getAttribute('aria-labelledby');
    expect(document.getElementById(labelledBy!)?.textContent).toBe('a, Session 7');
  });

  // WCAG 2.5.3: speech control finds the row by what it shows. The axe rule for it is off (test/axe.ts).
  it('has a name that starts with the visible title', async () => {
    await render(ListItem, { ...row, title: 'checkout test', subtitle });
    const option = document.querySelector('[role="option"]')!;
    const name = document.getElementById(option.getAttribute('aria-labelledby')!)!.textContent;
    const title = option.querySelector<HTMLElement>('.title')!.innerText;
    expect(title).toBe('checkout test');
    expect(name.startsWith(title)).toBe(true);
  });

  it('has the corner radius of md-list-item (8px)', async () => {
    await render(ListItem, row);
    expect(getComputedStyle(document.querySelector('.option')!).borderRadius).toBe('8px');
  });

  it('takes another corner radius through shape', async () => {
    await render(ListItem, { ...row, shape: '28px' });
    expect(getComputedStyle(document.querySelector('.option')!).borderRadius).toBe('28px');
  });

  it.each([
    ['Space', ' '],
    ['Enter', '{Enter}'],
  ])('is selected once with %s', async (_, keys) => {
    const onSelect = vi.fn();
    await render(ListItem, { ...row, onSelect });
    document.querySelector('button')!.focus();
    await userEvent.keyboard(keys);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('calls onSelect when the row is clicked', async () => {
    const onSelect = vi.fn();
    await render(ListItem, { ...row, onSelect });
    await page.getByRole('option', { name: 'a, Session 7' }).click();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('has no accessibility violations inside a listbox', async () => {
    const list = document.body.appendChild(document.createElement('div'));
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Things');
    await render(ListItem, {
      target: list,
      props: { ...row, subtitle, selected: true },
    });
    await expectNoAxeViolations(list);
    list.remove();
  });
});
