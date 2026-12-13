// Records how the screen reader on the VM phrases the elements of phrasing/pages/<lang>.html
// (phrasing/README.md). Asserts nothing: every press and what it said goes to
// phrasing/results/<screen reader>-<lang>/, one JSON file per test, and a Markdown summary.
import { createServer, type Server } from 'node:http';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import {
  test as speechTest,
  type PressKeys,
  type RecordKeys,
  type SpeechRecorder,
} from '@screenreader-speech-capture/client/playwright';
import { recordingBridgeUrl, testAddress } from '../screenreader/harness/environment.js';

const PAGES = fileURLToPath(new URL('pages/', import.meta.url));
const RESULTS = fileURLToPath(new URL('results/', import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/** The end of the page, in both languages: the browse-mode walk stops there. */
const PAGE_END = /end of test page|ende der testseite/i;

interface Step {
  label: string;
  /** The keys pressed, or what the step did instead. */
  action: string;
  status: string;
  /** Each utterance of the screen reader. */
  said: string[];
  /** The focused element afterwards, and anything else worth noting. */
  note?: string;
}

const test = speechTest.extend<{ lang: string; steps: Step[] }, { site: string }>({
  site: [
    // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
    async ({}, use) => {
      const server: Server = createServer((request, response) => {
        const name = new URL(request.url ?? '/', 'http://x').pathname.replace(/^\/+/, '');
        readFile(join(PAGES, name.replace(/\.\./g, '')))
          .then((body) => {
            response.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'text/plain' });
            response.end(body);
          })
          .catch(() => {
            response.writeHead(404).end();
          });
      });
      const { host, port } = testAddress();
      await new Promise<void>((resolve) => server.listen(port, host, resolve));
      await use(`http://${host}:${port}/`);
      await new Promise((resolve) => server.close(resolve));
    },
    { scope: 'worker' },
  ],
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
  lang: async ({}, use, testInfo) => {
    await use(String(testInfo.project.metadata['lang'] ?? 'en'));
  },
  steps: async ({ keys, lang }, use, testInfo) => {
    const steps: Step[] = [];
    await use(steps);
    const folder = join(RESULTS, `${keys.name}-${lang}`);
    await mkdir(folder, { recursive: true });
    const file = `${testInfo.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`;
    await writeFile(
      join(folder, file),
      `${JSON.stringify({ test: testInfo.title, steps }, null, 2)}\n`,
    );
    await writeSummary(folder, keys.name, lang);
  },
});

async function writeSummary(folder: string, screenReader: string, lang: string): Promise<void> {
  const files = (await readdir(folder)).filter((name) => name.endsWith('.json')).sort();
  const lines = [`# ${screenReader.toUpperCase()}, ${lang}`, ''];
  for (const name of files) {
    const { test: title, steps } = JSON.parse(await readFile(join(folder, name), 'utf8')) as {
      test: string;
      steps: Step[];
    };
    lines.push(`## ${title}`, '', '| Step | Keys | Said | Note |', '|---|---|---|---|');
    for (const step of steps) {
      const said =
        step.said.length > 0 ? step.said.map((text) => `«${text}»`).join(' ') : `*${step.status}*`;
      const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
      lines.push(
        `| ${cell(step.label)} | \`${cell(step.action)}\` | ${cell(said)} | ${cell(step.note ?? '')} |`,
      );
    }
    lines.push('');
  }
  await writeFile(join(folder, 'README.md'), lines.join('\n'));
}

/** The focused element of the page, briefly: tag, id and value. */
async function focused(page: Page): Promise<string> {
  return page
    .evaluate(() => {
      const element = document.activeElement;
      if (element === null || element === document.body) return 'body';
      const value = element.value === undefined ? '' : ` value="${element.value}"`;
      return `${element.tagName.toLowerCase()}#${element.id}${value}`;
    })
    .catch(() => 'unknown');
}

async function lastSeq(): Promise<number> {
  const response = await fetch(
    new URL('api/v1/status', `${recordingBridgeUrl().replace(/\/*$/, '')}/`),
  );
  const status = (await response.json()) as { buffer: { lastSeq: number | null } };
  return status.buffer.lastSeq ?? 0;
}

