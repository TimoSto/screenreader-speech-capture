// The page objects of the Monitor: its sessions pane, the log toolbar with its dialogs, and the
// speech log, plus the bridge under test speaking lines into that log.
import type { Locator, Page } from '@playwright/test';
import type { SayPattern, SpeechRecorder } from '@screenreader-speech-capture/client/playwright';
import type { BridgeProcess } from '../../support/bridge-process.js';
import { speak } from '../../support/voice.js';
import { startSession, waitForSpeech } from '../../ui/api.js';
import { ANNOUNCEMENT, expect } from './fixtures.js';
import type { Keys } from './keys.js';
import { dialog } from './ui.js';
import { pageKeys } from './page-keys.js';

export const logRegion = (page: Page) => page.getByRole('region', { name: 'Speech log' });
/** The log's heading `name`: the session it shows, or "Records outside sessions". */
export const logHeading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 2, name, exact: true });
export const logToolbar = (page: Page) => page.getByRole('toolbar', { name: 'Log actions' });
/** The log's rows, also where the table is hidden from the screen reader. */
export const logRows = (page: Page) => page.locator('.scroll tbody tr');
export const sessionsList = (page: Page) => page.getByRole('listbox', { name: 'Session to show' });
/** The fields of the dialogs: Add marker's label, Start a session's name and run. */
export const labelField = (page: Page) => page.getByRole('textbox', { name: 'Label' });
export const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name' });
export const runField = (page: Page) => page.getByRole('textbox', { name: 'Run (optional)' });

/** The bridge under test records `line`, in the current session if one runs. */
export async function sayLine(bridge: BridgeProcess, line: string) {
  await speak(bridge.tcpPort, [line]);
  await waitForSpeech(bridge, line);
}

/** The bridge under test records each line, in order. */
export async function sayLines(bridge: BridgeProcess, lines: readonly string[]) {
  for (const line of lines) await sayLine(bridge, line);
}

/** A live session with one entry, the bridge under test's current one. */
export async function liveSessionWithEntry(bridge: BridgeProcess) {
  const session = await startSession(bridge, 'checkout test');
  await sayLine(bridge, 'a line of the checkout test');
  return session;
}

/**
 * Lets the bridge under test record a line every 700 ms, `count` times, and returns what the screen
 * reader says meanwhile, once `within` shows the last line. 700 ms is longer than a line takes to
 * reach the page, so each line is a change of the page on its own.
 */
export async function linesArrive(
  page: Page,
  bridge: BridgeProcess,
  speech: SpeechRecorder,
  prefix: string,
  { count, within = page }: { count: number; within?: Page | Locator },
) {
  const lines = Array.from({ length: count }, (_, index) => `${prefix} ${index}`);
  const heard = await speech.record(async () => {
    for (const line of lines) {
      await speak(bridge.tcpPort, [line]);
      await page.waitForTimeout(700);
    }
    await expect(within.getByText(lines.at(-1)!, { exact: true })).toBeVisible();
  }, ANNOUNCEMENT);
  return heard.text;
}

/** To the "Speech log" landmark, then on with the arrow keys until `until`; returns every step. */
export async function readLogUntil({ recordKeys, walkTo, keys }: Keys, until: SayPattern) {
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, { words: 'Speech log' });
  return (await walkTo(pageKeys.down, until)).steps;
}

/** A button of the log toolbar: a live log starts with Add marker, an ended session's with Delete. */
const TOOLBAR_BUTTON = /\b(Add marker|Clear speech|Delete session)\b/i;

/**
 * To the log toolbar's first button the way a screen reader user gets there: the heading key to the
 * log's `heading`, then `Tab`, which goes on from there. NVDA says the toolbar's name; JAWS says
 * it when focus comes from another control of the page (the sessions list), but not from the
 * heading, where nothing has the focus: only the button, "Add marker Button" or "Delete session
 * Button" (recorded on the VM). Returns what that `Tab` said.
 */
export async function tabToToolbar({ recordKeys, walkTo, keys }: Keys, heading: SayPattern) {
  await recordKeys(keys.top);
  await walkTo(keys.nextHeadingAt(2), heading, { max: 2 });
  const tab = await recordKeys(pageKeys.tab);
  // Which button is first depends on the log shown: see `TOOLBAR_BUTTON`.
  expect(tab).toSay(keys.name === 'nvda' ? { words: 'Log actions' } : TOOLBAR_BUTTON);
  return tab;
}

/** Opens the dialog of the focused button with `Enter`, and returns what that says. */
export async function openDialog({ recordKeys }: Keys, page: Page) {
  const opened = await recordKeys(pageKeys.enter);
  await expect(dialog(page)).toBeVisible();
  return opened;
}

/** From Cancel, which has the focus when a question opens, back to the confirm button, and `Enter`. */
export async function confirm({ recordKeys, walkTo }: Keys, label: string) {
  // Backwards, NVDA can say "clickable" before the name.
  await walkTo(pageKeys.shiftTab, new RegExp(`^\\s*(?:clickable\\s+)?${label}\\b`), { max: 2 });
  return recordKeys(pageKeys.enter, { quietFor: 2000 });
}
