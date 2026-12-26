// What every page of the UI has to say (docs/ROADMAP.md#m9-e2e-tests-). Each page's
// `structure.spec.ts` declares the tests with these bodies, so that they are listed under its file.
import { test as playwrightTest, type Locator, type Page } from '@playwright/test';
import type { SayPattern, ScreenReader } from '@screenreader-speech-capture/client/playwright';
import { expect, openAndListen, PAGE_LOAD, type test } from './fixtures.js';
import type { HeadingLevel } from '@screenreader-speech-capture/client/playwright';
import { spokenSource } from './patterns.js';
import { reviewReading } from './reading.js';
import { pageKeys } from './page-keys.js';

/** A page of the UI as the screen reader has to present it. */
export interface PageStructure {
  /** The page's path below the UI's base URL. */
  readonly path: string;
  /** The first part of the title, before "· Screenreader Speech Capture". */
  readonly name: string;
  /** The level 1 heading, which names the main area. */
  readonly heading: string;
  /** The landmarks in the main area, in order. */
  readonly landmarks: readonly string[];
  /** The headings below the level 1 `heading`, in the page's order. */
  readonly sections: readonly Section[];
  /**
   * The texts of the main area in its visual order, as reading the whole page has to say them: the
   * names and texts the page sets, each where it is shown and as often. Between them only the
   * screen reader's own words (roles, states) may be heard, so a text said twice is listed twice
   * ({@link reviewReading} in harness/reading.ts). Every line the screen reader reads holds one,
   * and every name is in it. Where the screen reader speaks a symbol (`+`, `→`, `--`, `@`, `/`),
   * the list holds the words around it. The banner and the rail before it are the same on every
   * page (`SHELL`).
   */
  readonly reading: readonly string[];
  /** `reading` as JAWS says it in say all, where it differs (recorded on the VM). */
  readonly readingByJaws?: readonly string[];
  /**
   * The controls of the main area that `Tab` reaches, in order. The rail's links before them are
   * the same on every page, the one of `heading` the current page.
   */
  readonly tabStops: readonly TabStop[];
  /**
   * The links and buttons of the whole page in NVDA's elements list, in the page's order: the
   * rail's links first (`railLinks`).
   */
  readonly elements: { readonly links: readonly Listed[]; readonly buttons: readonly Listed[] };
}