async function speechSince(seq: number): Promise<string[]> {
  const url = new URL('api/v1/speech', `${recordingBridgeUrl().replace(/\/*$/, '')}/`);
  url.searchParams.set('since', String(seq));
  const response = await fetch(url);
  const list = (await response.json()) as { entries: { kind: string; text: string }[] };
  return list.entries.filter((entry) => entry.kind === 'speech').map((entry) => entry.text);
}

/** What the scripts run in the page see of its document (no DOM types in this project). */
interface PageElement {
  readonly tagName: string;
  readonly id: string;
  readonly value?: string;
  focus(): void;
}
declare const document: {
  readonly activeElement: PageElement | null;
  readonly body: PageElement;
  getElementById(id: string): PageElement | null;
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test.describe.configure({ mode: 'default' });

test.beforeEach(async ({ page, site, lang, pressKeys, keys }) => {
  // A fresh URL each time: NVDA may resume where an earlier visit to the same URL left off.
  await page.goto(`${site}${lang}.html?run=${Date.now()}`);
  await pause(4000);
  await pressKeys(keys.stopSpeech);
  await pause(1000);
});

/** The step helpers of one test. */
function stepper(
  page: Page,
  steps: Step[],
  recordKeys: RecordKeys,
  speech: SpeechRecorder,
  pressKeys: PressKeys,
  stopKey: string,
) {
  /** Presses `keys` and notes what was said; never throws. */
  async function press(
    label: string,
    chord: string,
    options: { quietFor?: number; firstWithin?: number } = {},
  ) {
    try {
      const recording = await recordKeys(chord, { settle: 500, ...options });
      const step: Step = {
        label,
        action: chord,
        status: recording.status,
        said: recording.entries
          .filter((entry) => entry.kind === 'speech')
          .map((entry) => entry.text),
        note: await focused(page),
      };
      steps.push(step);
      return step;
    } catch (error) {
      await pressKeys(stopKey).catch(() => undefined);
      const step: Step = {
        label,
        action: chord,
        status: 'error',
        said: [],
        note: String(error).slice(0, 200),
      };
      steps.push(step);
      return step;
    }
  }

  /** Moves focus to `#id` by script and notes what the screen reader said about it. */
  async function focus(label: string, id: string) {
    try {
      const recording = await speech.record(
        () => page.evaluate((target) => document.getElementById(target)?.focus(), id),
        { firstWithin: 3000, quietFor: 1200, timeout: 30_000 },
      );
      const step: Step = {
        label,
        action: `focus #${id}`,
        status: recording.entries.length > 0 ? 'silent' : 'no-speech',
        said: recording.entries
          .filter((entry) => entry.kind === 'speech')
          .map((entry) => entry.text),
        note: await focused(page),
      };
      steps.push(step);
      return step;
    } catch (error) {
      await pressKeys(stopKey).catch(() => undefined);
      const step: Step = {
        label,
        action: `focus #${id}`,
        status: 'error',
        said: [],
        note: String(error).slice(0, 200),
      };
      steps.push(step);
      return step;
    }
  }

  return { press, focus };
}

test('page load', async ({ page, site, lang, steps, pressKeys, keys }) => {
  const since = await lastSeq();
  await page.goto(`${site}${lang}.html?run=${Date.now()}`);
  await pause(12_000);
  await pressKeys(keys.stopSpeech);
  await pause(1500);
  steps.push({
    label: 'load, first 12 s',
    action: 'goto',
    status: 'silent',
    said: await speechSince(since),
  });
});

test('title and focus report', async ({ page, steps, recordKeys, speech, pressKeys, keys }) => {
  const { press, focus } = stepper(page, steps, recordKeys, speech, pressKeys, keys.stopSpeech);
  await press('read title', keys.readTitle);
  await focus('focus email', 'email');
  await press('report focus', keys.readFocus);
});

test('browse mode, arrow down', async ({ page, steps, recordKeys, speech, pressKeys, keys }) => {
  const { press } = stepper(page, steps, recordKeys, speech, pressKeys, keys.stopSpeech);
  await press('top', keys.top);
  let quiet = 0;
  for (let index = 1; index <= 250; index++) {
    const step = await press(`down ${index}`, 'Down', { quietFor: 900 });
    quiet = step.said.length === 0 ? quiet + 1 : 0;
    if (quiet >= 4 || PAGE_END.test(step.said.join(' '))) break;
  }
  // Past the end: what the screen reader says at the bottom.
  await press('down past the end', 'Down');
  await press('down past the end', 'Down');
});

test('tab order', async ({ page, steps, recordKeys, speech, pressKeys, keys }) => {
  const { press } = stepper(page, steps, recordKeys, speech, pressKeys, keys.stopSpeech);
  await press('top', keys.top);
  for (let index = 1; index <= 60; index++) {
    const step = await press(`tab ${index}`, 'Tab');
    if (step.note?.startsWith('a#end-link')) break;
  }
  await press('shift tab back', 'Shift+Tab');
});

test('quick navigation', async ({
  page,
  site,
  lang,
  steps,
  recordKeys,
  speech,
  pressKeys,
  keys,
}) => {
  const { press } = stepper(page, steps, recordKeys, speech, pressKeys, keys.stopSpeech);
  const walks: [string, string | undefined, number][] = [
    ['heading', keys.nextHeading, 14],
    ['landmark', keys.nextLandmark, 11],
    ['field', keys.nextField, 26],
    ['button', keys.nextButton, 16],
    ['list', keys.nextList, 7],
    ['table', keys.nextTable, 2],
    ['link', keys.supports('nextLink') ? keys.nextLink : undefined, 7],
    ['unvisited link', keys.nextUnvisitedLink, 7],
    ['graphic', 'g', 5],
  ];
  for (const [name, chord, count] of walks) {
    if (chord === undefined) {
      steps.push({ label: `${name}: no key`, action: '-', status: 'skipped', said: [] });
      continue;
    }
    // Back to browse mode and the top: a field reached by quick navigation can switch modes.
    await page.goto(`${site}${lang}.html?run=${Date.now()}`);
    await pause(3000);
    await pressKeys(keys.stopSpeech);
    await press(`${name}: top`, keys.top);
    for (let index = 1; index <= count; index++) await press(`${name} ${index}`, chord);
  }
});

test('states and changes', async ({
  page,
  site,
  lang,
  steps,
  recordKeys,
  speech,
  pressKeys,
  keys,
}) => {
  const { press, focus } = stepper(page, steps, recordKeys, speech, pressKeys, keys.stopSpeech);
  const fresh = async () => {
    await page.goto(`${site}${lang}.html?run=${Date.now()}`);
    await pause(3000);
    await pressKeys(keys.stopSpeech);
    await pause(800);
  };
  const cases: [string, string, string[]][] = [
    ['checkbox', 'checkbox', ['Space', 'Space']],
    ['mixed checkbox', 'mixed', []],
    ['switch', 'switch', ['Space']],
    ['toggle button', 'toggle', ['Space', 'Space']],
    ['disclosure', 'disclosure', ['Enter', 'Enter']],
    ['menu button', 'menu-button', ['Enter']],
    ['details summary', 'summary', ['Enter']],
    ['radio', 'radio-a', ['Down']],
    ['select', 'select', ['Down']],
    ['list box', 'listbox', ['Down']],
    ['slider', 'slider', ['Right']],
    ['number', 'number', ['Up']],
    ['tabs', 'tab-1', ['Right']],
    ['read-only', 'readonly', []],
    ['placeholder', 'placeholder', []],
    ['password', 'password', []],
    ['search', 'search', []],
    ['textarea', 'textarea', []],
    ['disabled button by Tab', 'switch', ['Tab', 'Tab']],
  ];
  for (const [name, id, chords] of cases) {
    await fresh();
    await focus(`${name}: focus`, id);
    for (const chord of chords) await press(`${name}: ${chord}`, chord);
  }
});

test('announcements', async ({ page, site, lang, steps, recordKeys, speech, pressKeys, keys }) => {
  const { press, focus } = stepper(page, steps, recordKeys, speech, pressKeys, keys.stopSpeech);
  const fresh = async () => {
    await page.goto(`${site}${lang}.html?run=${Date.now()}`);
    await pause(3000);
    await pressKeys(keys.stopSpeech);
    await pause(800);
  };
  const slow = { firstWithin: 3000, quietFor: 2000 };
  await fresh();
  await focus('status: focus', 'status-button');
  await press('status: Enter', 'Enter', slow);
  await fresh();
  await focus('alert: focus', 'alert-button');
  await press('alert: Enter', 'Enter', slow);
  await fresh();
  await focus('error: focus submit', 'submit');
  await press('error: Enter', 'Enter', slow);
  await press('error: report focus', keys.readFocus);
  await fresh();
  await focus('dialog: focus', 'dialog-button');
  await press('dialog: Enter', 'Enter', slow);
  await press('dialog: Tab', 'Tab');
  await press('dialog: Escape', 'Escape', slow);
});

test('modes', async ({ page, site, lang, steps, recordKeys, speech, pressKeys, keys }) => {
  const { press, focus } = stepper(page, steps, recordKeys, speech, pressKeys, keys.stopSpeech);
  const fresh = async () => {
    await page.goto(`${site}${lang}.html?run=${Date.now()}`);
    await pause(3000);
    await pressKeys(keys.stopSpeech);
    await pause(800);
  };
  const nameValue = () => page.evaluate(() => document.getElementById('name')?.value ?? '');

  // Is a field reached by Tab in focus mode? A letter typed there lands in the field.
  await fresh();
  await press('tab into field: top', keys.top);
  for (let index = 0; index < 12; index++) {
    if ((await focused(page)).startsWith('input#name')) break;
    await press(`tab into field: tab ${index + 1}`, 'Tab');
  }
  await press('tab into field: h', 'h');
  steps.push({
    label: 'tab into field: field value',
    action: '-',
    status: 'note',
    said: [],
    note: await nameValue(),
  });

  // The mode toggle in a field: a letter after it should move, not type.
  await fresh();
  await focus('toggle: focus field', 'name');
  await press('toggle: toggleMode', keys.toggleMode);
  await press('toggle: h', 'h');
  steps.push({
    label: 'toggle: field value',
    action: '-',
    status: 'note',
    said: [],
    note: await nameValue(),
  });
  await press('toggle: toggleMode again', keys.toggleMode);
  await press('toggle: h again', 'h');
  steps.push({
    label: 'toggle: field value',
    action: '-',
    status: 'note',
    said: [],
    note: await nameValue(),
  });

  // Escape in a field.
  await fresh();
  await focus('escape: focus field', 'name');
  await press('escape: Escape', 'Escape');
  await press('escape: h', 'h');
  steps.push({
    label: 'escape: field value',
    action: '-',
    status: 'note',
    said: [],
    note: await nameValue(),
  });

  // Tab off the last text field onto a checkbox: does the next letter navigate?
  await fresh();
  await focus('tab off: focus textarea', 'textarea');
  await press('tab off: Tab', 'Tab');
  await press('tab off: h', 'h');

  // Insert+Z, which some sources name for JAWS's virtual cursor.
  if (keys.name === 'jaws') {
    await fresh();
    await focus('insert z: focus field', 'name');
    await press('insert z', 'Insert+Z');
    await press('insert z: h', 'h');
    steps.push({
      label: 'insert z: field value',
      action: '-',
      status: 'note',
      said: [],
      note: await nameValue(),
    });
    await press('insert z again', 'Insert+Z');
  }
});

test('typing echo', async ({ page, steps, recordKeys, speech, pressKeys, keys }) => {
  const { press, focus } = stepper(page, steps, recordKeys, speech, pressKeys, keys.stopSpeech);
  await focus('focus name', 'name');
  await press('type a', 'a');
  await press('type space', 'Space');
  await press('backspace', 'Backspace');
});
