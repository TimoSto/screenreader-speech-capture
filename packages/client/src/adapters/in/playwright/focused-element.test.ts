// The snapshots are real output of Playwright 1.65.1 (`ariaSnapshot({ mode: 'ai' })` of the
// focused element); test/focused-element.chromium.test.ts checks them against a browser.
import { describe, expect, it } from 'vitest';
import {
  FOCUS_READ_TIMEOUT,
  focusedFromSnapshot,
  readFocused,
  type FocusPage,
} from './focused-element.js';

describe('focusedFromSnapshot', () => {
  it.each([
    ['- textbox "Email" [active] [ref=e3]', { role: 'textbox', name: 'Email' }],
    ['- textbox "Email" [active] [ref=e3]: a@b', { role: 'textbox', name: 'Email' }],
    [
      '- checkbox "Remember me" [checked] [active] [ref=e4]',
      { role: 'checkbox', name: 'Remember me' },
    ],
    [
      '- link "Read more" [active] [ref=e12] [cursor=pointer]:\n  - /url: "#x"',
      { role: 'link', name: 'Read more' },
    ],
    ['- generic [active] [ref=e1]:', { role: 'generic', name: '' }],
    ['- generic "Card" [active] [ref=e6]: c', { role: 'generic', name: 'Card' }],
    ['- textbox [active] [ref=e2]', { role: 'textbox', name: '' }],
    [`- 'button "Say \\"hi\\": now" [active] [ref=e2]'`, { role: 'button', name: 'Say "hi": now' }],
    [
      `- 'button "it''s \\"x\\": y" [active] [ref=e17]': b`,
      { role: 'button', name: `it's "x": y` },
    ],
    [`- 'button "#1 [a] {b}" [active] [ref=e9]'`, { role: 'button', name: '#1 [a] {b}' }],
    ['- textbox "Shadow" [ref=e3]', { role: 'textbox', name: 'Shadow' }],
    ['- button "[active]" [ref=e5]', { role: 'button', name: '[active]' }],
    ['- button "Sign in" trailing', undefined],
    ['- text: plain div', undefined],
    ['', undefined],
    ['garbage', undefined],
    [`- 'button "unterminated`, undefined],
  ])('%j', (snapshot, expected) => {
    expect(focusedFromSnapshot(snapshot)).toEqual(expected);
  });
});

function page(count: () => Promise<number>, snapshot: (o: unknown) => Promise<string>) {
  const selectors: string[] = [];
  const options: unknown[] = [];
  const p: FocusPage = {
    locator: (selector) => {
      selectors.push(selector);
      return {
        last: () => ({
          count,
          ariaSnapshot: (o) => {
            options.push(o);
            return snapshot(o);
          },
        }),
      };
    },
  };
  return { p, selectors, options };
}

describe('readFocused', () => {
  it('reads the last element that matches :focus, in ai mode with a short timeout', async () => {
    const { p, selectors, options } = page(
      () => Promise.resolve(2),
      () => Promise.resolve('- textbox "Shadow" [active] [ref=e2]'),
    );
    expect(await readFocused(p)).toEqual({ role: 'textbox', name: 'Shadow' });
    expect(selectors).toEqual(['*:focus']);
    expect(options).toEqual([{ mode: 'ai', timeout: FOCUS_READ_TIMEOUT }]);
  });

  it('gives undefined when nothing in the page has focus, without a snapshot', async () => {
    const { p, options } = page(
      () => Promise.resolve(0),
      () => Promise.reject(new Error('unexpected')),
    );
    expect(await readFocused(p)).toBeUndefined();
    expect(options).toEqual([]);
  });

  it('gives undefined when the read fails', async () => {
    const failing = page(
      () => Promise.resolve(1),
      () => Promise.reject(new Error('Timeout 500ms exceeded')),
    );
    expect(await readFocused(failing.p)).toBeUndefined();
    const closed = page(
      () => Promise.reject(new Error('Target page has been closed')),
      () => Promise.resolve(''),
    );
    expect(await readFocused(closed.p)).toBeUndefined();
  });
});
