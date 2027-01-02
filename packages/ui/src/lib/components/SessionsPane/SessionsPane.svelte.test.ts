import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import '#lib/styles/global.css';
import { expectNoAxeViolations } from '../../../test/axe.js';
import { sessionWith } from '../../../test/session.js';
import SessionsPane from './SessionsPane.svelte';

const session = (patch: Partial<SessionDto>) =>
  sessionWith({ endedAt: '2026-11-12T09:00:07.000Z', entries: 6, ...patch });

const live = session({
  id: 7,
  name: 'agent: audit checkout form',
  run: 'agent-2026-11-12',
  endedAt: null,
  entries: 4,
});
const ended = session({ id: 6, name: 'manual: explore header', entries: 12 });
const now = Date.parse('2026-11-12T09:00:04.000Z');

const props = (patch: Record<string, unknown> = {}) => ({
  sessions: [live, ended],
  currentId: 7,
  outsideEntries: 0,
  selectedId: 7,
  now,
  reachable: true,
  loaded: true,
  onSelect: () => {},
  onStart: () => Promise.resolve(),
  onEnd: () => Promise.resolve(),
  onClearAll: () => Promise.resolve(),
  ...patch,
});

/** `md-icon-button` moves `aria-expanded` from its host to the real `<button>` in its shadow root. */
const innerExpanded = (title: string): string | null | undefined =>
  document
    .querySelector(`md-icon-button[title="${title}"]`)
    ?.shadowRoot?.querySelector('button')
    ?.getAttribute('aria-expanded');

describe('SessionsPane list state', () => {
  const none = { sessions: [], currentId: null, selectedId: 'none' };
  const emptyText = /No sessions in the buffer/;

  it('says there are no sessions once an empty list was read', async () => {
    await render(SessionsPane, props(none));
    await expect.element(page.getByText(emptyText)).toBeVisible();
    expect(page.getByRole('alert').elements()).toHaveLength(0);
  });

  it('claims nothing before a list was read', async () => {
    await render(SessionsPane, props({ ...none, loaded: false }));
    expect(page.getByText(emptyText).elements()).toHaveLength(0);
    expect(page.getByRole('alert').elements()).toHaveLength(0);
  });

  it('says that the bridge is not reachable, not that there are no sessions', async () => {
    const { container } = await render(
      SessionsPane,
      props({ ...none, reachable: false, loaded: false }),
    );
    await expect.element(page.getByRole('alert')).toHaveTextContent('The bridge is not reachable.');
    expect(page.getByText(/last list/).elements()).toHaveLength(0);
    expect(page.getByText(emptyText).elements()).toHaveLength(0);
    await expectNoAxeViolations(container);
  });

  it('keeps the last list and says that it is old', async () => {
    const screen = await render(SessionsPane, props());
    await screen.rerender({ reachable: false });
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('The bridge is not reachable. This is the last list that was read.');
    await expect.element(page.getByText(ended.name)).toBeVisible();
    await screen.rerender({ reachable: true });
    expect(page.getByRole('alert').elements()).toHaveLength(0);
  });
});

describe('SessionsPane collapsing', () => {
  it('has no collapse button without a handler', async () => {
    await render(SessionsPane, props());
    expect(page.getByTitle('Collapse sessions').elements()).toHaveLength(0);
  });

  it('asks to collapse, and says it is expanded', async () => {
    const onToggleCollapse = vi.fn();
    await render(SessionsPane, props({ onToggleCollapse }));
    const button = page.getByTitle('Collapse sessions');
    await expect.poll(() => innerExpanded('Collapse sessions')).toBe('true');
    await button.click();
    expect(onToggleCollapse).toHaveBeenCalledOnce();
  });

  it('keeps only the buttons while collapsed', async () => {
    await render(SessionsPane, props({ collapsed: true, onToggleCollapse: () => {} }));
    await expect.poll(() => innerExpanded('Expand sessions')).toBe('false');
    await expect.element(page.getByTitle('End session #7')).toBeVisible();
    expect(page.getByTitle('Clear all speech').elements()).toHaveLength(0);
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.querySelector('section[aria-labelledby]')).not.toBeNull();
  });

  it('keeps the collapse button where it is when the pane collapses', async () => {
    const rect = () =>
      document.querySelector('md-icon-button.collapse')?.getBoundingClientRect() ?? null;
    const screen = await render(SessionsPane, props({ onToggleCollapse: () => {} }));
    const expanded = rect();
    await screen.rerender({ collapsed: true });
    const collapsed = rect();
    expect(expanded).not.toBeNull();
    expect([collapsed?.left, collapsed?.top]).toEqual([expanded?.left, expanded?.top]);
  });

  it('has no axe violations while collapsed', async () => {
    const { container } = await render(
      SessionsPane,
      props({ collapsed: true, onToggleCollapse: () => {} }),
    );
    await expectNoAxeViolations(container);
  });
});

