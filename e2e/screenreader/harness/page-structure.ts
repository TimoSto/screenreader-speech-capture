// What every page of the UI has to say (docs/ROADMAP.md#m9-e2e-tests-). Each page's
// `structure.spec.ts` declares the tests with these bodies, so that they are listed under its file.
import type { Locator, Page } from '@playwright/test';
import { expect, openAndListen, type test } from './fixtures.js';
import { nvda, type HeadingLevel } from './nvda.js';
import { reviewReading } from './reading.js';

/** A page of the UI as the screen reader has to present it. */
export interface PageStructure {
  /** The page's path below the UI's base URL. */
  readonly path: string;
  /** The first part of the title, before "· Speech Capture". */
  readonly name: string;
  /** The level 1 heading, which names the main area. */
  readonly heading: string;
  /** The landmarks in the main area, in order. */
  readonly landmarks: readonly string[];
  /** The headings below the level 1 `heading`, in the page's order. */
  readonly sections: readonly Section[];
  /**
   * The texts of the main area in its visual order, as reading the whole page has to say them: the
   * names and texts the page sets, each where it is shown and as often. Every line the screen
   * reader reads holds one, and every name is in it. Where the screen reader speaks a symbol (`+`,
   * `→`, `--`, `@`, `/`), the list holds the words around it. The banner and the rail before it are
   * the same on every page (`SHELL`).
   */
  readonly reading: readonly string[];
  /**
   * The controls of the main area that `Tab` reaches, in order. The rail's links before them are
   * the same on every page, the one of `heading` the current page.
   */
  readonly tabStops: readonly TabStop[];
}

/** What a script in the page sees of its document. */
interface Document {
  hasFocus(): boolean;
}

/** A control that `Tab` reaches. */
export interface TabStop {
  /** Its role, to find it in the page. The speech isn't checked for it (e2e/README.md#rules). */
  readonly role: Parameters<Page['getByRole']>[0];
  /** Its accessible name. A text has to be heard whole; a pattern only finds the control. */
  readonly name: string | RegExp;
  /** What its press has to say besides a text name: the words of a pattern name, its state. */
  readonly say?: readonly (string | RegExp)[];
}

/**
 * NVDA's words for the states of a control (default settings, recorded on the VM). A tab stop that
 * doesn't list one must not say it.
 */
export const STATE = {
  current: /\bcurrent page\b/i,
  unavailable: /\bunavailable\b/i,
  expanded: /\bexpanded\b/i,
  collapsed: /\bcollapsed\b/i,
  checked: /(?<!\bnot )\bchecked\b/i,
} as const;

/** A heading below the page's level 1 heading. */
export interface Section {
  readonly name: string;
  readonly level: Exclude<HeadingLevel, 1>;
}

/** The body of a test of `test` (harness/fixtures.ts). */
type TestBody = Parameters<typeof test>[2];

const texts = (recording: { entries: readonly { text: string }[] }) =>
  recording.entries.map((entry) => entry.text);

// NVDA says a landmark's name before its role (default settings, recorded on the VM). That order is
// what `startsWith` relies on; the role words themselves are never asserted (e2e/README.md#rules).
// `expectWalk` matches the whole speech of a press (its utterances joined), so `^` holds when the
// landmark's utterance comes first in the press.

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A press whose speech starts with `name`: what is named further in doesn't count. */
const startsWith = (name: string): RegExp => new RegExp(`^${name}\\b`, 'i');

/**
 * A landmark without a name of its own, known by `name`: the page's text, wherever the screen
 * reader puts it between the role words of its language and its separators.
 */
const mentions = (name: string): RegExp => new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i');

/** The title is announced on load and read with Insert+T. */
export function announcesTitle({ path, name }: PageStructure): TestBody {
  return async ({ page, speech, recordKeys }) => {
    // The title as one utterance, so that a heading or a link of the page doesn't count. Between
    // its parts is the "·", which the screen reader may leave out or name.
    const title = expect.stringMatching(new RegExp(`^${name}\\W+Speech Capture`));

    const loaded = await openAndListen(page, speech, path);
    await expect(page).toHaveTitle(`${name} · Speech Capture`);
    expect(texts(loaded), 'said on load').toContainEqual(title);

    const read = await recordKeys(nvda.readTitle);
    expect(texts(read), 'said for Insert+T').toContainEqual(title);
  };
}

