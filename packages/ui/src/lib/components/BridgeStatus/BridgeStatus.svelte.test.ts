import type { StatusDto } from '@screenreader-speech-capture/shared';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page as view, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import { statusWith } from '../../../test/status.js';
import BridgeStatus from './BridgeStatus.svelte';

const props = (reachable = false) => ({
  status: reachable ? statusWith() : null,
  reachable,
  reading: false,
  onRefresh: vi.fn(() => Promise.resolve()),
});

const refresh = () => view.getByRole('button', { name: 'Refresh status', exact: true });
const said = () => view.getByRole('status');
const container = () => document.querySelector<HTMLElement>('.bridge-status')!;

/** Renders an unreachable bridge whose refresh gives `answer` to the next read. */
async function renderRefreshing(answer: { reachable: boolean; status?: StatusDto | null }) {
  const given = props();
  const screen = await render(BridgeStatus, given);
  given.onRefresh.mockImplementation(async () => {
    await screen.rerender({ ...given, status: null, ...answer });
  });
  return given;
}

describe('BridgeStatus', () => {
  it('shows the bridge as unreachable, with a refresh button', async () => {
    await render(BridgeStatus, props());
    await expect.element(view.getByRole('list', { name: 'Bridge status' })).toBeInTheDocument();
    await expect.element(refresh()).toBeInTheDocument();
  });

  it('has no refresh button while the bridge answers', async () => {
    await render(BridgeStatus, props(true));
    await expect.element(view.getByRole('list', { name: 'Bridge status' })).toBeInTheDocument();
    expect(refresh().elements()).toHaveLength(0);
  });

  it('refreshes from the button', async () => {
    const given = props();
    await render(BridgeStatus, given);
    await refresh().click();
    expect(given.onRefresh).toHaveBeenCalledOnce();
  });

  // The chips say the state when the page is read: the live region doesn't say it again.
  it('says nothing of its own on load, also while the bridge is unreachable', async () => {
    await render(BridgeStatus, props());
    await expect.element(said()).toHaveTextContent('');
  });

  it('says when a refresh finds the bridge still unreachable, every time', async () => {
    await renderRefreshing({ reachable: false });
    // Every text the region has, in order: the empty one lasts only a moment.
    const region = said().element();
    const texts: string[] = [];
    const observer = new MutationObserver(() => texts.push(region.textContent));
    observer.observe(region, { childList: true, characterData: true, subtree: true });
    onTestFinished(() => observer.disconnect());

    for (let attempt = 1; attempt <= 2; attempt++) {
      await refresh().click();
      await expect.poll(() => texts.filter((text) => text !== '')).toHaveLength(attempt);
    }
    // Emptied before each result, so the same words are spoken again.
    expect(texts).toEqual(['Bridge still unreachable.', '', 'Bridge still unreachable.']);
  });

  it('says that the bridge answers again, with its problems', async () => {
    const status = statusWith();
    status.playwright.state = 'failed';
    await renderRefreshing({ reachable: true, status });
    await refresh().click();
    await expect.element(said()).toHaveTextContent('Bridge connected. Playwright 1.65.0, failed.');
  });

  it('keeps the focus in the status when the refresh button goes away', async () => {
    await renderRefreshing({ reachable: true, status: statusWith() });
    await userEvent.keyboard('{Tab}'); // the button is the only control
    await userEvent.keyboard('{Enter}');
    await expect.element(said()).toHaveTextContent('Bridge connected.');
    expect(refresh().elements()).toHaveLength(0);
    await expect.poll(() => document.activeElement).toBe(container());
  });

  it('leaves the focus where the user moved it during the refresh', async () => {
    const elsewhere = document.body.appendChild(document.createElement('button'));
    onTestFinished(() => elsewhere.remove());
    const given = await renderRefreshing({ reachable: true, status: statusWith() });
    const answer = given.onRefresh.getMockImplementation()!;
    given.onRefresh.mockImplementation(async () => {
      elsewhere.focus();
      await answer();
    });
    await refresh().click();
    await expect.element(said()).toHaveTextContent('Bridge connected.');
    expect(document.activeElement).toBe(elsewhere);
  });

  it('empties the live region once the result was spoken', async () => {
    await renderRefreshing({ reachable: false });
    await refresh().click();
    await expect.element(said()).toHaveTextContent('Bridge still unreachable.');
    await expect.element(said(), { timeout: 7000 }).toHaveTextContent('');
  });

  it('has no axe violations', async () => {
    const { container } = await render(BridgeStatus, props());
    await expectNoAxeViolations(container);
  });
});