describe('SessionsPane', () => {
  it('shows the heading, the start/stop button and one row per session', async () => {
    await render(SessionsPane, props());
    await expect.element(page.getByRole('heading', { name: 'Sessions' })).toBeInTheDocument();
    await expect.element(page.getByTitle('End session #7')).toBeVisible();
    const list = page.getByRole('listbox', { name: 'Session to show' });
    // The two sessions and "Records outside sessions".
    expect(list.getByRole('option').elements()).toHaveLength(3);
  });

  it('speaks the facts of a row and marks the selected one', async () => {
    await render(SessionsPane, props());
    const row = page.getByRole('option', {
      name: 'agent: audit checkout form, live, run agent-2026-11-12, Session 7',
    });
    await expect.element(row).toHaveAttribute('aria-selected', 'true');
    await expect
      .element(page.getByRole('option', { name: /manual: explore header/ }))
      .toHaveAttribute('aria-selected', 'false');
  });

  // With a group, NVDA reads every option in browse mode, each line with the list's name again.
  it('holds the options with no group around the session rows', async () => {
    await render(SessionsPane, props());
    expect(document.querySelector('[role="listbox"] [role="group"]')).toBeNull();
  });

  it('keeps the spoken text of the live row while its duration and entries grow', async () => {
    const screen = await render(SessionsPane, props());
    const spoken = () => document.querySelector('[role="option"] .visually-hidden')!;
    const changes: string[] = [];
    const observer = new MutationObserver(() => changes.push(spoken().textContent));
    observer.observe(spoken(), { subtree: true, childList: true, characterData: true });
    onTestFinished(() => observer.disconnect());
    await screen.rerender(props({ sessions: [{ ...live, entries: 9 }, ended], now: now + 60_000 }));
    // The visible line follows.
    await expect.element(page.getByText('9 entries')).toBeVisible();
    await expect.element(page.getByText('1 min 4 s')).toBeVisible();
    expect(changes).toEqual([]);
  });

  it('keeps the session rows fully rounded (28px), unlike the 8px default of a list item', async () => {
    await render(SessionsPane, props());
    for (const row of document.querySelectorAll('[role="option"]')) {
      expect(getComputedStyle(row).borderRadius).toBe('28px');
    }
  });

  it('says and shows that a session with an error marker failed', async () => {
    const failed = { ...ended, errorMarkers: 1 };
    await render(SessionsPane, props({ sessions: [live, failed] }));
    await expect
      .element(
        page.getByRole('option', {
          name: 'manual: explore header, failed, 7 s, 12 entries, Session 6',
        }),
      )
      .toBeInTheDocument();
    const meta = [...document.querySelectorAll('.meta')];
    expect(meta[0].querySelector('.failed')).toBeNull();
    expect(meta[1].querySelector('.failed md-icon')?.textContent).toBe('error');
    expect(meta[1].textContent).toContain('failed');
  });

  it('labels the entry count in the visible meta line', async () => {
    await render(SessionsPane, props());
    const meta = [...document.querySelectorAll('.meta')].map((el) => el.textContent);
    expect(meta[0]).toContain('4 entries');
    expect(meta[1]).toContain('12 entries');
  });

  // The row cuts the run and the id off, and ListItem cannot title its subtitle.
  it('has the full meta line as its tooltip', async () => {
    await render(SessionsPane, props());
    const titles = [...document.querySelectorAll('.meta')].map((el) => el.getAttribute('title'));
    expect(titles).toEqual(['agent-2026-11-12 · 4 s · 4 entries · #7', '7 s · 12 entries · #6']);
  });

  it('toggles the header button between play and stop with the live session', async () => {
    await render(SessionsPane, props({ currentId: null }));
    expect(page.getByTitle('Start a session').elements()).toHaveLength(1);
    expect(page.getByTitle('End session #7').elements()).toHaveLength(0);
    expect(document.querySelector('md-icon-button.start md-icon')?.textContent).toBe('play_arrow');
  });

  const option = (name: RegExp) => page.getByRole('option', { name });
  const first = /audit checkout form/;
  const second = /explore header/;
  const outside = /Records outside sessions/;

  /**
   * Focus starts on the collapse button, so one Tab goes to the clear button, two to the start
   * button and three to the list.
   */
  const tabIntoList = async () => {
    (document.querySelector('md-icon-button.collapse') as HTMLElement).focus();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
  };

  it.each([
    [7, first],
    [6, second],
    ['none', outside],
    [null, first],
  ])(
    'is entered with Tab on the selected option (%s), else the first',
    async (selectedId, name) => {
      await render(SessionsPane, props({ selectedId, onToggleCollapse: () => {} }));
      await tabIntoList();
      await expect.element(option(name)).toHaveFocus();
    },
  );

  it('is one tab stop', async () => {
    await render(SessionsPane, props({ selectedId: 6, onToggleCollapse: () => {} }));
    const after = document.body.appendChild(document.createElement('button'));
    try {
      await tabIntoList();
      await userEvent.tab();
      expect(document.activeElement).toBe(after);
      await userEvent.tab({ shift: true });
      await expect.element(option(second)).toHaveFocus();
    } finally {
      after.remove();
    }
  });

  it('moves through all options with the arrows, wrapping around, without selecting', async () => {
    const onSelect = vi.fn();
    await render(SessionsPane, props({ onSelect, onToggleCollapse: () => {} }));
    await tabIntoList();
    for (const [key, name] of [
      ['ArrowDown', second],
      ['ArrowRight', outside],
      ['ArrowDown', first],
      ['ArrowUp', outside],
      ['ArrowLeft', second],
    ] as const) {
      await userEvent.keyboard(`{${key}}`);
      await expect.element(option(name)).toHaveFocus();
    }
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.keyboard(' ');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(6);
  });

  it('goes to the first and the last option with Home and End', async () => {
    const onSelect = vi.fn();
    await render(SessionsPane, props({ onSelect, onToggleCollapse: () => {} }));
    await tabIntoList();
    await userEvent.keyboard('{End}');
    await expect.element(option(outside)).toHaveFocus();
    await userEvent.keyboard('{Home}');
    await expect.element(option(first)).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('stays one tab stop when the rows scroll and "Records outside sessions" is selected', async () => {
    const many = Array.from({ length: 20 }, (_, index) => session({ id: 20 - index }));
    const screen = await render(
      SessionsPane,
      props({ sessions: many, selectedId: 'none', onToggleCollapse: () => {} }),
    );
    screen.container.style.height = '400px';
    const list = document.querySelector('.listbox')!;
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    await tabIntoList();
    await expect.element(option(outside)).toHaveFocus();
  });

  /** Twenty sessions, newest first, in a pane too low for them. */
  const renderLong = async () => {
    // In a small window the row isn't pinned (the compact layout).
    await page.viewport(1000, 700);
    const many = Array.from({ length: 20 }, (_, index) =>
      session({ id: 20 - index, name: `session ${20 - index}` }),
    );
    const screen = await render(
      SessionsPane,
      props({ sessions: many, currentId: null, selectedId: 20, onToggleCollapse: () => {} }),
    );
    screen.container.style.height = '400px';
    const list = document.querySelector<HTMLElement>('.listbox')!;
    const pinned = document.querySelector<HTMLElement>('.outside')!;
    return { list, pinned };
  };

  it('keeps "Records outside sessions" at the bottom of the list while the rows scroll', async () => {
    const { list, pinned } = await renderLong();
    for (const scrollTop of [0, 200, list.scrollHeight]) {
      list.scrollTop = scrollTop;
      expect(pinned.getBoundingClientRect().bottom).toBeCloseTo(
        list.getBoundingClientRect().bottom,
        0,
      );
    }
  });

  it('keeps the focused row in view, never under "Records outside sessions"', async () => {
    const { list, pinned } = await renderLong();
    await tabIntoList();
    const expectInView = () => {
      const row = document.activeElement!.getBoundingClientRect();
      expect(row.top).toBeGreaterThanOrEqual(list.getBoundingClientRect().top - 1);
      expect(row.bottom).toBeLessThanOrEqual(pinned.getBoundingClientRect().top + 1);
    };
    // Down through every row.
    for (let id = 19; id >= 1; id--) {
      await userEvent.keyboard('{ArrowDown}');
      await expect.element(option(new RegExp(`session ${id},`))).toHaveFocus();
      expectInView();
    }
    // Over "Records outside sessions" to the first row, and back to the last one.
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(option(outside)).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(option(/session 20,/)).toHaveFocus();
    expectInView();
    await userEvent.keyboard('{ArrowUp}');
    await userEvent.keyboard('{ArrowUp}');
    await expect.element(option(/session 1,/)).toHaveFocus();
    expectInView();
  });

  it('is a single tab stop on "Records outside sessions" without any session', async () => {
    await render(
      SessionsPane,
      props({
        sessions: [],
        currentId: null,
        selectedId: 'none',
        // The clear button is a tab stop only while there is speech to clear.
        outsideEntries: 3,
        onToggleCollapse: () => {},
      }),
    );
    await tabIntoList();
    await expect.element(option(outside)).toHaveFocus();
  });

  it('is a tab stop again after collapsing and expanding', async () => {
    const screen = await render(SessionsPane, props({ onToggleCollapse: () => {} }));
    await screen.rerender({ collapsed: true });
    await screen.rerender({ collapsed: false });
    expect(document.querySelectorAll('[role="option"][tabindex="0"]')).toHaveLength(1);
  });

  it('fills the height it is given and scrolls the list, not the heading', async () => {
    const many = Array.from({ length: 20 }, (_, index) =>
      session({ id: 20 - index, name: `session ${20 - index}` }),
    );
    const screen = await render(SessionsPane, props({ sessions: many, currentId: null }), {
      baseElement: document.body,
    });
    const container = screen.container;
    container.style.height = '400px';
    const pane = container.querySelector('section')!;
    const list = container.querySelector('.listbox')!;
    expect(pane.getBoundingClientRect().height).toBe(400);
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    const heading = container.querySelector('h2')!.getBoundingClientRect();
    expect(heading.bottom).toBeLessThan(list.getBoundingClientRect().top);
    expect(pane.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      container.getBoundingClientRect().bottom,
    );
  });

  it('selects the clicked session', async () => {
    const onSelect = vi.fn();
    await render(SessionsPane, props({ onSelect }));
    await page.getByRole('option', { name: /manual: explore header/ }).click();
    expect(onSelect).toHaveBeenCalledWith(6);
  });

  it('shows the empty state', async () => {
    await render(SessionsPane, props({ sessions: [], currentId: null, selectedId: null }));
    await expect
      .element(page.getByText('No sessions in the buffer. Start one with the play button.'))
      .toBeVisible();
  });

  it('starts a session from the dialog with a trimmed name and no empty run', async () => {
    const onStart = vi.fn(() => Promise.resolve());
    await render(SessionsPane, props({ onStart, currentId: null }));
    await page.getByTitle('Start a session').click();
    await page.getByLabelText('Name').fill('  checkout test  ');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await vi.waitFor(() => expect(onStart).toHaveBeenCalledWith('checkout test', null));
  });

  it('asks for a name instead of starting without one', async () => {
    const onStart = vi.fn(() => Promise.resolve());
    await render(SessionsPane, props({ onStart, currentId: null }));
    await page.getByTitle('Start a session').click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    // Drawn, and in the field's help copy for its description.
    await expect.element(page.getByText('Enter a name.').first()).toBeVisible();
    expect(onStart).not.toHaveBeenCalled();
  });

  it('shows the bridge message when starting fails', async () => {
    const onStart = vi.fn(() => Promise.reject(new Error('The bridge is not reachable')));
    await render(SessionsPane, props({ onStart, currentId: null }));
    await page.getByTitle('Start a session').click();
    await page.getByLabelText('Name').fill('x');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect.element(page.getByRole('alert')).toHaveTextContent('The bridge is not reachable');
  });

  describe('when another session starts while the start dialog is open', () => {
    const reason = /A session is running/;
    const startButton = () => page.getByRole('button', { name: 'Start', exact: true });
    const openStart = async (onStart: () => Promise<void>) => {
      const screen = await render(SessionsPane, props({ onStart, currentId: null }));
      await page.getByTitle('Start a session').click();
      await page.getByLabelText('Name').fill('checkout');
      return screen;
    };

    it('says so and keeps the dialog, the name and the focus', async () => {
      const screen = await openStart(() => Promise.resolve());
      const focused = document.activeElement;
      expect(focused?.localName).toBe('md-outlined-text-field');
      await screen.rerender({ currentId: 7 });
      await expect.element(page.getByRole('status').filter({ hasText: reason })).toBeVisible();
      await expect.element(page.getByLabelText('Name')).toHaveValue('checkout');
      expect(document.activeElement).toBe(focused);
      await expectNoAxeViolations(screen.container);
    });

    it('starts nothing, says why each time, and starts once that session has ended', async () => {
      const onStart = vi.fn(() => Promise.resolve());
      const screen = await openStart(onStart);
      await screen.rerender({ currentId: 7 });
      await expect.element(page.getByText(reason)).toBeVisible();
      await userEvent.keyboard('{Enter}');
      const alert = page.getByRole('alert').filter({ hasText: reason });
      await expect.element(alert).toBeVisible();
      const first = alert.element();
      await startButton().click();
      // A new element, or the screen reader wouldn't say it again.
      await expect.poll(() => alert.element() === first).toBe(false);
      expect(page.getByText(reason).elements()).toHaveLength(1);
      expect(onStart).not.toHaveBeenCalled();

      await screen.rerender({ currentId: null });
      await expect.poll(() => page.getByText(reason).elements()).toHaveLength(0);
      await startButton().click();
      await vi.waitFor(() => expect(onStart).toHaveBeenCalledWith('checkout', null));
    });

    it('shows the refusal of the bridge only until the list shows the session', async () => {
      const refusal = 'Session 7 was already running';
      const screen = await openStart(() => Promise.reject(new Error(refusal)));
      await startButton().click();
      await expect.element(page.getByText(refusal)).toBeVisible();
      await screen.rerender({ currentId: 7 });
      await expect.element(page.getByText(reason)).toBeVisible();
      expect(page.getByText(refusal).elements()).toHaveLength(0);
      await screen.rerender({ currentId: null });
      await expect.poll(() => page.getByText(reason).elements()).toHaveLength(0);
      expect(page.getByText(refusal).elements()).toHaveLength(0);
    });

    it('announces the next session as a status again after a refused start', async () => {
      const screen = await openStart(() => Promise.resolve());
      await screen.rerender({ currentId: 7 });
      await startButton().click();
      await expect.element(page.getByRole('alert').filter({ hasText: reason })).toBeVisible();
      await screen.rerender({ currentId: null });
      await expect.poll(() => page.getByText(reason).elements()).toHaveLength(0);
      await screen.rerender({ currentId: 8 });
      await expect.element(page.getByRole('status').filter({ hasText: reason })).toBeVisible();
      expect(page.getByRole('alert').elements()).toHaveLength(0);
    });

    it('says nothing again when the dialog is cancelled after a refused start', async () => {
      const screen = await openStart(() => Promise.resolve());
      await screen.rerender({ currentId: 7 });
      await startButton().click();
      const alert = page.getByRole('alert').filter({ hasText: reason });
      await expect.element(alert).toBeVisible();
      const statuses = [...document.querySelectorAll('[role="status"]')];
      let said = '';
      const observer = new MutationObserver(() => {
        said += statuses.map((status) => status.textContent.trim()).join('');
      });
      for (const status of statuses) observer.observe(status, { childList: true, subtree: true });
      const dialog = alert.element().closest('md-dialog')!;
      const closed = new Promise((resolve) => dialog.addEventListener('closed', resolve));
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await closed;
      observer.disconnect();
      expect(said).toBe('');
    });

    it("doesn't take the user's own start for another session", async () => {
      let finish = () => {};
      const onStart = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
      const screen = await openStart(onStart);
      await startButton().click();
      await vi.waitFor(() => expect(onStart).toHaveBeenCalledTimes(1));
      await screen.rerender({ currentId: 8 });
      expect(page.getByText(reason).elements()).toHaveLength(0);
      finish();
      await expect
        .poll(() => [...document.querySelectorAll('md-dialog')].some((dialog) => dialog.open))
        .toBe(false);
      expect(page.getByText(reason).elements()).toHaveLength(0);
    });
  });

  it('asks before ending the live session', async () => {
    const onEnd = vi.fn(() => Promise.resolve());
    await render(SessionsPane, props({ onEnd }));
    await page.getByTitle('End session #7').click();
    await expect.element(page.getByText('End session #7?')).toBeVisible();
    expect(onEnd).not.toHaveBeenCalled();
    await page.getByRole('button', { name: 'End session', exact: true }).click();
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
  });

  it('ends the session the dialog asked about', async () => {
    const onEnd = vi.fn(() => Promise.resolve());
    await render(SessionsPane, props({ onEnd }));
    await page.getByTitle('End session #7').click();
    await page.getByRole('button', { name: 'End session', exact: true }).click();
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledWith(7));
  });

  it.each([
    ['another session starts', 8],
    ['the session ends elsewhere', null],
  ])('withdraws the question to end a session when %s', async (_, currentId) => {
    const onEnd = vi.fn(() => Promise.resolve());
    const screen = await render(SessionsPane, props({ onEnd }));
    const openDialogs = () =>
      [...document.querySelectorAll('md-dialog')].filter((dialog) => dialog.open).length;
    await page.getByTitle('End session #7').click();
    await expect.poll(openDialogs).toBe(1);
    await screen.rerender({ currentId });
    await expect.poll(openDialogs).toBe(0);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('still asks about the same session while the dialog closes', async () => {
    const empty = { ...live, entries: 0 };
    const screen = await render(SessionsPane, props({ sessions: [empty, ended] }));
    await page.getByTitle('End session #7').click();
    await expect.element(page.getByText('Drop session #7?')).toBeVisible();
    await screen.rerender({ sessions: [ended], currentId: null });
    const dialog = [...document.querySelectorAll('md-dialog')].find((each) =>
      each.textContent.includes('Drop session #7?'),
    );
    expect(dialog?.open).toBe(false);
    expect(dialog?.textContent).toContain('has no entries');
  });

  it('keeps the question open while the list is read again', async () => {
    const screen = await render(SessionsPane, props());
    await page.getByTitle('End session #7').click();
    await screen.rerender({ now: now + 3000, sessions: [{ ...live, entries: 5 }, ended] });
    await expect.element(page.getByText('End session #7?')).toBeVisible();
  });

  it('says an empty live session is dropped when it ends', async () => {
    await render(SessionsPane, props({ sessions: [{ ...live, entries: 0 }, ended] }));
    await page.getByTitle('End session #7').click();
    await expect.element(page.getByText('Drop session #7?')).toBeVisible();
    await expect.element(page.getByText(/has no entries, so ending it deletes it/)).toBeVisible();
  });

  describe('clearing all speech', () => {
    const isDisabled = () =>
      document.querySelector<HTMLElement & { disabled: boolean }>(
        'md-icon-button[title="Clear all speech"]',
      )?.disabled;

    it('is disabled without speech in sessions or outside them', async () => {
      await render(SessionsPane, props({ sessions: [{ ...live, entries: 0 }], outsideEntries: 0 }));
      await expect.poll(isDisabled).toBe(true);
    });

    it('is enabled with speech in a session', async () => {
      await render(SessionsPane, props({ outsideEntries: 0 }));
      await expect.poll(isDisabled).toBe(false);
    });

    it('is enabled with speech outside sessions only', async () => {
      await render(
        SessionsPane,
        props({ sessions: [], currentId: null, selectedId: 'none', outsideEntries: 4 }),
      );
      await expect.poll(isDisabled).toBe(false);
    });

    it('asks first, naming the ended sessions, and clears on confirm', async () => {
      const onClearAll = vi.fn(() => Promise.resolve());
      await render(SessionsPane, props({ onClearAll }));
      await page.getByTitle('Clear all speech').click();
      await expect.element(page.getByText('Clear all speech?')).toBeVisible();
      await expect.element(page.getByText(/1 ended session/)).toBeVisible();
      expect(onClearAll).not.toHaveBeenCalled();
      await page.getByRole('button', { name: 'Clear all', exact: true }).click();
      await vi.waitFor(() => expect(onClearAll).toHaveBeenCalledTimes(1));
    });

    it('moves the focus to the heading when clearing leaves the button disabled', async () => {
      const empty = { sessions: [], currentId: null, selectedId: 'none' as const };
      const screen = await render(
        SessionsPane,
        props({
          onClearAll: () => screen.rerender({ ...empty, outsideEntries: 0 }),
        }),
      );
      await page.getByTitle('Clear all speech').click();
      await page.getByRole('button', { name: 'Clear all', exact: true }).click();
      await expect
        .element(page.getByRole('heading', { name: 'Sessions', exact: true }))
        .toHaveFocus();
    });

    it('clears nothing when the question is cancelled', async () => {
      const onClearAll = vi.fn(() => Promise.resolve());
      await render(SessionsPane, props({ onClearAll }));
      await page.getByTitle('Clear all speech').click();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      expect(onClearAll).not.toHaveBeenCalled();
    });
  });

  it('pins a "Records outside sessions" row with its entry count below the list', async () => {
    const onSelect = vi.fn();
    await render(SessionsPane, props({ outsideEntries: 12, onSelect }));
    const row = page.getByRole('option', {
      name: 'Records outside sessions, Speech captured while no session was running, 12 entries',
    });
    await expect.element(row).toHaveAttribute('aria-selected', 'false');
    await row.click();
    expect(onSelect).toHaveBeenCalledWith('none');
  });

  it('keeps the outside row visible while empty, selected only when it is the scope', async () => {
    const screen = await render(SessionsPane, props());
    const row = page.getByRole('option', {
      name: 'Records outside sessions, Speech captured while no session was running, 0 entries',
    });
    await expect.element(row).toHaveAttribute('aria-selected', 'false');
    await screen.rerender(props({ sessions: [], currentId: null, selectedId: 'none' }));
    await expect
      .element(page.getByRole('option', { name: /^Records outside sessions/ }))
      .toHaveAttribute('aria-selected', 'true');
  });

  // Its reading would itself be a new entry outside any session.
  it('keeps the spoken text of the outside row while it grows without a session', async () => {
    const idle = (outsideEntries: number) =>
      props({ sessions: [ended], currentId: null, selectedId: 'none', outsideEntries });
    const screen = await render(SessionsPane, idle(3));
    await expect
      .element(
        page.getByRole('option', {
          name: 'Records outside sessions, Speech captured while no session was running',
          exact: true,
        }),
      )
      .toBeInTheDocument();
    const spoken = document.querySelector('.outside .visually-hidden')!;
    const changes: string[] = [];
    const observer = new MutationObserver(() => changes.push(spoken.textContent));
    observer.observe(spoken, { subtree: true, childList: true, characterData: true });
    onTestFinished(() => observer.disconnect());
    await screen.rerender(idle(4));
    await expect.element(page.getByText('4 entries')).toBeVisible();
    expect(changes).toEqual([]);
  });

  it('hides the outside row while collapsed', async () => {
    await render(SessionsPane, props({ collapsed: true, outsideEntries: 3 }));
    expect(page.getByRole('option', { name: /Records outside sessions/ }).elements()).toHaveLength(
      0,
    );
  });

  it('has no accessibility violations', async () => {
    const screen = await render(SessionsPane, props());
    await expectNoAxeViolations(screen.container);
  });

  // The red "failed" on the selected row's background as well as on the others'.
  it('has no accessibility violations with failed sessions, one of them selected', async () => {
    const screen = await render(
      SessionsPane,
      props({
        sessions: [
          { ...live, errorMarkers: 1 },
          { ...ended, errorMarkers: 2 },
        ],
      }),
    );
    await expectNoAxeViolations(screen.container);
  });
});
