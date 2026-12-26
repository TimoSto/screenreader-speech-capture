// The Settings page's title, landmarks, headings and reading (harness/page-structure.ts).
import { test } from '../harness/fixtures.js';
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

/**
 * The texts of the main area in order. The bridge under test is started with `--tcp-port 0` and
 * `--no-playwright` (support/bridge-process.ts), so those settings are rows with their value. JAWS
 * reads the buffer's size digit by digit, which would count as the port's "0" if it weren't
 * listed, and says the theme group's name again at its end.
 */
const reading = ({ jaws }: { jaws: boolean }) => [
  'Settings',
  'Bridge settings apply when the bridge is restarted',
  'Appearance applies at once and is kept in this browser',
  'Speech capture',
  'TCP port',
  '0',
  'Set by',
  '--tcp-port',
  'Change it where the bridge is started',
  'Text encoding',
  'windows-1252 (Western European)',
  'The code page the socket voice sends',
  'Default windows-1252',
  'Speech buffer size',
  ...(jaws ? ['10000'] : []),
  'entries',
  'How many speech entries the bridge keeps; then the oldest are dropped',
  'Default 10000',
  'Save speech capture settings',
  'Revert speech capture settings',
  'Playwright',
  'Playwright server',
  'Off',
  'Set by',
  '--no-playwright',
  'Change it where the bridge is started',
  'Playwright version',
  'The exact version of the Playwright server, like 1.65.0',
  'Use the version your tests use',
  'Leave empty for the bundled version',
  'Applies when the server is turned on',
  'Save Playwright settings',
  'Revert Playwright settings',
  'Bridge log',
  'Log level',
  'info (normal operation)',
  'How much the bridge writes to its log',
  'At debug that includes everything the screen reader says, in the log file',
  'Default info',
  'Save bridge log settings',
  'Revert bridge log settings',
  'Appearance',
  'Color theme',
  'Stored in this browser only',
  'Applied immediately',
  'Light',
  'Default light scheme',
  'Dark',
  'Default dark scheme',
  'High contrast',
  'White surface, black text, 2px outlines',
  'Dark high contrast',
  'Black surface, white text, 2px outlines',
  ...(jaws ? ['Color theme'] : []),
];

const settings: PageStructure = {
  path: 'settings',
  name: 'Settings',
  heading: 'Settings',
  landmarks: ['Speech capture', 'Playwright', 'Bridge log', 'Appearance'],
  // With no change waiting for a restart, which would add a heading of its own.
  sections: [
    { name: 'Speech capture', level: 2 },
    { name: 'Playwright', level: 2 },
    { name: 'Bridge log', level: 2 },
    { name: 'Appearance', level: 2 },
  ],
  reading: reading({ jaws: false }),
  readingByJaws: reading({ jaws: true }),
  // With nothing changed, Save and Revert are unavailable but stay in the tab order. The radio group
  // is one stop, on the checked theme.
  tabStops: [
    { role: 'combobox', name: 'Text encoding', say: [STATE.collapsed] },
    { role: 'textbox', name: 'Speech buffer size' },
    { role: 'button', name: 'Save speech capture settings', say: [STATE.unavailable] },
    { role: 'button', name: 'Revert speech capture settings', say: [STATE.unavailable] },
    { role: 'textbox', name: 'Playwright version' },
    { role: 'button', name: 'Save Playwright settings', say: [STATE.unavailable] },
    { role: 'button', name: 'Revert Playwright settings', say: [STATE.unavailable] },
    { role: 'combobox', name: 'Log level', say: [STATE.collapsed] },
    { role: 'button', name: 'Save bridge log settings', say: [STATE.unavailable] },
    { role: 'button', name: 'Revert bridge log settings', say: [STATE.unavailable] },
    { role: 'radio', name: /^Light\b/, say: ['Light', 'Default light scheme', STATE.checked] },
  ],
  // The selects are comboboxes and the themes radio buttons: not in these lists.
  elements: {
    links: railLinks('Settings'),
    buttons: [
      { name: 'Save speech capture settings', states: ['unavailable'] },
      { name: 'Revert speech capture settings', states: ['unavailable'] },
      { name: 'Save Playwright settings', states: ['unavailable'] },
      { name: 'Revert Playwright settings', states: ['unavailable'] },
      { name: 'Save bridge log settings', states: ['unavailable'] },
      { name: 'Revert bridge log settings', states: ['unavailable'] },
    ],
  },
};

test('the title is announced on load and read with Insert+T', announcesTitle(settings));
test('the landmark keys reach each landmark, which says its name', walksLandmarks(settings));
test(
  'the heading keys walk one level 1 heading and the sections below it',
  walksHeadings(settings),
);
test('reading the whole page gives the visual order', readsWholePage(settings));
test(
  'Tab and Shift+Tab reach every control and no hidden one, each with its name and state',
  walksTabStops(settings),
);
test(
  'the elements list names every link and button so that it makes sense out of context',
  namesElements(settings),
);
test('a narrow or zoomed window says the same as a wide one', readsSameWhenNarrow(settings));
