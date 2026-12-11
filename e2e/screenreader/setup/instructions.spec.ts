// Following the setup instructions (docs/ROADMAP.md#m9-e2e-tests-, `instructions.spec.ts`). In
// front of the bridge under test, which listens on loopback only and runs without Playwright and
// MCP: the page shows both kinds of warning.
import type { Page } from '@playwright/test';
import type {
  NativeInputFixtures,
  SayPattern,
} from '@screenreader-speech-capture/client/playwright';
import { expect, openAndListen, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';

const PATH = './setup/instructions';
const COPIED = 'Copied.';
const COPY_FAILED = 'Copying failed: select the text and copy it.';
// NVDA says a list's size when it enters it (default settings, recorded on the VM).
const listOf = (count: number) => new RegExp(`\\blist\\s+with\\s+${count}\\s+items\\b`, 'i');

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** The fixtures that press keys. */
type Keys = Pick<NativeInputFixtures, 'recordKeys' | 'walkKeys'>;

/** From the top, the heading key until `heading`. */
async function toHeading({ recordKeys, walkKeys }: Keys, heading: SayPattern, max = 8) {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextHeading, { until: heading, max });
}

/** From the top, `Tab` until `until`; returns that `Tab`. */
async function tabTo({ recordKeys, walkKeys }: Keys, until: RegExp, max = 10) {
  await recordKeys(nvda.top);
  const tabs = await walkKeys(nvda.tab, { until, max });
  return tabs.at(-1)!;
}

test('the headings lead to the steps for NVDA and for JAWS, each a numbered list', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);

  for (const { reader, count, first } of [
    { reader: 'NVDA', count: 3, first: 'Open the NVDA menu' },
    { reader: 'JAWS', count: 4, first: 'Open JAWS' },
  ]) {
    await recordKeys(nvda.top);
    // The level 3 heading key: the heading of that reader's steps.
    await walkKeys(nvda.nextHeadingAt(3), { until: { words: reader }, max: 2 });
    // The list key from the heading: the steps, numbered.
    const list = await recordKeys(nvda.nextList);
    expect(list, reader).toSay([listOf(count), new RegExp(`\\b1\\.\\s*${first}`)]);
    const second = await recordKeys(nvda.down);
    expect(second, reader).toSay(/^\s*2\.\s/);
  }
  await expect(page.getByRole('heading', { level: 3, name: 'NVDA' })).toBeVisible();
});

test('a command is read line by line, and character by character if asked', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  await toHeading({ recordKeys, walkKeys }, /\bSocket voice\b/i);

  // The line before the command, then its two lines, one per press.
  const lines = await walkKeys(nvda.down, { until: /\bnpm install\b/i, max: 3 });
  // NVDA says "@" as "at" (recorded on the VM).
  expect(lines.at(-1)!).toSay(/\bnpm install -g text-to-socket-engine\s*(?:@|at)\s*\d+\.\d+\.\d+/i);
  expect(lines.at(-1)!).not.toSay(/text-to-socket-engine-register/i);
  const second = await recordKeys(nvda.down);
  expect(second).toSay(/^\s*text-to-socket-engine-register\s*$/i);

  // Back on the first line, the arrows read it a character at a time: "npm", then a space. NVDA
  // sends a single letter as a spelled character, which the socket voice passes on as nothing
  // (recorded on the VM): only a character it says as a word, such as "space", is heard.
  await recordKeys(nvda.up);
  await recordKeys(nvda.right, { firstWithin: 1500 }); // p
  await recordKeys(nvda.right, { firstWithin: 1500 }); // m
  const space = await recordKeys(nvda.right);
  expect(space).toSay(/^\s*space\s*$/i);
  await expect(page.getByText('text-to-socket-engine-register', { exact: false })).toBeVisible();
});

test('each Copy button says what it copies; Copied is announced, also the second time', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);
  const install = await tabTo({ recordKeys, walkKeys }, /\bCopy the install commands\b/i);
  expect(install).toSay({ words: 'Copy the install commands' });

  for (const time of ['first', 'second']) {
    const copied = await recordKeys(nvda.enter, { quietFor: 1500 });
    expect(copied, time).toSay({ words: COPIED });
    await expect(button(page, 'Copy the install commands'), time).toBeFocused();
  }

  const voice = await recordKeys(nvda.tab);
  expect(voice).toSay({ words: 'Copy the voice commands' });
  const client = await walkKeys(nvda.tab, { until: /\bCopy the client commands\b/i, max: 9 });
  expect(client.at(-1)!).toSay({ words: 'Copy the client commands' });
});

test('a copy the browser refuses is announced, also the second time', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  // A browser without a clipboard for the page, and whose copy command does nothing.
  // As a string: this package has no browser types.
  await page.addInitScript({
    content: `
      Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined });
      Document.prototype.execCommand = () => false;
    `,
  });
  await openAndListen(page, speech, PATH);
  await tabTo({ recordKeys, walkKeys }, /\bCopy the install commands\b/i);

  for (const time of ['first', 'second']) {
    const failed = await recordKeys(nvda.enter, { quietFor: 1500 });
    expect(failed, time).toSay({ words: COPY_FAILED });
    await expect(button(page, 'Copy the install commands'), time).toBeFocused();
  }
});

test('the warnings are read where they apply, with their link', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech, PATH);

  // Loopback only: the first thing under "Test machine".
  await toHeading({ recordKeys, walkKeys }, /\bTest machine\b/i);
  const loopback = await recordKeys(nvda.down);
  expect(loopback).toSay({
    words: "The bridge only listens on its own machine, so other machines can't connect.",
  });

  // A service that is off: under its own heading, with the link that turns it on.
  for (const { heading, off, link } of [
    {
      heading: 'Playwright tests',
      off: 'The Playwright server is off.',
      link: 'Turn on the Playwright server in Settings.',
    },
    {
      heading: 'AI agents',
      off: 'Playwright MCP is off.',
      link: 'Turn on Playwright MCP in Settings.',
    },
  ]) {
    await toHeading({ recordKeys, walkKeys }, { words: heading }, 14);
    const read = await walkKeys(nvda.down, { until: { words: link }, max: 3 });
    expect(read, heading).toSay([{ words: off }, { words: link }]);
  }

  // The link leads to Settings, whose title is announced. The link key puts the cursor on it.
  const link = await recordKeys(nvda.nextLink);
  expect(link).toSay({ words: 'Turn on Playwright MCP in Settings.' });
  const opened = await speech.record(
    async () => {
      await recordKeys(nvda.enter);
      await expect(page).toHaveURL(/\/settings$/);
    },
    { firstWithin: 5000, quietFor: 3000, timeout: 45_000 },
  );
  expect(opened).toSay({ words: 'Settings' });
});
