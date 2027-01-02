import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
import '#lib/styles/global.css';
import { expectNoAxeViolations } from '../../../test/axe.js';
import SpeechLog from './SpeechLog.svelte';

const entry = (seq: number, patch: Partial<SpeechEntryDto> = {}): SpeechEntryDto => ({
  seq,
  kind: 'speech',
  text: `spoken ${seq}`,
  receivedAt: '2026-11-12T09:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: null,
  sessionId: 3,
  ...patch,
});

const props = (patch: Record<string, unknown> = {}) => ({
  scope: 3,
  heading: 'Checkout flow #3',
  entries: [entry(1), entry(2, { kind: 'marker', text: 'step 3', source: 'api' }), entry(3)],
  connection: 'live' as const,
  canMark: true,
  onAddMarker: () => Promise.resolve(),
  canClear: false,
  onClear: () => Promise.resolve(),
  canDelete: false,
  onDelete: () => Promise.resolve(),
  onRetry: () => {},
  ...patch,
});

/** The log's own status. The dialogs' come after it. */
const connectionStatus = () => page.getByRole('status').first();

describe('SpeechLog', () => {
  // Wide enough that the seq column is shown (it is out of sight in a log narrower than 520px).
  beforeEach(async () => {
    await page.viewport(900, 700);
  });

  it('shows the heading and one row per entry with received, text and seq', async () => {
    await render(SpeechLog, props());
    await expect
      .element(page.getByRole('heading', { level: 2, name: 'Checkout flow #3' }))
      .toBeInTheDocument();
    const table = page.getByRole('table', { name: 'Speech' });
    expect(table.getByRole('row').elements()).toHaveLength(4); // header + 3
    await expect.element(table.getByText('spoken 3')).toBeVisible();
    await expect.element(table.getByText('#3', { exact: true })).toBeVisible();
    await expect.element(table.getByText('step 3')).toBeVisible();
  });

  it('offers to load a failed log again, keeping the focus on the page', async () => {
    const onRetry = vi.fn();
    await render(SpeechLog, props({ entries: [], connection: 'failed', onRetry }));
    await page.getByRole('button', { name: 'Try again' }).click();
    expect(onRetry).toHaveBeenCalledOnce();
    await expect.element(page.getByRole('heading', { level: 2 })).toHaveFocus();
  });

  it('says when older entries are left out', async () => {
    const screen = await render(SpeechLog, props());
    expect(page.getByText(/Older entries are not shown/).elements()).toHaveLength(0);
    await screen.rerender({ olderHidden: true });
    await expect.element(page.getByText(/Older entries are not shown/)).toBeVisible();
  });

  it('sets an error marker apart by its icon and what is read, not by colour alone', async () => {
    const failure = { kind: 'marker' as const, text: 'Test failed: boom', source: 'api' as const };
    await render(
      SpeechLog,
      props({ entries: [entry(1, failure), entry(2, { ...failure, level: 'error' })] }),
    );
    const pills = [...document.querySelectorAll('.pill')];
    expect(pills.map((pill) => pill.querySelector('.visually-hidden')?.textContent)).toEqual([
      'Marker: Test failed: boom',
      'Error marker: Test failed: boom',
    ]);
    expect(pills.map((pill) => pill.querySelector('md-icon')?.textContent)).toEqual([
      'bookmark',
      'error',
    ]);
    expect(getComputedStyle(pills[1]).backgroundColor).not.toBe(
      getComputedStyle(pills[0]).backgroundColor,
    );
  });

  it("shows a marker's further lines below it, as they are", async () => {
    const text = 'Test failed: boom\nExpected: focused\n  Received: inactive';
    await render(
      SpeechLog,
      props({ entries: [entry(1, { kind: 'marker', source: 'api', level: 'error', text })] }),
    );
    expect(document.querySelector('.pill .visually-hidden')?.textContent).toBe(
      'Error marker: Test failed: boom',
    );
    const details = document.querySelector('.details')!;
    expect(details.textContent).toBe('Expected: focused\n  Received: inactive');
    expect(getComputedStyle(details).whiteSpace).toBe('pre-wrap');
    await expect.element(page.getByText(/Received: inactive/)).toBeVisible();
  });

  it('exposes the log to a screen reader unless it is opened on its machine', async () => {
    await render(SpeechLog, props());
    expect(page.getByRole('region', { name: 'Speech log' }).elements()).toHaveLength(1);
    expect(document.querySelector('[aria-hidden="true"] table')).toBeNull();
  });

  it('hides the rows, not the log itself, from a screen reader on its own machine', async () => {
    await render(SpeechLog, props({ local: true }));
    // An application, so a screen reader passes the arrow keys on to it.
    expect(page.getByRole('application', { name: 'Speech log' }).elements()).toHaveLength(1);
    const scroll = document.querySelector('.scroll')!;
    expect(scroll.closest('[aria-hidden="true"]')).toBeNull();
    expect(scroll.querySelector('[aria-hidden="true"] table')).not.toBeNull();
    expect(page.getByRole('table', { name: 'Speech' }).elements()).toHaveLength(0);
    // The heading is still there to read.
    await expect
      .element(page.getByRole('heading', { level: 2, name: 'Checkout flow #3' }))
      .toBeInTheDocument();
  });

  it('hides the empty state too on its own machine', async () => {
    await render(SpeechLog, props({ local: true, entries: [] }));
    expect(document.querySelector('[aria-hidden="true"] .empty')).not.toBeNull();
  });

  it.each([
    ['paused', { paused: true, canPause: true }],
    ['of an ended session', { connection: 'ended' }],
  ])('lets a screen reader on its own machine read a log that is %s', async (_, patch) => {
    const screen = await render(SpeechLog, props({ local: true, ...patch }));
    expect(page.getByRole('region', { name: 'Speech log' }).elements()).toHaveLength(1);
    expect(page.getByRole('table', { name: 'Speech' }).elements()).toHaveLength(1);
    await expectNoAxeViolations(screen.container);
    await screen.rerender({ paused: false, connection: 'live' });
    await expect.element(page.getByRole('application', { name: 'Speech log' })).toBeInTheDocument();
    expect(page.getByRole('table', { name: 'Speech' }).elements()).toHaveLength(0);
  });

  it('pauses and resumes with one button, whose name and icon say what it does', async () => {
    const onPause = vi.fn();
    const onResume = vi.fn();
    const screen = await render(SpeechLog, props({ canPause: true, onPause, onResume }));
    const pause = page.getByRole('button', { name: 'Pause log', exact: true });
    const resume = page.getByRole('button', { name: 'Resume log', exact: true });
    await expect.element(pause).toBeVisible();
    const host = document.querySelector('md-icon-button[title="Pause log"]')!;
    const icon = () => host.querySelector('md-icon')?.textContent;
    expect(icon()).toBe('pause');
    await pause.click();
    expect(onPause).toHaveBeenCalledOnce();

    await screen.rerender({ paused: true, newer: 1 });
    await expect.element(resume).toBeVisible();
    // The state is in the name: with a pressed state too, they would contradict each other.
    await expect.element(resume).not.toHaveAttribute('aria-pressed');
    expect(icon()).toBe('play_arrow');
    expect(host.getAttribute('title')).toBe('Resume log');
    // The same button, so it keeps the focus.
    expect(document.activeElement).toBe(host);
    await expect.element(page.getByText('Log paused. 1 new entry.')).toBeVisible();
    // Seen, not announced: it changes with every entry.
    await screen.rerender({ newer: 2 });
    await expect.element(page.getByText('Log paused. 2 new entries.')).toBeVisible();
    expect(connectionStatus().element().textContent).toBe('');

    await resume.click();
    expect(onResume).toHaveBeenCalledOnce();
    await screen.rerender({ paused: false });
    await expect.element(pause).toBeVisible();
    expect(icon()).toBe('pause');
  });

  it('offers to pause only where asked, but always to resume', async () => {
    const screen = await render(SpeechLog, props({ canPause: false }));
    expect(page.getByRole('button', { name: 'Pause log' }).elements()).toHaveLength(0);
    await screen.rerender({ paused: true });
    await expect.element(page.getByRole('button', { name: 'Resume log' })).toBeVisible();
  });

  it.each([
    ['the session ends', 'Pause log', { canPause: true }],
    ['the log of an ended session resumes', 'Resume log', { paused: true }],
  ])('moves the focus to the heading when %s', async (_, name, patch) => {
    const screen = await render(SpeechLog, props({ canDelete: true, ...patch }));
    const button = page.getByRole('button', { name, exact: true });
    await button.click();
    await screen.rerender({ canPause: false, paused: false, connection: 'ended' });
    await expect.element(button).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { level: 2 })).toHaveFocus();
  });

  it('leaves the focus alone when the pause button goes away without it', async () => {
    const screen = await render(SpeechLog, props({ canDelete: true, canPause: true }));
    const other = document.querySelector<HTMLElement>('md-icon-button[title="Delete session"]')!;
    other.focus();
    await screen.rerender({ canPause: false, connection: 'ended' });
    await expect.element(page.getByRole('button', { name: 'Pause log' })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(other);
  });

  /** A log low enough to scroll, with a button after it for `Tab` to go on to. */
  async function renderScrolling(patch: Record<string, unknown>) {
    const target = document.body.appendChild(document.createElement('div'));
    target.style.height = '300px';
    const after = document.body.appendChild(document.createElement('button'));
    onTestFinished(() => {
      target.remove();
      after.remove();
    });
    const entries = Array.from({ length: 100 }, (_, index) => entry(index + 1));
    await render(SpeechLog, { target, props: props({ entries, canClear: true, ...patch }) });
    const scroll = target.querySelector<HTMLElement>('.scroll')!;
    expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
    return { scroll, after };
  }

  /** Whether `scroll` had the focus on the way through the whole log with `Tab`. */
  async function tabReaches(scroll: HTMLElement, after: HTMLElement): Promise<boolean> {
    let reached = false;
    // The toolbar's two buttons, the log and the button after it.
    for (let press = 0; press < 4 && document.activeElement !== after; press++) {
      await userEvent.tab();
      reached ||= document.activeElement === scroll;
    }
    expect(document.activeElement).toBe(after);
    return reached;
  }

  it.each([false, true])(
    'can be reached with Tab to scroll it by keyboard (local: %s)',
    async (local) => {
      const { scroll, after } = await renderScrolling({ local });
      expect(await tabReaches(scroll, after)).toBe(true);
      scroll.focus();
      await userEvent.keyboard('{Home}');
      await vi.waitFor(() => expect(scroll.scrollTop).toBe(0));
    },
  );

  it('keeps the focus of a click on a hidden row on the log itself', async () => {
    const { scroll } = await renderScrolling({ local: true });
    await page.getByText('spoken 100').click();
    expect(document.activeElement).toBe(scroll);
  });

  it('has the heading below the page heading, and no landmark that repeats its name', async () => {
    await render(SpeechLog, props());
    expect(document.querySelector('h1')).toBeNull();
    expect(page.getByRole('region', { name: 'Checkout flow #3' }).elements()).toHaveLength(0);
  });

  it('has no gap column', async () => {
    await render(SpeechLog, props());
    const headers = page.getByRole('columnheader').elements();
    const names = headers.map((header) => header.ariaLabel ?? header.textContent);
    expect(names.map((name) => name.trim().toLowerCase())).toEqual([
      'received',
      'spoken text',
      'seq',
    ]);
  });

  it('explains the seq number in a tooltip and as the table description', async () => {
    await render(SpeechLog, props());
    await expect
      .element(page.getByRole('columnheader', { name: 'Seq', exact: true }))
      .toBeVisible();
    const help = document.querySelector('th [title]')!;
    expect(help.getAttribute('title')).toContain("Seq is the entry's number in the API");
    await expect
      .element(page.getByRole('table', { name: 'Speech' }))
      .toHaveAccessibleDescription(help.getAttribute('title'));
  });

  // A marker's hidden "Marker:" label is absolutely positioned: outside its row, it would escape
  // the log's scroll area and make the page scroll too.
  it('keeps the page from scrolling when markers lie far down the log', async () => {
    const target = document.body.appendChild(document.createElement('div'));
    target.style.height = '300px';
    const entries = Array.from({ length: 100 }, (_, index) =>
      entry(index + 1, index % 10 === 9 ? { kind: 'marker', source: 'api' } : {}),
    );
    await render(SpeechLog, { target, props: props({ entries }) });
    const log = document.querySelector('.scroll')!;
    expect(log.scrollHeight).toBeGreaterThan(window.innerHeight);
    const root = document.documentElement;
    expect(root.scrollHeight).toBe(root.clientHeight);
    target.remove();
  });

  it("tints the rows that just arrived by the bridge's clock", async () => {
    const at = Date.parse('2026-11-12T09:00:10.000Z');
    const entries = [entry(1), entry(2, { receivedAt: new Date(at - 1000).toISOString() })];
    await render(SpeechLog, props({ entries, bridgeNow: () => at }));
    const rows = [...document.querySelectorAll('tbody tr')];
    expect(rows.map((row) => row.classList.contains('fresh'))).toEqual([false, true]);
  });

  it('shows an empty state without entries', async () => {
    await render(SpeechLog, props({ entries: [] }));
    await expect.element(page.getByText('No speech yet')).toBeVisible();
    // The header stays, so it doesn't come and go while another scope loads.
    expect(page.getByRole('columnheader').elements()).toHaveLength(3);
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
  });

  it('offers to add a marker only where one would show up', async () => {
    await render(SpeechLog, props({ canMark: false }));
    expect(document.querySelector('[role="toolbar"]')).toBeNull();
    expect(page.getByRole('button', { name: 'Add marker' }).elements()).toHaveLength(0);
  });

  it('offers to clear only where asked, and not an empty log', async () => {
    await render(SpeechLog, props({ canMark: false }));
    expect(page.getByRole('button', { name: 'Clear speech' }).elements()).toHaveLength(0);
  });

  it('disables clearing without entries', async () => {
    await render(SpeechLog, props({ canMark: false, canClear: true, entries: [] }));
    await expect.element(page.getByRole('button', { name: 'Clear speech' })).toBeDisabled();
  });

  it('clears the speech only after the dialog is confirmed', async () => {
    const onClear = vi.fn(() => Promise.resolve());
    await render(SpeechLog, props({ canMark: false, canClear: true, onClear }));
    await page.getByRole('button', { name: 'Clear speech' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect(onClear).not.toHaveBeenCalled();
    await page.getByRole('button', { name: 'Clear speech' }).click();
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await vi.waitFor(() => expect(onClear).toHaveBeenCalledOnce());
  });

  it('says that the session keeps running only when clearing a session', async () => {
    const screen = await render(SpeechLog, props({ canMark: false, canClear: true }));
    await page.getByRole('button', { name: 'Clear speech' }).click();
    await expect.element(page.getByText(/session keeps running/)).toBeInTheDocument();
    await screen.rerender({ scope: 'none', heading: 'Records outside sessions' });
    await page.getByRole('button', { name: 'Clear speech' }).click();
    await expect.element(page.getByText(/speech of Records outside sessions/)).toBeVisible();
    expect(page.getByText(/session keeps running/).elements()).toHaveLength(0);
  });

  it('shows the message when the speech cannot be cleared', async () => {
    const onClear = vi.fn(() => Promise.reject(new Error('The bridge is not reachable')));
    await render(SpeechLog, props({ canMark: false, canClear: true, onClear }));
    await page.getByRole('button', { name: 'Clear speech' }).click();
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect.element(page.getByRole('alert')).toHaveTextContent('The bridge is not reachable');
  });

  it('offers to delete only an ended session, and asks first', async () => {
    await render(SpeechLog, props({ canMark: false }));
    expect(page.getByRole('button', { name: 'Delete session' }).elements()).toHaveLength(0);
  });

  it('deletes the session after the dialog is confirmed', async () => {
    const onDelete = vi.fn(() => Promise.resolve());
    await render(SpeechLog, props({ canMark: false, canDelete: true, onDelete }));
    await page.getByRole('button', { name: 'Delete session' }).click();
    expect(onDelete).not.toHaveBeenCalled();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await vi.waitFor(() => expect(onDelete).toHaveBeenCalledOnce());
  });

  it('shows the message when the session cannot be deleted', async () => {
    const onDelete = vi.fn(() => Promise.reject(new Error('The bridge is not reachable')));
    await render(SpeechLog, props({ canMark: false, canDelete: true, onDelete }));
    await page.getByRole('button', { name: 'Delete session' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect.element(page.getByRole('alert')).toHaveTextContent('The bridge is not reachable');
  });

  it('adds a marker from the dialog with a trimmed label', async () => {
    const onAddMarker = vi.fn(() => Promise.resolve());
    await render(SpeechLog, props({ onAddMarker }));
    await page.getByRole('button', { name: 'Add marker' }).click();
    await page.getByLabelText('Label').fill('  step 4  ');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await vi.waitFor(() => expect(onAddMarker).toHaveBeenCalledWith('step 4'));
  });

  it('asks for a label instead of adding an empty marker', async () => {
    const onAddMarker = vi.fn(() => Promise.resolve());
    await render(SpeechLog, props({ onAddMarker }));
    await page.getByRole('button', { name: 'Add marker' }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    // Drawn, and in the field's help copy for its description.
    await expect.element(page.getByText('Enter a label.').first()).toBeVisible();
    expect(onAddMarker).not.toHaveBeenCalled();
  });

  it('shows the message when the marker is refused', async () => {
    const onAddMarker = vi.fn(() => Promise.reject(new Error('The bridge is not reachable')));
    await render(SpeechLog, props({ onAddMarker }));
    await page.getByRole('button', { name: 'Add marker' }).click();
    await page.getByLabelText('Label').fill('x');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect.element(page.getByRole('alert')).toHaveTextContent('The bridge is not reachable');
  });

  it('says so while the stream reconnects', async () => {
    await render(SpeechLog, props({ connection: 'reconnecting' }));
    await expect.element(connectionStatus()).toHaveTextContent('Connection lost, reconnecting…');
  });

  it('keeps the status region while the stream is fine, so that a lost connection is announced', async () => {
    const screen = await render(SpeechLog, props({ connection: 'live' }));
    const status = connectionStatus();
    await expect.element(status).toBeInTheDocument();
    await expect.element(status).toHaveTextContent('');
    const region = status.element();
    await screen.rerender({ connection: 'reconnecting' });
    await expect.element(status).toHaveTextContent('Connection lost, reconnecting…');
    expect(status.element()).toBe(region);
  });

  it('says when the stream is back after it was lost, and only then', async () => {
    const screen = await render(SpeechLog, props({ connection: 'connecting' }));
    const status = connectionStatus();
    await screen.rerender({ connection: 'live' });
    await expect.poll(() => status.element().textContent).toBe('');
    await screen.rerender({ connection: 'reconnecting' });
    await expect.element(status).toHaveTextContent('Connection lost, reconnecting…');
    await screen.rerender({ connection: 'live' });
    await expect.element(status).toHaveTextContent('Connected again.');
    // Emptied after a while, so reading the log later doesn't come across it.
    await expect.poll(() => status.element().textContent, { timeout: 7000 }).toBe('');
  });

  it.each([false, true])(
    'moves the focus to the log when Jump to latest goes away (local: %s)',
    async (local) => {
      const { scroll } = await renderScrolling({ local });
      scroll.scrollTop = 0;
      scroll.dispatchEvent(new Event('scroll'));
      const jump = page.getByRole('button', { name: 'Jump to latest' });
      await jump.click();
      await expect.element(jump).not.toBeInTheDocument();
      expect(document.activeElement).toBe(scroll);
    },
  );

  it('says so when the speech could not be loaded', async () => {
    await render(SpeechLog, props({ entries: [], connection: 'failed' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('The speech could not be loaded.');
    expect(page.getByText('No speech yet').elements()).toHaveLength(0);
  });

  it('says that the speech is loading, not that there is none', async () => {
    const screen = await render(SpeechLog, props({ entries: [], connection: 'connecting' }));
    await expect.element(page.getByText('Loading the speech…')).toBeVisible();
    expect(page.getByText('No speech yet').elements()).toHaveLength(0);
    await screen.rerender(props({ entries: [], connection: 'live' }));
    await expect.element(page.getByText('No speech yet')).toBeVisible();
  });

  it('explains an ended session without entries', async () => {
    await render(SpeechLog, props({ entries: [], connection: 'ended' }));
    await expect.element(page.getByText('No entries left')).toBeVisible();
  });

  it('has no axe violations', async () => {
    const failure = entry(4, {
      kind: 'marker',
      text: 'Test failed',
      source: 'api',
      level: 'error',
    });
    const { container } = await render(
      SpeechLog,
      props({ entries: [...props().entries, failure] }),
    );
    await expectNoAxeViolations(container);
  });
});

describe('SpeechLog dialogs when the log changes under them', () => {
  const openDialogs = () =>
    [...document.querySelectorAll('md-dialog')].filter((dialog) => dialog.open).length;

  const dialogs = [
    { button: 'Add marker', can: 'canMark' },
    { button: 'Clear speech', can: 'canClear' },
    { button: 'Delete session', can: 'canDelete' },
  ];
  const only = (can: string) => ({ canMark: false, [can]: true });

  it.each(dialogs)(
    'closes "$button" when it is no longer offered, and keeps it closed',
    async ({ button, can }) => {
      const screen = await render(SpeechLog, props(only(can)));
      await page.getByRole('button', { name: button }).click();
      await expect.poll(openDialogs).toBe(1);
      await screen.rerender({ [can]: false });
      await expect.poll(openDialogs).toBe(0);
      await screen.rerender({ scope: 'none', heading: 'Records outside sessions', [can]: true });
      await expect.element(page.getByRole('button', { name: button })).toBeInTheDocument();
      expect(openDialogs()).toBe(0);
    },
  );

  it.each(dialogs.filter(({ can }) => can !== 'canMark'))(
    'closes "$button" when the log shows another scope',
    async ({ button, can }) => {
      const onClear = vi.fn(() => Promise.resolve());
      const onDelete = vi.fn(() => Promise.resolve());
      const screen = await render(SpeechLog, props({ ...only(can), onClear, onDelete }));
      await page.getByRole('button', { name: button }).click();
      await expect.poll(openDialogs).toBe(1);
      await screen.rerender({ scope: 4, heading: 'Another run #4' });
      await expect.poll(openDialogs).toBe(0);
      expect(onClear).not.toHaveBeenCalled();
      expect(onDelete).not.toHaveBeenCalled();
    },
  );

  it('still names the deleted session while the dialog closes', async () => {
    const screen = await render(SpeechLog, props(only('canDelete')));
    await page.getByRole('button', { name: 'Delete session' }).click();
    await expect.poll(openDialogs).toBe(1);
    const dialog = [...document.querySelectorAll('md-dialog')].find(({ open }) => open)!;
    await screen.rerender({ scope: 4, heading: 'Another run #4' });
    expect(dialog.open).toBe(false);
    expect(dialog.textContent).toContain('Checkout flow #3');
    expect(dialog.textContent).not.toContain('Another run #4');
  });

  it('keeps a marker being typed when the log follows another session', async () => {
    const screen = await render(SpeechLog, props());
    await page.getByRole('button', { name: 'Add marker' }).click();
    await page.getByLabelText('Label').fill('step 4');
    await screen.rerender({ scope: 4, heading: 'Another run #4' });
    expect(openDialogs()).toBe(1);
    await expect.element(page.getByLabelText('Label')).toHaveValue('step 4');
  });

  const heading = (name: string) => page.getByRole('heading', { level: 2, name });

  it('gives the focus to the heading when a clear leaves Clear speech unavailable', async () => {
    const screen = await render(SpeechLog, props(only('canClear')));
    await page.getByRole('button', { name: 'Clear speech' }).click();
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect.poll(openDialogs).toBe(0);
    await screen.rerender({ entries: [] });
    await expect.element(page.getByRole('button', { name: 'Clear speech' })).toBeDisabled();
    await expect.poll(() => document.activeElement).toBe(heading('Checkout flow #3').element());
  });

  it('gives the focus to the heading of the log shown after Delete session', async () => {
    const onDelete = vi.fn(() => Promise.resolve());
    const screen = await render(SpeechLog, props({ ...only('canDelete'), onDelete }));
    await page.getByRole('button', { name: 'Delete session' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    // The page shows the next session, which can't be deleted, before the dialog has closed.
    await vi.waitFor(() => expect(onDelete).toHaveBeenCalledOnce());
    await screen.rerender({ scope: 4, heading: 'Another run #4', canDelete: false });
    await expect.poll(openDialogs).toBe(0);
    await expect.poll(() => document.activeElement).toBe(heading('Another run #4').element());
  });

  it('leaves the focus on Clear speech after Cancel', async () => {
    await render(SpeechLog, props(only('canClear')));
    const clear = page.getByRole('button', { name: 'Clear speech' });
    await clear.click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.poll(openDialogs).toBe(0);
    // The host, not its inner button that the locator finds.
    await expect
      .poll(() => document.activeElement?.getAttribute('aria-label'))
      .toBe('Clear speech');
  });

  it('stays open while the log only gets new speech', async () => {
    const screen = await render(SpeechLog, props(only('canClear')));
    await page.getByRole('button', { name: 'Clear speech' }).click();
    await screen.rerender({ entries: [entry(1), entry(4)] });
    await expect.poll(openDialogs).toBe(1);
  });
});

describe('SpeechLog in a narrow window', () => {
  it('hides the seq column from sight only in a narrow log', async () => {
    await page.viewport(400, 700);
    await render(SpeechLog, props());
    const table = page.getByRole('table', { name: 'Speech' });
    const header = table.getByRole('columnheader', { name: 'Seq' });
    const seq = table.getByRole('cell', { name: '#3', exact: true });
    // In the accessibility tree, as in a wide log, so a screen reader still has the column…
    await expect.element(header).toBeInTheDocument();
    await expect.element(seq).toBeInTheDocument();
    // …but it takes no room: the text column is as wide as the row less the time.
    for (const cell of [header, seq]) {
      expect(cell.element().getBoundingClientRect().width).toBeLessThanOrEqual(1);
    }
    // And the page doesn't scroll sideways.
    const root = document.documentElement;
    expect(root.scrollWidth).toBe(root.clientWidth);
  });
});
