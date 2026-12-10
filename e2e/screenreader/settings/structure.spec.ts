// The Settings page's title, landmarks, headings and reading (harness/page-structure.ts).
import { test } from '../harness/fixtures.js';
import {
  announcesTitle,
  readsWholePage,
  walksHeadings,
  walksLandmarks,
  type PageStructure,
} from '../harness/page-structure.js';

const settings: PageStructure = {
  path: 'settings',
  name: 'Settings',
  heading: 'Settings',
  landmarks: ['Speech capture', 'Playwright and MCP', 'Bridge log', 'Appearance'],
  // With no change waiting for a restart, which would add a heading of its own.
  sections: [
    { name: 'Speech capture', level: 2 },
    { name: 'Playwright and MCP', level: 2 },
    { name: 'Bridge log', level: 2 },
    { name: 'Appearance', level: 2 },
  ],
  // The bridge under test is started with `--tcp-port 0`, `--no-playwright` and `--no-mcp`
  // (support/bridge-process.ts), so those settings are rows with their value.
  // TODO(#684): Material's select and text field say their label again, the select on each line
  // of its value and help (recorded with NVDA). The repeats are listed where they are heard, so
  // that the test checks the rest of the page; take them out with the fix.
  reading: [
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
    'Text encoding', // TODO(#684): repeat
    'windows-1252 (Western European)',
    'The code page the socket voice sends',
    'Text encoding', // TODO(#684): repeat
    'Default windows-1252',
    'Speech buffer size',
    'Speech buffer size', // TODO(#684): repeat
    'entries',
    'How many speech entries the bridge keeps; then the oldest are dropped',
    'Default 10000',
    'Save speech capture settings',
    'Revert speech capture settings',
    'Playwright and MCP',
    'Playwright server',
    'Off',
    'Set by',
    '--no-playwright',
    'Change it where the bridge is started',
    'Playwright version',
    'Playwright version', // TODO(#684): repeat
    'The exact version of the Playwright server, like 1.65.0',
    'Use the version your tests use',
    'Leave empty for the bundled version',
    'Applies when the server is turned on',
    'Playwright MCP',
    'Off',
    'Set by',
    '--no-mcp',
    'Change it where the bridge is started',
    'Save Playwright and MCP settings',
    'Revert Playwright and MCP settings',
    'Bridge log',
    'Log level',
    'Log level', // TODO(#684): repeat
    'info (normal operation)',
    'How much the bridge writes to its log',
    'Log level', // TODO(#684): repeat
    'At debug that includes everything the screen reader says, in the log file',
    'Log level', // TODO(#684): repeat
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
  ],
};

test('the title is announced on load and read with Insert+T', announcesTitle(settings));
test('the landmark keys reach each landmark, which says its name', walksLandmarks(settings));
test(
  'the heading keys walk one level 1 heading and the sections below it',
  walksHeadings(settings),
);
test(
  'reading the whole page gives the visual order, with nothing twice, no icon names and no empty items',
  readsWholePage(settings),
);
