import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { waitingForRestart } from '#lib/core/settings.js';
import { configWith } from '../../../test/config.js';
import { expectNoAxeViolations } from '../../../test/axe.js';
import RestartSummary from './RestartSummary.svelte';

const changes = waitingForRestart(
  configWith(),
  configWith({ tcp: { port: 4450 }, log: { consoleSpeech: true } }),
  {},
  { runningPlaywright: '1.65.0' },
);

const props = (patch: Record<string, unknown> = {}) => ({
  changes,
  reachable: true,
  onRefresh: () => Promise.resolve(),
  ...patch,
});

const check = () => page.getByRole('button', { name: 'Check again' });

describe('RestartSummary', () => {
  it('shows nothing while nothing waits', async () => {
    await render(RestartSummary, props({ changes: [] }));
    expect(page.getByRole('heading').elements()).toHaveLength(0);
    expect(page.getByRole('button').elements()).toHaveLength(0);
  });

  it('lists every change, also one without a field, and what a restart costs', async () => {
    await render(RestartSummary, props());
    await expect
      .element(page.getByRole('heading', { name: '2 changes wait for a restart' }))
      .toBeInTheDocument();
    const [port, unlisted] = page.getByRole('listitem').elements();
    expect(port.textContent).toContain('TCP port: ');
    expect(port.textContent).toContain('4449 → 4450.');
    expect(port.textContent).toContain('text-to-socket-engine-add-voice');
    expect(unlisted.textContent).toContain('log.consoleSpeech:');
    await expect
      .element(page.getByText(/empties the recorded speech and sessions/))
      .toBeInTheDocument();
  });

  it('checks again and says what still waits', async () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    await render(RestartSummary, props({ onRefresh }));
    await check().click();
    expect(onRefresh).toHaveBeenCalled();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Checked: 2 changes wait for a restart.');
  });

  it('says when the bridge is not reachable', async () => {
    await render(RestartSummary, props({ reachable: false }));
    await check().click();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('The bridge is not reachable.');
  });

  it('moves the focus to the answer when the last change is gone', async () => {
    let done: () => void = () => {};
    const screen = await render(
      RestartSummary,
      props({ onRefresh: () => new Promise<void>((resolve) => (done = resolve)) }),
    );
    await check().click();
    await screen.rerender({ changes: [] });
    done();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('No changes wait for a restart.');
    await expect.element(page.getByRole('status')).toHaveFocus();
  });

  it('has no axe violations', async () => {
    const { container } = await render(RestartSummary, props());
    await expectNoAxeViolations(container);
  });
});
