// `readFocused` against a real headless Chromium of the client's own Playwright, so the parser of
// src/adapters/in/playwright/focused-element.ts follows what `ariaSnapshot` really returns. CI
// installs the browser in its test job (.github/workflows/ci.yml); locally run
// `pnpm --filter @screenreader-speech-capture/client exec playwright install --only-shell chromium`.
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFocused } from '../src/adapters/in/playwright/focused-element.js';

let browser: Browser;
let page: Page;

beforeAll(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
});

afterAll(async () => {
  await browser.close();
});

async function focusedIn(html: string, selector: string) {
  await page.setContent(html);
  await page.locator(selector).focus();
  return readFocused(page);
}

describe('readFocused in Chromium', () => {
  it('reads a labelled input, a button, a checked checkbox and a link', async () => {
    expect(await focusedIn('<label>Email <input id="e"></label>', '#e')).toEqual({
      role: 'textbox',
      name: 'Email',
    });
    expect(await focusedIn('<button>Sign in</button>', 'button')).toEqual({
      role: 'button',
      name: 'Sign in',
    });
    expect(
      await focusedIn('<label><input type="checkbox" checked> Remember me</label>', 'input'),
    ).toEqual({ role: 'checkbox', name: 'Remember me' });
    expect(await focusedIn('<a href="#x">Read more</a>', 'a')).toEqual({
      role: 'link',
      name: 'Read more',
    });
  });

  it('reads names with quotes, colons and brackets', async () => {
    expect(await focusedIn(`<button>it's "x": y</button>`, 'button')).toEqual({
      role: 'button',
      name: `it's "x": y`,
    });
    expect(await focusedIn('<button aria-label="#1 [a] {b}">a</button>', 'button')).toEqual({
      role: 'button',
      name: '#1 [a] {b}',
    });
  });

  it('names the focused element without a role, not a child of it', async () => {
    expect(await focusedIn('<div tabindex="0" id="d"><button>A</button> text</div>', '#d')).toEqual(
      { role: 'generic', name: '' },
    );
    expect(await focusedIn('<div tabindex="0" id="d">plain: div</div>', '#d')).toEqual({
      role: 'generic',
      name: '',
    });
  });

  it('reads the element inside an open shadow root', async () => {
    await page.setContent(`<div id="host"></div><script>
      const root = document.getElementById('host').attachShadow({ mode: 'open' });
      root.innerHTML = '<label>Shadow <input></label>';
    </script>`);
    await page.locator('#host input').focus();
    expect(await readFocused(page)).toEqual({ role: 'textbox', name: 'Shadow' });
  });

  it('gives undefined when nothing in the page has focus', async () => {
    await page.setContent('<p>No controls</p>');
    expect(await readFocused(page)).toBeUndefined();
  });
});
