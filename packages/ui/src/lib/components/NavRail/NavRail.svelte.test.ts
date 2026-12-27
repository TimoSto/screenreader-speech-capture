import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { NavItem } from '#lib/core/navigation.js';
import { expectNoAxeViolations } from '../../../test/axe.js';
import NavRail from './NavRail.svelte';

const items: NavItem[] = [
  { href: '/ui', label: 'Monitor', icon: 'monitor', exact: true },
  { href: '/ui/settings', label: 'Settings', icon: 'settings' },
  { href: '/ui/setup', label: 'Setup', icon: 'build' },
];

describe('NavRail', () => {
  it('lists the three pages in a labelled navigation', async () => {
    await render(NavRail, { items, currentPath: '/ui' });
    const nav = page.getByRole('navigation', { name: 'Pages' });
    await expect.element(nav.getByRole('link', { name: 'Monitor' })).toBeInTheDocument();
    await expect.element(nav.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    await expect.element(nav.getByRole('link', { name: 'Setup' })).toBeInTheDocument();
  });

  it.each([
    ['/ui/', 'Monitor'],
    ['/ui/settings', 'Settings'],
    ['/ui/setup', 'Setup'],
  ])('marks only the page of %s as current', async (currentPath, name) => {
    await render(NavRail, { items, currentPath });
    await expect.element(page.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    const current = page
      .getByRole('link')
      .elements()
      .filter((e) => e.ariaCurrent === 'page');
    expect(current).toHaveLength(1);
  });

  const link = (name: string) => page.getByRole('link', { name, exact: true });

  // Checked on the attribute: Playwright computes the name without the icon text either way.
  it('names every link by its visible label alone', async () => {
    await render(NavRail, { items, currentPath: '/ui' });
    const names = page
      .getByRole('link')
      .elements()
      .map((e) => document.getElementById(e.getAttribute('aria-labelledby')!)?.textContent);
    expect(names).toEqual(['Monitor', 'Settings', 'Setup']);
  });

  // Without it, SvelteKit moves the focus to the body once the chosen page is there. On the
  // attribute: its router isn't loaded here.
  it('keeps the focus on a link while its page is loaded', async () => {
    await render(NavRail, { items, currentPath: '/ui' });
    const options = page
      .getByRole('link')
      .elements()
      .map((e) => e.getAttribute('data-sveltekit-reset'));
    expect(options).toEqual(['false', 'false', 'false']);
  });

  it('has every link in the tab order', async () => {
    await render(NavRail, { items, currentPath: '/ui/settings' });
    for (const { label } of items) {
      await userEvent.tab();
      await expect.element(link(label)).toHaveFocus();
    }
  });

  it('links to the accessibility statement in a new tab, after the pages', async () => {
    const statementUrl = 'https://example.test/ACCESSIBILITY.md';
    await render(NavRail, { items, currentPath: '/ui', statementUrl });
    const statement = link('Accessibility statement (opens in new tab)');
    await expect.element(statement).toHaveAttribute('href', statementUrl);
    await expect.element(statement).toHaveAttribute('target', '_blank');
    // Starts with what is shown, for voice control.
    expect(statement.element().textContent).toContain('Accessibility');
    for (let index = 0; index <= items.length; index++) await userEvent.tab();
    await expect.element(statement).toHaveFocus();
  });

  it.each(['Monitor', 'Settings', 'Setup', 'Accessibility statement (opens in new tab)'])(
    'shows the pointer over the label of %s in its indicator',
    async (name) => {
      await render(NavRail, {
        items,
        currentPath: '/ui',
        statementUrl: 'https://example.test/ACCESSIBILITY.md',
      });
      const element = link(name).element();
      await userEvent.hover(element.querySelector('.label')!);
      await expect
        .poll(() => element.querySelector('md-ripple')?.shadowRoot?.querySelector('.hovered'))
        .toBeTruthy();
    },
  );

  it('moves between the links with the arrow keys', async () => {
    await render(NavRail, { items, currentPath: '/ui' });
    await userEvent.tab();
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(link('Settings')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(link('Setup')).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(link('Settings')).toHaveFocus();
  });

  it.each([
    ['Space', ' '],
    ['Enter', '{Enter}'],
  ])('activates the focused link once with %s', async (_, keys) => {
    await render(NavRail, { items, currentPath: '/ui' });
    const element = link('Settings').element() as HTMLAnchorElement;
    // Keeps the test page where it is.
    const clicked = vi.fn((event: Event) => event.preventDefault());
    element.addEventListener('click', clicked);
    element.focus();
    await userEvent.keyboard(keys);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  describe('on the link to the page already shown', () => {
    // The test page stands for the shown one.
    const here: NavItem[] = [
      { href: location.href, label: 'Monitor', icon: 'monitor', exact: true },
      { href: '/ui/settings', label: 'Settings', icon: 'settings' },
    ];

    /** Whether the rail stopped the next clicks; the window stops the rest, to keep the page. */
    function watchClicks(): boolean[] {
      const stopped: boolean[] = [];
      const onClick = (event: Event) => {
        stopped.push(event.defaultPrevented);
        event.preventDefault();
      };
      window.addEventListener('click', onClick);
      onTestFinished(() => window.removeEventListener('click', onClick));
      return stopped;
    }

    it.each([
      ['Space', ' '],
      ['Enter', '{Enter}'],
    ])('keeps the focus on %s and says it is the current page', async (_, keys) => {
      const stopped = watchClicks();
      await render(NavRail, { items: here, currentPath: location.pathname });
      await expect.element(page.getByRole('status')).toHaveTextContent('');
      (link('Monitor').element() as HTMLAnchorElement).focus();
      await userEvent.keyboard(keys);
      await expect.element(page.getByRole('status')).toHaveTextContent('Monitor, current page');
      await expect.element(link('Monitor')).toHaveFocus();
      expect(stopped).toEqual([true]);
    });

    it('says it again every time, emptying the region in between', async () => {
      watchClicks();
      await render(NavRail, { items: here, currentPath: location.pathname });
      const status = page.getByRole('status');
      await link('Monitor').click();
      await expect.element(status).toHaveTextContent('Monitor, current page');
      const texts: string[] = [];
      const observer = new MutationObserver(() => texts.push(status.element().textContent));
      observer.observe(status.element(), { subtree: true, childList: true, characterData: true });
      onTestFinished(() => observer.disconnect());
      await link('Monitor').click();
      await expect.poll(() => texts).toEqual(['', 'Monitor, current page']);
    });

    it('forgets what it said once another page is shown', async () => {
      watchClicks();
      const screen = await render(NavRail, { items: here, currentPath: location.pathname });
      await link('Monitor').click();
      await expect.element(page.getByRole('status')).toHaveTextContent('Monitor, current page');
      await screen.rerender({ items: here, currentPath: '/ui/settings' });
      await expect.element(page.getByRole('status')).toHaveTextContent('');
    });

    it('leaves a click with a modifier to the browser', async () => {
      const stopped = watchClicks();
      await render(NavRail, { items: here, currentPath: location.pathname });
      await link('Monitor').click({ modifiers: ['Shift'] });
      expect(stopped).toEqual([false]);
    });

    it('lets every other link navigate', async () => {
      const stopped = watchClicks();
      await render(NavRail, { items: here, currentPath: location.pathname });
      await link('Settings').click();
      expect(stopped).toEqual([false]);
    });
  });

  it('keeps every label inside its link at twice the text size', async () => {
    const root = document.documentElement;
    root.style.fontSize = '32px';
    // The tokens aren't loaded here.
    root.style.setProperty('--app-rail-width', '80px');
    root.style.setProperty('--md-sys-typescale-label-medium-size', '0.75rem');
    try {
      await render(NavRail, {
        items,
        currentPath: '/ui',
        statementUrl: 'https://example.test/ACCESSIBILITY.md',
      });
      for (const element of page.getByRole('link').elements()) {
        const label = element.querySelector<HTMLElement>('.label')!;
        const outer = element.getBoundingClientRect();
        const inner = label.getBoundingClientRect();
        expect(getComputedStyle(label).fontSize).toBe('24px');
        expect(inner.left).toBeGreaterThanOrEqual(outer.left);
        expect(inner.right).toBeLessThanOrEqual(outer.right);
        expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
      }
    } finally {
      root.removeAttribute('style');
    }
  });
});

describe('NavRail accessibility', () => {
  it('has no axe violations', async () => {
    const { container } = await render(NavRail, {
      items,
      currentPath: '/ui',
      statementUrl: 'https://example.test/ACCESSIBILITY.md',
    });
    await expectNoAxeViolations(container);
  });
});