/** The landmark keys reach each landmark, which says its name, and nothing more. */
export function walksLandmarks({ path, heading, landmarks }: PageStructure): TestBody {
  return async ({ page, speech, recordKeys, expectWalk }) => {
    // The banner and the main area have no name of their own. By position, not by name: on the
    // Setup pages the main area and a landmark in it are both "Setup".
    const all = [
      { name: 'Speech Capture', said: mentions('Speech Capture') },
      { name: 'Pages', said: startsWith('Pages') },
      { name: heading, said: mentions(heading) },
      ...landmarks.map((landmark) => ({ name: landmark, said: startsWith(landmark) })),
    ];

    await openAndListen(page, speech, path);
    // Reading the page after loading has left the screen reader at its end, in browse mode: no
    // page puts the focus in a field when it loads, or `d` would be typed there. At the top it is
    // in the banner, so the first jump goes to the second landmark.
    await recordKeys(nvda.top);

    await expectWalk(nvda.nextLandmark, [
      ...all
        .slice(1)
        .map((landmark) => ({ say: landmark.said, label: `forward to ${landmark.name}` })),
      {
        // After the last one there is no further landmark.
        say: null,
        label: 'after the last landmark',
        check: (step) => {
          for (const landmark of all) expect(step.text, landmark.name).not.toMatch(landmark.said);
        },
      },
    ]);
    // The way back to the banner passes the same ones: a landmark too many would put it out of
    // step.
    await expectWalk(
      nvda.previousLandmark,
      all
        .slice(0, -1)
        .reverse()
        .map((landmark) => ({ say: landmark.said, label: `back to ${landmark.name}` })),
    );
  };
}

/**
 * The heading keys walk the level 1 heading and the sections below it, each with its name and at its
 * level, and nothing more.
 */
export function walksHeadings({ path, heading, sections }: PageStructure): TestBody {
  return async ({ page, speech, recordKeys, expectWalk }) => {
    const outline = [{ name: heading, level: 1 as HeadingLevel }, ...sections];
    // The written outline first: the walks below hear what it says, so a skipped level in it would
    // pass them.
    outline.forEach((section, index) => {
      const above = index === 0 ? 0 : outline[index - 1]!.level;
      expect(section.level, `the level of "${section.name}"`).toBeLessThanOrEqual(above + 1);
    });

    // NVDA says the landmark a heading key enters before the heading (default settings, recorded on
    // the VM), and most sections are landmarks named by their heading: the name is somewhere in the
    // press's speech, not at its start. `h` reaches only headings and a number key only headings
    // of that level, so hearing the name there shows the role and the level; the role words are
    // never asserted (e2e/README.md#rules).
    const end = (label: string) => ({
      // After the last one there is no further heading: whatever the screen reader says, no
      // heading's name.
      say: null,
      label,
      check: (step: { text: string }) => {
        for (const section of outline)
          expect(step.text, section.name).not.toMatch(mentions(section.name));
      },
    });

    await openAndListen(page, speech, path);
    // As for the landmarks: browse mode at the end of the page, and no heading in the banner, so
    // the first jump from the top goes to the level 1 heading.
    await recordKeys(nvda.top);
    await expectWalk(nvda.nextHeading, [
      ...outline.map((section) => ({
        say: mentions(section.name),
        label: `forward to ${section.name}`,
      })),
      end('after the last heading'),
    ]);
    // The way back passes the same ones: a heading too many would put it out of step.
    await expectWalk(
      nvda.previousHeading,
      outline
        .slice(0, -1)
        .reverse()
        .map((section) => ({ say: mentions(section.name), label: `back to ${section.name}` })),
    );

    // Each level on its own: with the walk above, which fails on any heading not written here,
    // this pins the level of every one.
    const levels = [...new Set(outline.map((section) => section.level))];
    for (const level of levels) {
      await recordKeys(nvda.top);
      await expectWalk(nvda.nextHeadingAt(level), [
        ...outline
          .filter((section) => section.level === level)
          .map((section) => ({
            say: mentions(section.name),
            label: `level ${level}: ${section.name}`,
          })),
        end(`after the last heading of level ${level}`),
      ]);
    }
  };
}

/** What the banner and the navigation rail say on every page, before the main area. */
const SHELL = ['Speech Capture', 'Pages', 'Monitor', 'Settings', 'Setup'];

/**
 * Reading the whole page in browse mode says its texts in the visual order, with nothing twice, no
 * icon names and no empty items (`reviewReading` in harness/reading.ts).
 */
