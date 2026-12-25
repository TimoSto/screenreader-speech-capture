import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import type { ComponentProps } from 'svelte';
import { render } from 'vitest-browser-svelte';
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
import '#lib/styles/global.css';
import { expectNoAxeViolations } from '../../../test/axe.js';
import { startNavigation } from '../../../test/app-navigation.js';
import SpeechTest from './SpeechTest.svelte';

const entry: SpeechEntryDto = {
  seq: 7,
  kind: 'speech',
  text: 'Submit, button',
  receivedAt: '2026-11-12T09:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: 1,
  sessionId: null,
};

const props = (
  patch: Partial<ComponentProps<typeof SpeechTest>> = {},
): ComponentProps<typeof SpeechTest> => ({
  phase: 'idle',
  via: 'manual',
  entries: [],
  reconnecting: false,
  failure: '',
  local: false,
  input: { available: true, backend: 'robotjs', reason: null },
  port: 4450,
  version: '0.9.0',
  onListen: vi.fn(),
  onSendKeys: vi.fn(),
  onStop: vi.fn(),
  checkSession: () => Promise.resolve('none' as const),
  ...patch,
});

const button = (name: string) => page.getByRole('button', { name, exact: true });
/** `md-*-button` keeps a soft-disabled button focusable and says so with `aria-disabled`. */
const softDisabled = (label: string): boolean =>
  [...document.querySelectorAll('.actions > *')]
    .find((element) => element.textContent.trim() === label)!
    .hasAttribute('soft-disabled');

describe('SpeechTest', () => {
  it('listens and sends the keys', async () => {
    const given = props();
    await render(SpeechTest, given);
    await button('Listen').click();
    expect(given.onListen).toHaveBeenCalledOnce();
    await button('Send Insert+T').click();
    await vi.waitFor(() => expect(given.onSendKeys).toHaveBeenCalledOnce());
    expect(softDisabled('Stop')).toBe(true);
  });

  it('only stops while it listens', async () => {
    await render(SpeechTest, props({ phase: 'listening' }));
    expect(softDisabled('Listen')).toBe(true);
    expect(softDisabled('Send Insert+T')).toBe(true);
    expect(softDisabled('Stop')).toBe(false);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Listening. Make the screen reader speak, for example with a key press.');
  });

  it('says why the keys cannot be sent', async () => {
    const input = { available: false, backend: null, reason: 'only on Windows' };
    await render(SpeechTest, props({ input }));
    expect(softDisabled('Send Insert+T')).toBe(true);
    await expect.element(page.getByText("Insert+T can't be sent: only on Windows")).toBeVisible();
  });

  it('asks before it sends keys during a session', async () => {
    const given = props({ checkSession: () => Promise.resolve('running') });
    await render(SpeechTest, given);
    await button('Send Insert+T').click();
    await button('Cancel').click();
    expect(given.onSendKeys).not.toHaveBeenCalled();
    await button('Send Insert+T').click();
    await button('Send').click();
    expect(given.onSendKeys).toHaveBeenCalledOnce();
  });

  it('asks before it sends keys when the bridge does not say whether a session is running', async () => {
    const given = props({ checkSession: () => Promise.resolve('unknown') });
    await render(SpeechTest, given);
    await button('Send Insert+T').click();
    await expect.element(page.getByText(/answer whether a session is running/)).toBeVisible();
    expect(given.onSendKeys).not.toHaveBeenCalled();
    await button('Send').click();
    expect(given.onSendKeys).toHaveBeenCalledOnce();
  });

  it.each([
    ['left the page', (screen: { unmount: () => unknown }) => screen.unmount()],
    ['started to navigate', () => startNavigation()],
    ['chose Listen', () => button('Listen').click()],
  ])('sends nothing once the user %s while the session is checked', async (_, moveOn) => {
    let answer = (): void => {};
    const checkSession = () =>
      new Promise<'none'>((resolve) => {
        answer = () => resolve('none');
      });
    const given = props({ checkSession });
    const screen = await render(SpeechTest, given);
    await button('Send Insert+T').click();
    await moveOn(screen);
    answer();
    await new Promise((resolve) => setTimeout(resolve));
    expect(given.onSendKeys).not.toHaveBeenCalled();
  });

  it('shows what arrived, and announces only that it did', async () => {
    await render(SpeechTest, props({ phase: 'heard', entries: [entry] }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Speech arrived. 1 phrase is listed below.');
    expect(page.getByRole('status').element().textContent).not.toContain('Submit');
    await expect
      .element(page.getByRole('list', { name: 'Speech that arrived' }))
      .toHaveTextContent('Submit, button');
    await expect
      .element(page.getByRole('link', { name: 'text encoding' }))
      .toHaveAttribute('href', '/settings');
  });

  it('says how many phrases arrived', async () => {
    const entries = [entry, { ...entry, seq: 8 }];
    await render(SpeechTest, props({ phase: 'heard', entries }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Speech arrived. 2 phrases are listed below.');
  });

  // By role: a list hidden from the screen reader would not be found.
  it("lets the screen reader read what arrived on the bridge's machine", async () => {
    await render(SpeechTest, props({ phase: 'heard', entries: [entry], local: true }));
    await expect
      .element(page.getByRole('list', { name: 'Speech that arrived' }))
      .toHaveTextContent('Submit, button');
    expect(page.getByRole('status').element().textContent).not.toContain('Submit');
    await expect.element(page.getByText(/can pass the check/)).toBeVisible();
    await expect.element(page.getByRole('link', { name: /audible voice/ })).toBeVisible();
  });

  it("does not announce that it listens on the bridge's machine", async () => {
    await render(SpeechTest, props({ phase: 'listening', local: true }));
    await expect.element(page.getByText(/^Listening\./)).toBeVisible();
    expect(page.getByRole('status').element().textContent).toBe('');
    expect(document.querySelector('ol')).toBeNull();
  });

  it('says what to check after silence, with the port in use', async () => {
    await render(SpeechTest, props({ phase: 'silent' }));
    await expect.element(page.getByRole('status')).toHaveTextContent('Nothing arrived.');
    await expect.element(page.getByText(/must send to port 4450/)).toBeVisible();
    expect(page.getByRole('link').elements()).toHaveLength(3);
  });

  it('points at the keys after silence that followed them', async () => {
    await render(SpeechTest, props({ phase: 'silent', via: 'keys' }));
    await expect
      .element(page.getByText("keys don't reach the screen reader", { exact: false }))
      .toBeVisible();
  });

  it('says why it failed', async () => {
    await render(SpeechTest, props({ phase: 'failed', failure: 'only on Windows' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('The check failed: only on Windows');
  });

  it('says that the connection is lost', async () => {
    await render(SpeechTest, props({ phase: 'listening', reconnecting: true }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Connection lost, reconnecting…');
  });

  it('has no axe violations', async () => {
    for (const patch of [
      { phase: 'heard', entries: [entry] },
      { phase: 'heard', entries: [entry], local: true },
      { phase: 'silent' },
    ] as const) {
      const { container, unmount } = await render(SpeechTest, props(patch));
      await expectNoAxeViolations(container);
      await unmount();
    }
  });
});
