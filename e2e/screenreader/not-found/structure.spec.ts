// The page of an unknown address: its title, message, landmarks, headings and reading
// (harness/page-structure.ts).
import { expect, openAndListen, test, readPage } from '../harness/fixtures.js';
import {
  announcesTitle,
  namesElements,
  railLinks,
  readsSameWhenNarrow,
  readsWholePage,
  walksTabStops,
  walksHeadings,
  walksLandmarks,
  type PageStructure,
} from '../harness/page-structure.js';

const notFound: PageStructure = {
  path: 'no-such-page',
  name: 'Page not found',
  heading: 'Page not found',
  landmarks: [],
  sections: [],
  // The illustration is hidden: only the texts.
  reading: ['Page not found', 'There is no page at this address', 'Back to Monitor'],
  // The rail's links say no "current page": the page isn't one of theirs.
  tabStops: [{ role: 'link', name: 'Back to Monitor' }],
  elements: { links: [...railLinks(), { name: 'Back to Monitor' }], buttons: [] },
};

test("an unknown address announces the error page's title and message", async ({
  page,
  screenReader: { speech, recordKeys, keys },
}) => {
  // The title is what loading says; the heading and the message come from say all, which JAWS
  // doesn't start by itself.
  const loaded = await openAndListen(page, speech, notFound.path);
  const read = keys.name === 'nvda' ? [] : (await readPage(recordKeys, keys)).entries;
  const said = [...loaded.entries, ...read].map((entry) => entry.text);
  /** The first utterance from `from` on that matches `pattern`. */
  const find = (pattern: RegExp, from = 0) =>
    said.findIndex((text, index) => index >= from && pattern.test(text));

  // The title, then the heading and the message in the page: what a user has to hear to know where
  // they landed.
  const title = find(/^Page not found\W+Screenreader Speech Capture/);
  expect(title, `the title in:\n${said.join('\n')}`).toBeGreaterThanOrEqual(0);
  const heading = find(/\bPage not found\b(?!\W+Screenreader Speech Capture)/i, title + 1);
  expect(heading, `the heading after the title in:\n${said.join('\n')}`).toBeGreaterThan(title);
  const message = find(/\bThere is no page at this address\b/i, heading);
  expect(message, `the message after the heading in:\n${said.join('\n')}`).toBeGreaterThanOrEqual(
    heading,
  );
});
test('the title is announced on load and read with Insert+T', announcesTitle(notFound));
test('the landmark keys reach each landmark, which says its name', walksLandmarks(notFound));
test(
  'the heading keys walk one level 1 heading and the sections below it',
  walksHeadings(notFound),
);
test('reading the whole page gives the visual order', readsWholePage(notFound));
test(
  'Tab and Shift+Tab reach every control and no hidden one, each with its name and state',
  walksTabStops(notFound),
);
test(
  'the elements list names every link and button so that it makes sense out of context',
  namesElements(notFound),
);
test('a narrow or zoomed window says the same as a wide one', readsSameWhenNarrow(notFound));