export function readsWholePage({ path, reading }: PageStructure): TestBody {
  return async ({ page, speech, recordKeys }) => {
    await openAndListen(page, speech, path);
    // Read from the top with say all, not the reading after loading: that depends on a setting.
    await recordKeys(nvda.top);
    // Like the reading after loading: it pauses between elements and takes long on a long page.
    const read = await recordKeys(nvda.sayAll, {
      firstWithin: 5000,
      quietFor: 3000,
      timeout: 60_000,
    });
    expect(read.truncated, 'speech is missing from the recording').toBe(false);

    const said = texts(read);
    expect(
      reviewReading(said, [...SHELL, ...reading]),
      `what say all read:\n${said.join('\n')}`,
    ).toEqual([]);
  };
}

/** `text` as the screen reader says it: its words, and not part of a longer word. */
const heard = (text: string): RegExp =>
  new RegExp(
    `(?<![\\w-])${text.trim().split(/\s+/).map(escapeRegExp).join('\\s+')}(?![\\w-])`,
    'i',
  );

/** What the press to `stop` has to say. */
const sayOf = (stop: TabStop): RegExp[] => [
  ...(typeof stop.name === 'string' ? [heard(stop.name)] : []),
  ...(stop.say ?? []).map((part) => (typeof part === 'string' ? heard(part) : part)),
];

/** The rail's links, which come first on every page. */
const railStops = (current: string): TabStop[] =>
  ['Monitor', 'Settings', 'Setup'].map((name) => ({
    role: 'link',
    name,
    say: name === current ? [STATE.current] : [],
  }));

/** The controls of `stops`, the second of the same role and name as its second match. */
function locate(page: Page, stops: readonly TabStop[]): Locator[] {
  return stops.map((stop, index) => {
    const before = stops
      .slice(0, index)
      .filter((other) => other.role === stop.role && String(other.name) === String(stop.name));
    const name =
      typeof stop.name === 'string' ? { name: stop.name, exact: true } : { name: stop.name };
    return page.getByRole(stop.role, name).nth(before.length);
  });
}

/**
 * `Tab` and `Shift+Tab` reach every control of the page, in order and no hidden one; each says its
 * name and state, and the focus never gets trapped: past the last control and before the first one
 * it leaves the page.
 */
export function walksTabStops({ path, heading, tabStops }: PageStructure): TestBody {
  return async ({ page, speech, expectWalk }) => {
    const stops = [...railStops(heading), ...tabStops];
    const controls = locate(page, stops);
    const last = stops.length - 1;
    const name = (index: number) => String(stops[index]!.name);

    /** The checks of the press that reached `stops[index]`. */
    const reached = async (index: number, text: string) => {
      const listed = stops[index]!.say ?? [];
      for (const state of Object.values(STATE)) {
        if (!listed.includes(state))
          expect(text, `${name(index)}: ${state.source}`).not.toMatch(state);
      }
      await expect(controls[index]!, `${name(index)} has the focus`).toBeFocused();
      await expect(controls[index]!, `${name(index)} is shown`).toBeVisible();
    };
    const stop = (index: number, label: string) => ({
      say: sayOf(stops[index]!),
      label: `${label} ${name(index)}`,
      check: (step: { text: string }) => reached(index, step.text),
    });
    const leaves = (label: string) => ({
      // The browser's own controls: not asserted.
      say: null,
      label,
      check: () =>
        expect
          .poll(
            () =>
              page.evaluate(() =>
                (globalThis as unknown as { document: Document }).document.hasFocus(),
              ),
            {
              message: 'the page has the focus',
            },
          )
          .toBe(false),
    });

    await openAndListen(page, speech, path);
    // From the first control, which a script focuses: the screen reader says it like a Tab to it.
    const first = await speech.record(() => controls[0]!.focus());
    for (const part of sayOf(stops[0]!)) expect(first.text, `focus on ${name(0)}`).toMatch(part);
    await reached(0, first.text);

    await expectWalk(nvda.tab, [
      ...stops.slice(1).map((_, index) => stop(index + 1, 'Tab to')),
      leaves('Tab after the last control leaves the page'),
    ]);
    // From the browser's toolbar, where the last Tab went, Shift+Tab comes back to the last
    // control. NVDA then announces the document first, and may not get to the control's name (the
    // speech log's region): that press only checks the focus. Shift+Tab at times arrives as Tab
    // (#689): until that is fixed, this walk can fail on a stop it passed.
    await expectWalk(nvda.shiftTab, [
      {
        say: null,
        label: `Shift+Tab back into the page at ${name(last)}`,
        check: async () => {
          await expect(controls[last]!, `${name(last)} has the focus`).toBeFocused();
          await expect(controls[last]!, `${name(last)} is shown`).toBeVisible();
        },
      },
      ...stops.slice(0, last).map((_, index) => stop(last - 1 - index, 'Shift+Tab to')),
      leaves('Shift+Tab before the first control leaves the page'),
    ]);
  };
}