/** A link or button in NVDA's elements list. */
export interface Listed {
  /** Its accessible name. */
  readonly name: string;
  /**
   * What the list says after the name: NVDA's words for its states, such as `unavailable`,
   * `expanded`, and `same page` for a link to the page shown. None if left out.
   */
  readonly states?: readonly string[];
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

/** A press whose speech starts with `name`: what is named further in doesn't count. */
const startsWith = (name: string): RegExp => new RegExp(`^${name}\\b`, 'i');

/**
 * A landmark without a name of its own, known by `name`: the page's text, wherever the screen
 * reader puts it between the role words of its language and its separators.
 */
const mentions = (name: string): SayPattern => ({ words: name });

/** The title is announced on load and read with Insert+T. */
export function announcesTitle({ path, name }: PageStructure): TestBody {
  return async ({ page, screenReader: { speech, recordKeys, keys } }) => {
    // The title as one utterance, so that a heading or a link of the page doesn't count. Between
    // its parts is the "·", which the screen reader may leave out or name.
    const title = expect.stringMatching(new RegExp(`^${name}\\W+Screenreader Speech Capture`));

    const loaded = await openAndListen(page, speech, path);
    await expect(page).toHaveTitle(`${name} · Screenreader Speech Capture`);
    expect(texts(loaded), 'said on load').toContainEqual(title);

    const read = await recordKeys(keys.readTitle);
    expect(texts(read), 'said for Insert+T').toContainEqual(title);
  };
}

/** The landmark keys reach each landmark, which says its name, and nothing more. */
export function walksLandmarks({ path, heading, landmarks }: PageStructure): TestBody {
  return async ({ page, screenReader: { speech, recordKeys, expectWalk, keys } }) => {
    // The banner and the main area have no name of their own. By position, not by name: on the
    // Setup pages the main area and a landmark in it are both "Setup".
    // JAWS says the main area as "main region" alone; NVDA goes on to the heading in it.
    const jaws = keys.name === 'jaws';
    const all = [
      { name: 'Screenreader Speech Capture', said: mentions('Screenreader Speech Capture') },
      { name: 'Pages', said: startsWith('Pages') },
      { name: heading, said: mentions(jaws ? 'main' : heading) },
      ...landmarks.map((landmark) => ({ name: landmark, said: startsWith(landmark) })),
    ];

    await openAndListen(page, speech, path);
    // Reading the page after loading has left the screen reader at its end, in browse mode: no
    // page puts the focus in a field when it loads, or `d` would be typed there. At the top NVDA is
    // in the banner, so its first jump goes to the second landmark; JAWS's goes to the banner.
    await recordKeys(keys.top);

    await expectWalk(keys.nextLandmark, [
      ...all
        .slice(jaws ? 0 : 1)
        .map((landmark) => ({ say: landmark.said, label: `forward to ${landmark.name}` })),
      // After the last one there is no further landmark: NVDA stays, JAWS wraps to the first.
      jaws
        ? { say: all[0]!.said, label: 'after the last landmark, the first again' }
        : { sayNot: all.map((landmark) => landmark.said), label: 'after the last landmark' },
    ]);
    // The way back to the banner passes the same ones: a landmark too many would put it out of
    // step. JAWS is on the first one now, so it wraps to the last.
    await expectWalk(
      keys.previousLandmark,
      all
        .slice(0, jaws ? undefined : -1)
        .reverse()
        .map((landmark, index) => ({
          // JAWS says "wrapping to bottom" before the last one: its name isn't at the start. A page
          // without named landmarks ends with the main area, whose pattern holds anywhere.
          say:
            jaws && index === 0 && landmarks.length > 0 ? mentions(landmark.name) : landmark.said,
          label: `back to ${landmark.name}`,
        })),
    );
  };
}

/**
 * The heading keys walk the level 1 heading and the sections below it, each with its name and at its
 * level, and nothing more.
 */
export function walksHeadings({ path, heading, sections }: PageStructure): TestBody {
  return async ({ page, screenReader: { speech, recordKeys, expectWalk, keys } }) => {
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
    const jaws = keys.name === 'jaws';
    // After the last heading there is no further one: NVDA says no heading's name, JAWS wraps to the
    // first.
    const end = jaws
      ? { say: mentions(heading), label: 'after the last heading, the first again' }
      : {
          sayNot: outline.map((section) => mentions(section.name)),
          label: 'after the last heading',
        };
    // The same for the headings of one level, `walked`. JAWS says "No more headings at level 1" on a
    // page with one (recorded on the VM); whether it wraps with more isn't, so the first may be heard.
    const endOfLevel = (level: HeadingLevel, walked: readonly { name: string }[]) => ({
      sayNot: outline
        .filter((section) => !jaws || section.name !== walked[0]!.name)
        .map((section) => mentions(section.name)),
      label: `after the last heading of level ${level}`,
    });

    await openAndListen(page, speech, path);
    // As for the landmarks: browse mode at the end of the page, and no heading in the banner, so
    // the first jump from the top goes to the level 1 heading.
    await recordKeys(keys.top);
    await expectWalk(keys.nextHeading, [
      ...outline.map((section) => ({
        say: mentions(section.name),
        label: `forward to ${section.name}`,
      })),
      end,
    ]);
    // The way back passes the same ones: a heading too many would put it out of step. A page with
    // only its level 1 heading has no way back with NVDA: no stops, no press. JAWS is on the first
    // one now, so it wraps to the last.
    await expectWalk(
      keys.previousHeading,
      outline
        .slice(0, jaws ? undefined : -1)
        .reverse()
        .map((section) => ({ say: mentions(section.name), label: `back to ${section.name}` })),
    );

    // Each level on its own: with the walk above, which fails on any heading not written here,
    // this pins the level of every one.
    const levels = [...new Set(outline.map((section) => section.level))];
    for (const level of levels) {
      const walked = outline.filter((section) => section.level === level);
      await recordKeys(keys.top);
      await expectWalk(keys.nextHeadingAt(level), [
        ...walked.map((section) => ({
          say: mentions(section.name),
          label: `level ${level}: ${section.name}`,
        })),
        endOfLevel(level, walked),
      ]);
    }
  };
}

/** The rail's link below the pages. */
const STATEMENT = 'Accessibility statement';

/**
 * The rail's links in the elements list. NVDA says `same page` for a link to the address shown,
 * not for `aria-current`: the Setup link isn't one on the instructions.
 */
export const railLinks = (samePage?: 'Monitor' | 'Settings' | 'Setup'): Listed[] => [
  ...(['Monitor', 'Settings', 'Setup'] as const).map((name) => ({
    name,
    ...(name === samePage ? { states: ['same page'] } : {}),
  })),
  { name: STATEMENT },
];

/** A name as the elements list says it (recorded on the VM): NVDA names a `+`. */
const asListed = (name: string): string =>
  name
    .replace(/\s*\+\s*/g, ' plus ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * An item of the elements list as NVDA says it on reaching it: the name, its states after a `;`,
 * and its position, as in "Stop; unavailable  4 of 4  level 0". The press's last utterance: entering
 * the tree says "tree view" first.
 */
const LIST_ITEM = /^\s*(.*?)\s+(\d+) of (\d+)\s+level \d+\s*$/;

function listItem(step: { entries: readonly { text: string }[] }) {
  const said = step.entries.at(-1)?.text ?? '';
  const item = LIST_ITEM.exec(said);
  expect(item, `an item of the list: "${said}"`).not.toBeNull();
  const [name = '', ...states] = item![1]!.split(';').map((part) => part.trim());
  return { name, states, position: Number(item![2]), count: Number(item![3]) };
}

/**
 * JAWS's lists, not yet verified on a VM (#752): the links list (`Insert+F7`) and the form fields
 * list (`Insert+F5`), which holds the buttons among the page's other fields. Not in the client's
 * keys until they are: the table is a contract.
 */
const JAWS_LISTS = { links: 'Insert+F7', buttons: 'Insert+F5' } as const;

/** Whether `said` holds `name` as words of its own, as the lists say it. */
const hasName = (said: string, name: string) =>
  new RegExp(spokenSource(asListed(name)), 'i').test(said);

/** Names that say nothing out of context, whatever the text around them. */
const VAGUE = /^(click here|here|more|read more|learn more|link|button|this|details)$/i;

/**
 * NVDA's elements list names every link and button so that it makes sense out of context: each
 * with its name and states, in the page's order, no two the same, none vague, and nothing more.
 */
export function namesElements({ path, elements }: PageStructure): TestBody {
  return async ({ page, screenReader }) => {
    const { speech, recordKeys, expectWalk, keys } = screenReader;
    // The written lists first: the walks below hear what they say, so two links of the same name
    // in them would pass.
    const names = [...elements.links, ...elements.buttons].map((element) => asListed(element.name));
    expect(
      names.filter((name, index) => names.indexOf(name) !== index),
      'names given twice',
    ).toEqual([]);
    expect(
      names.filter((name) => VAGUE.test(name)),
      'vague names',
    ).toEqual([]);

    playwrightTest.skip(
      !keys.supports('elementsList') && keys.name !== 'jaws',
      `no elements list known for ${keys.name}`,
    );
    if (keys.name === 'jaws') {
      await listsInJaws({ page, screenReader }, path, elements);
      return;
    }
    await openAndListen(page, speech, path);
    await recordKeys(keys.top);
    // NVDA's own dialog is in front, not the browser.
    const dialog = { expectedTarget: 'any' } as const;
    const opened = await recordKeys(keys.elementsList, dialog);
    try {
      expect(opened, 'the dialog opens').toSay(mentions('Elements List'));
      for (const [kind, type, listed] of [
        ['links', keys.listLinks, elements.links],
        ['buttons', keys.listButtons, elements.buttons],
      ] as const) {
        const expectItem = (index: number, step: { entries: readonly { text: string }[] }) => {
          const item = listItem(step);
          const want = listed[index]!;
          expect(item.name, `${kind} ${index + 1}`).toBe(asListed(want.name));
          expect(item.states, `the states of ${want.name}`).toEqual(want.states ?? []);
          expect(item.position, `the position of ${want.name}`).toBe(index + 1);
          // The number of items: none more than written, and none hidden.
          expect(item.count, `the number of ${kind}`).toBe(listed.length);
        };

        // The type's radio button, then the tree, which says its first item.
        await recordKeys(type, dialog);
        const entered = await recordKeys(pageKeys.tab, dialog);
        if (listed.length === 0) {
          expect(
            entered.entries.map((entry) => entry.text).filter((text) => LIST_ITEM.test(text)),
            `no ${kind}`,
          ).toEqual([]);
        } else expectItem(0, entered);
        // The other items; with one or none there is nothing further to reach, and no press.
        await expectWalk(
          pageKeys.down,
          listed.slice(1).map((element, index) => ({
            label: `${kind}: ${element.name}`,
            check: (step) => expectItem(index + 1, step),
          })),
          dialog,
        );
        // Back to the type's radio buttons for the next type.
        await recordKeys(pageKeys.shiftTab, dialog);
      }
    } finally {
      // Closed also after a failure, or the next test types into it.
      await recordKeys(pageKeys.escape, dialog);
    }
  };
}

/**
 * JAWS's lists of links and form fields name every link and button as well: the links list in the
 * page's order with none more than written, and the buttons among the form fields. Item wording
 * (states such as "same page") isn't asserted: the names are, as words of their own. Written
 * without a JAWS recording of the dialogs, so the first run may show what to adjust (#752).
 */
async function listsInJaws(
  { page, screenReader: { speech, recordKeys, keys } }: Reader,
  path: string,
  elements: PageStructure['elements'],
) {
  // JAWS's own dialog is in front, not the browser.
  const dialog = { expectedTarget: 'any' } as const;
  await openAndListen(page, speech, path);
  await recordKeys(keys.top);
  playwrightTest.info().annotations.push({
    type: 'not asserted',
    description: "jaws: the items' states and the number of form fields (#752)",
  });

  for (const [kind, key, listed, exact] of [
    ['links', JAWS_LISTS.links, elements.links, true],
    ['buttons', JAWS_LISTS.buttons, elements.buttons, false],
  ] as const) {
    if (listed.length === 0) continue;
    const opened = await recordKeys(key, dialog);
    try {
      // What is said on the way: the dialog and its first item, then each press of Down.
      const said = [texts(opened).join(' ')];
      let found = 0;
      const take = () => {
        while (found < listed.length && hasName(said.at(-1)!, listed[found]!.name)) found++;
      };
      take();
      // Links: exactly the written ones. Form fields: until the buttons are found.
      for (
        let press = 0;
        press < (exact ? listed.length - 1 : 40) && found < listed.length;
        press++
      ) {
        said.push(texts(await recordKeys(pageKeys.down, dialog)).join(' '));
        take();
      }
      expect(
        found,
        `${kind} the list says, in order: ${listed.map((item) => item.name).join(', ')}; it said:\n${said.join('\n')}`,
      ).toBe(listed.length);
      if (exact) {
        // Past the last link: silence, or the last link again, but no other.
        const beyond = texts(await recordKeys(pageKeys.down, dialog)).filter(
          (text) => text.trim() !== '' && !hasName(text, listed.at(-1)!.name),
        );
        expect(beyond, `nothing after the last link`).toEqual([]);
      }
    } finally {
      // Closed also after a failure, or the next test types into it.
      await recordKeys(pageKeys.escape, dialog);
    }
  }
}

/** What the banner and the navigation rail say on every page, before the main area. */
const SHELL = ['Screenreader Speech Capture', 'Pages', 'Monitor', 'Settings', 'Setup', STATEMENT];

/** The fixtures a test body needs that works in front of the bridge under test and the stub. */
type Reader = Pick<Parameters<TestBody>[0], 'page' | 'screenReader'>;

/** What say all reads of the page from its top. */
async function sayAll({
  recordKeys,
  keys,
}: Pick<ScreenReader, 'recordKeys' | 'keys'>): Promise<string[]> {
  await recordKeys(keys.top);
  // Like the reading after loading: it pauses between elements and takes long on a long page.
  const read = await recordKeys(keys.sayAll, { ...PAGE_LOAD, timeout: 60_000 });
  expect(read.truncated, 'speech is missing from the recording').toBe(false);
  return texts(read);
}

/**
 * Reading the whole page in browse mode says its texts in the visual order, with nothing twice, no
 * icon names and no empty items (`reviewReading` in harness/reading.ts).
 */
export function readsWholePage(structure: PageStructure): TestBody {
  const { path, name, landmarks, reading, readingByJaws = reading } = structure;
  return async ({ page, screenReader: { speech, recordKeys, keys } }) => {
    await openAndListen(page, speech, path);
    // Read from the top with say all, not the reading after loading: that depends on a setting.
    const said = await sayAll({ recordKeys, keys });
    const texts = keys.name === 'jaws' ? readingByJaws : reading;
    expect(
      reviewReading(
        said,
        [...SHELL, ...texts],
        keys.name === 'jaws' ? { title: name, landmarks } : {},
      ),
      `what say all read:\n${said.join('\n')}`,
    ).toEqual([]);
  };
}

/**
 * The width below which the UI hides the most it shows: the status chips keep only their dot. The
 * log's `seq` column goes earlier, below 520px of the log.
 */
const CHIPS_SHRINK = 800;

/** A narrow window, below every width at which the UI hides something. */
const NARROW = { width: 360, height: 800 } as const;

/** Chrome's zoom steps from 100% to 200% (110, 125, 150, 175, 200). */
const ZOOM_TO_200 = 5;

/**
 * A narrow or zoomed window says the same as a wide one: say all reads the same words, though
 * the page hides parts of what it shows (the chips' labels, the log's `seq` column). Zoomed with
 * the browser's own keys, as a user does, so the media queries see the smaller width. `shrunk`, if
 * given, is something that a narrow window hides from sight.
 */
export function readsSameWhenNarrow(
  { path }: Pick<PageStructure, 'path'>,
  shrunk?: (page: Page) => Locator,
) {
  return async ({ page, screenReader: { speech, recordKeys, keys } }: Reader) => {
    /** That the page is laid out narrow: its width, and `shrunk` out of sight. */
    const isNarrow = async (how: string) => {
      const width = await page.evaluate(
        () => (globalThis as unknown as { innerWidth: number }).innerWidth,
      );
      expect(width, `${how}: the page's width in CSS pixels`).toBeLessThan(CHIPS_SHRINK);
      if (shrunk !== undefined) await expect(shrunk(page), `${how}: out of sight`).toBeHidden();
    };

    // NVDA splits the page into lines by where they are on screen (its default "Use screen
    // layout", recorded on the VM): a narrow page reads the same words with other breaks. Its
    // utterances are compared as one text, one line per word.
    const words = async () =>
      (await sayAll({ recordKeys, keys })).join(' ').trim().split(/\s+/).join('\n');

    await openAndListen(page, speech, path);
    if (shrunk !== undefined) await expect(shrunk(page), 'shown in a wide window').toBeVisible();
    const wide = await words();

    const size = page.viewportSize();
    await page.setViewportSize(NARROW);
    await isNarrow('narrow');
    expect(await words(), 'in a narrow window').toBe(wide);
    if (size !== null) await page.setViewportSize(size);

    try {
      for (let step = 0; step < ZOOM_TO_200; step++) await recordKeys(pageKeys.zoomIn);
      await isNarrow('zoomed to 200%');
      expect(await words(), 'zoomed to 200%').toBe(wide);
    } finally {
      // The browser keeps a zoom per site.
      await recordKeys(pageKeys.zoomReset);
    }
  };
}

/** What the press to `stop` has to say: a text as words of its own, not part of a longer word. */
const sayOf = (stop: TabStop): SayPattern[] => [
  ...(typeof stop.name === 'string' ? [{ words: stop.name }] : []),
  ...(stop.say ?? []).map((part) => (typeof part === 'string' ? { words: part } : part)),
];

/** The rail's links, which come first on every page. */
const railStops = (current: string): TabStop[] => [
  ...['Monitor', 'Settings', 'Setup'].map((name): TabStop => ({
    role: 'link',
    name,
    say: name === current ? [STATE.current] : [],
  })),
  { role: 'link', name: STATEMENT },
];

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
  return async ({ page, screenReader: { speech, recordKeys, expectWalk, keys } }) => {
    // Two presses a stop, at almost 2 s each: a long page needs more than the default time.
    playwrightTest.slow();
    const stops = [...railStops(heading), ...tabStops];
    const controls = locate(page, stops);
    const last = stops.length - 1;
    const name = (index: number) => String(stops[index]!.name);

    /** The states `stops[index]` doesn't list, which its press must not say. */
    const unlisted = (index: number) => {
      const listed = stops[index]!.say ?? [];
      return Object.values(STATE).filter((state) => !listed.includes(state));
    };
    /** That `stops[index]` has the focus and is shown. */
    const reached = async (index: number) => {
      await expect(controls[index]!, `${name(index)} has the focus`).toBeFocused();
      await expect(controls[index]!, `${name(index)} is shown`).toBeVisible();
    };
    const stop = (index: number, label: string) => ({
      say: sayOf(stops[index]!),
      sayNot: unlisted(index),
      label: `${label} ${name(index)}`,
      check: () => reached(index),
    });
    const leaves = (label: string) => ({
      // The browser's own controls: their speech is not asserted.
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
    // From the first control, which a script focuses: NVDA says it like a Tab to it. JAWS can say
    // the title and not the control then, so it gets there by Tab from the top.
    let first;
    if (keys.name === 'jaws') {
      await recordKeys(keys.top);
      first = await recordKeys(pageKeys.tab);
    } else first = await speech.record(() => controls[0]!.focus());
    expect(first, `first stop: ${name(0)}`).toSay(sayOf(stops[0]!));
    expect(first, `${name(0)}: no state it doesn't list`).not.toSay(unlisted(0));
    await reached(0);

    await expectWalk(pageKeys.tab, [
      ...stops.slice(1).map((_, index) => stop(index + 1, 'Tab to')),
      leaves('Tab after the last control leaves the page'),
    ]);
    // From the browser's toolbar, where the last Tab went, Shift+Tab comes back to the last
    // control. NVDA then announces the document first, and may not get to the control's name (the
    // speech log's region): that press only checks the focus.
    await expectWalk(pageKeys.shiftTab, [
      { label: `Shift+Tab back into the page at ${name(last)}`, check: () => reached(last) },
      ...stops.slice(0, last).map((_, index) => stop(last - 1 - index, 'Shift+Tab to')),
      leaves('Shift+Tab before the first control leaves the page'),
    ]);
  };
}
