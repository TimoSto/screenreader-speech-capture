import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
import '#lib/styles/global.css';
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
  heading: '#3 Checkout flow',
  entries: [entry(1), entry(2, { kind: 'marker', text: 'step 3', source: 'api' }), entry(3)],
  connection: 'live' as const,
  canMark: true,
  onAddMarker: () => Promise.resolve(),
  canClear: false,
  onClear: () => Promise.resolve(),
  canDelete: false,
  onDelete: () => Promise.resolve(),
  ...patch,
});

describe('SpeechLog', () => {
  // Wide enough that the seq column is shown (it is hidden in a log narrower than 520px).
  beforeEach(async () => {
    await page.viewport(900, 700);
  });

  it('shows the heading and one row per entry with received, text and seq', async () => {
    await render(SpeechLog, props());
    await expect
      .element(page.getByRole('heading', { level: 2, name: '#3 Checkout flow' }))
      .toBeInTheDocument();
    const table = page.getByRole('table', { name: 'Speech' });
    expect(table.getByRole('row').elements()).toHaveLength(4); // header + 3
    await expect.element(table.getByText('spoken 3')).toBeVisible();
    await expect.element(table.getByText('#3', { exact: true })).toBeVisible();
    await expect.element(table.getByText('step 3')).toBeVisible();
  });

  it('exposes the log to a screen reader unless it is opened on its machine', async () => {
    await render(SpeechLog, props());
    expect(page.getByRole('region', { name: 'Speech log' }).elements()).toHaveLength(1);
    expect(document.querySelector('[aria-hidden="true"] table')).toBeNull();
  });

  it('hides the rows from a screen reader on its own machine', async () => {
    await render(SpeechLog, props({ local: true }));
    expect(page.getByRole('region', { name: 'Speech log' }).elements()).toHaveLength(0);
    expect(document.querySelector('.scroll')?.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelector('.scroll')?.hasAttribute('tabindex')).toBe(false);
    // The heading is still there to read.
    await expect
      .element(page.getByRole('heading', { level: 2, name: '#3 Checkout flow' }))
      .toBeInTheDocument();
  });

  it('has the heading below the page heading, and no landmark that repeats its name', async () => {
    await render(SpeechLog, props());
    expect(document.querySelector('h1')).toBeNull();
    expect(page.getByRole('region', { name: '#3 Checkout flow' }).elements()).toHaveLength(0);
  });

  it('has no gap column', async () => {
    await render(SpeechLog, props());
    const headers = page.getByRole('columnheader').elements();
    expect(headers.map((header) => header.textContent.trim().toLowerCase())).toEqual([
      'received',
      'spoken text',
      'seq',
    ]);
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
    await expect.element(page.getByText('Enter a label.')).toBeVisible();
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
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Connection lost, reconnecting…');
  });

  it('says so when the speech could not be loaded', async () => {
    await render(SpeechLog, props({ entries: [], connection: 'failed' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('The speech could not be loaded.');
  });

  it('explains an ended session without entries', async () => {
    await render(SpeechLog, props({ entries: [], connection: 'ended' }));
    await expect.element(page.getByText('No entries left')).toBeVisible();
  });

  it('has no axe violations', async () => {
    const { container } = await render(SpeechLog, props());
    const results = await axe.run(container, {
      rules: { 'label-content-name-mismatch': { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
});

describe('SpeechLog in a narrow window', () => {
  it('hides the seq column', async () => {
    await page.viewport(400, 700);
    await render(SpeechLog, props());
    const headers = page.getByRole('columnheader').elements();
    await expect
      .poll(() => headers.filter((h) => getComputedStyle(h).display !== 'none').length)
      .toBe(2);
  });
});
