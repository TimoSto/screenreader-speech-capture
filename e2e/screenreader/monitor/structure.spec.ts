// The Monitor's title, landmarks, headings and reading (harness/page-structure.ts).
import { stubbedTest, test } from '../harness/fixtures.js';
import {
  announcesTitle,
  namesElements,
  railLinks,
  readsSameWhenNarrow,
  readsWholePage,
  STATE,
  walksTabStops,
  walksHeadings,
  walksLandmarks,
  type PageStructure,
} from '../harness/page-structure.js';

const monitor: PageStructure = {
  path: './',
  name: 'Monitor',
  heading: 'Monitor',
  landmarks: ['Sessions', 'Speech log'],
  // The log's heading names what it shows: with no sessions on a new bridge, the speech outside.
  sections: [
    { name: 'Sessions', level: 2 },
    { name: 'Records outside sessions', level: 2 },
  ],
  // A new bridge: no sessions and no speech yet. The log's table says its description when the
  // screen reader enters it, before its column headers.
  reading: [
    'Monitor',
    'Collapse sessions',
    'Sessions',
    'Clear all speech',
    'Start a session',
    'No sessions in the buffer',
    'Start one with the play button',
    'Session to show',
    'Records outside sessions',
    'Speech captured while no session was running',
    // Heard again, so listed again: only NVDA's own words may come between texts (reviewReading).
    'Records outside sessions',
    'Log actions',
    'Add marker',
    'Clear speech',
    'Speech log',
    "Seq is the entry's number in the API",
    "It is large because it starts at the bridge's start time; only its order matters",
    'Numbers can be skipped',
    'Received',
    'Spoken text',
    'Seq',
    'No speech yet',
    'Make the screen reader speak',
  ],
  // "Clear all speech" and "Clear speech" are disabled without speech: Tab passes them. The log's
  // toolbar is one stop, its buttons are reached with the arrow keys.
  tabStops: [
    { role: 'button', name: 'Collapse sessions', say: [STATE.expanded] },
    { role: 'button', name: 'Start a session' },
    {
      role: 'option',
      name: /^Records outside sessions/,
      say: ['Session to show', 'Records outside sessions'],
    },
    { role: 'button', name: 'Add marker', say: ['Log actions'] },
    { role: 'region', name: 'Speech log' },
  ],
  // Without speech the two clear buttons are unavailable, but listed.
  elements: {
    links: railLinks('Monitor'),
    buttons: [
      { name: 'Collapse sessions', states: ['expanded'] },
      { name: 'Clear all speech', states: ['unavailable'] },
      { name: 'Start a session' },
      { name: 'Add marker' },
      { name: 'Clear speech', states: ['unavailable'] },
    ],
  },
};

test('the title is announced on load and read with Insert+T', announcesTitle(monitor));
test('the landmark keys reach each landmark, which says its name', walksLandmarks(monitor));
test('the heading keys walk one level 1 heading and the sections below it', walksHeadings(monitor));
test(
  'reading the whole page gives the visual order, with nothing twice, no icon names and no empty items',
  readsWholePage(monitor),
);
test(
  'Tab and Shift+Tab reach every control and no hidden one, each with its name and state',
  walksTabStops(monitor),
);
test(
  'the elements list names every link and button so that it makes sense out of context',
  namesElements(monitor),
);
test(
  'a narrow or zoomed window says the same as a wide one, the log without its seq column',
  readsSameWhenNarrow(monitor),
);
stubbedTest.describe('with Playwright and MCP running', () => {
  stubbedTest.beforeEach(({ stub }) => {
    const { status } = stub;
    stub.status = {
      ...status,
      playwright: { ...status.playwright, state: 'running' },
      mcp: { ...status.mcp, state: 'running' },
    };
  });
  stubbedTest(
    'a narrow or zoomed window says the same as a wide one, the status chips only a dot',
    // The chip shows the service's name and version; narrow, only its dot is left.
    readsSameWhenNarrow(monitor, (page) => page.getByRole('banner').getByText(/^Playwright \S+$/)),
  );
});
