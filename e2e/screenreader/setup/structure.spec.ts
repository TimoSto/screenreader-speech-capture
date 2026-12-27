// The titles, landmarks, headings and reading of the two Setup pages (harness/page-structure.ts). On both the main
// area is "Setup", with a landmark "Setup" in it.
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
  type TabStop,
} from '../harness/page-structure.js';

/** The main area's landmark "Setup", which holds the two tabs. */
const setupTabs = ['Setup', 'Check', 'Instructions'];

/** The links of the two tabs, the one of `current` the current page. */
const tabLinks = (current: 'Check' | 'Instructions'): TabStop[] =>
  (['Check', 'Instructions'] as const).map((name) => ({
    role: 'link',
    name,
    say: name === current ? [STATE.current] : [],
  }));

/** A link of the status list to the docs: its text, and the row it helps with. */
const helpLink = (text: string, row: string): TabStop => ({
  role: 'link',
  name: new RegExp(`help for ${row}`),
  say: [text, `help for ${row}`],
});

const check: PageStructure = {
  path: 'setup',
  name: 'Setup',
  heading: 'Setup',
  landmarks: ['Setup', 'Status', 'Speech test'],
  sections: [
    { name: 'Status', level: 2 },
    { name: 'Speech test', level: 2 },
  ],
  // The bridge under test runs without native input and Playwright
  // (support/bridge-process.ts, support/no-native-input.mjs, which gives the reason "switched off
  // for the screen reader tests"). Why window focus isn't available depends on the test machine's
  // platform: it isn't listed.
  reading: [
    'Setup',
    ...setupTabs,
    'Status',
    'Setup status',
    'Speech listener',
    'Listening on port',
    'Voice connected',
    'None yet: the voice connects with its first words',
    'Select the voice',
    'help for Voice connected',
    'Native input',
    'Warning',
    'Not available',
    'switched off for the screen reader tests',
    'Troubleshooting',
    'help for Native input',
    'opens in new tab',
    'Window focus',
    'Warning',
    'Not available',
    'Bringing the browser to the front',
    'help for Window focus',
    'opens in new tab',
    'Playwright server',
    'Off',
    'Child services',
    'help for Playwright server',
    'opens in new tab',
    'Check again',
    'Speech test',
    'Checks that what the screen reader says reaches the bridge',
    'Listen and make it speak, or let the bridge send',
    'read the window title in NVDA and JAWS',
    'to the window in front',
    'Listen',
    'Send Insert',
    'Stop',
    "can't be sent",
    'switched off for the screen reader tests',
  ],
  // The bridge under test has no native input: "Send Insert+T" and "Stop" are unavailable but stay
  // in the tab order. A row without a problem ("Speech listener") has no link.
  tabStops: [
    ...tabLinks('Check'),
    helpLink('Select the voice', 'Voice connected'),
    helpLink('Troubleshooting', 'Native input'),
    helpLink('Bringing the browser to the front', 'Window focus'),
    helpLink('Child services', 'Playwright server'),
    { role: 'button', name: 'Check again' },
    { role: 'button', name: 'Listen' },
    // NVDA says "Insert plus T": the name is found by a pattern, and its words before the "+" heard.
    { role: 'button', name: /^Send Insert\+T$/, say: ['Send Insert', STATE.unavailable] },
    { role: 'button', name: 'Stop', say: [STATE.unavailable] },
  ],
  // The help links are told apart by the row they help with, which only the screen reader hears.
  elements: {
    links: [
      ...railLinks('Setup'),
      { name: 'Check', states: ['same page'] },
      { name: 'Instructions' },
      { name: 'Select the voice (help for Voice connected)' },
      { name: 'Troubleshooting (help for Native input) (opens in new tab)' },
      { name: 'Bringing the browser to the front (help for Window focus) (opens in new tab)' },
      { name: 'Child services (help for Playwright server) (opens in new tab)' },
    ],
    buttons: [
      { name: 'Check again' },
      { name: 'Listen' },
      { name: 'Send Insert+T', states: ['unavailable'] },
      { name: 'Stop', states: ['unavailable'] },
    ],
  },
};

const instructions: PageStructure = {
  path: 'setup/instructions',
  name: 'Setup instructions',
  heading: 'Setup',
  landmarks: ['Setup', 'Socket voice', 'Screen reader', 'Test machine', 'Update the bridge'],
  sections: [
    { name: 'Socket voice', level: 2 },
    { name: 'Screen reader', level: 2 },
    { name: 'NVDA', level: 3 },
    { name: 'JAWS', level: 3 },
    { name: 'Test machine', level: 2 },
    { name: 'Playwright tests', level: 3 },
    { name: 'AI agents', level: 3 },
    { name: 'Update the bridge', level: 2 },
  ],
  // The commands hold the bridge's ports and the UI's address, and are spoken with the names of
  // their symbols: only words of them are listed.
  reading: [
    'Setup',
    ...setupTabs,
    'Socket voice',
    "On the bridge's machine, in an administrator prompt",
    'npm install',
    'Copy the install commands',
    'Then make the voices this setup uses, in the same prompt: one per language of the screen reader',
    'because JAWS lists a voice only for the first language it carries',
    "They send to where this bridge listens, and the voice register made is dropped, so the screen reader's lists hold only these",
    'text-to-socket-engine-remove-voice',
    'Text To Socket Voice',
    'Copy the voice commands',
    'Check that the voice is installed',
    'opens in new tab',
    'The voice is not listed',
    'opens in new tab',
    'More voices, and removing them',
    'opens in new tab',
    'Screen reader',
    'Select the socket voice of the language your screen reader speaks',
    'English: NVDA lists it as',
    'JAWS as',
    'German: NVDA lists it as',
    'JAWS as',
    'The socket voice is silent',
    'On a machine where you rely on speech, create a separate profile first and select the voice only there',
    'NVDA',
    'Open the NVDA menu',
    'NVDA',
    'Preferences',
    'Settings',
    'Under Synthesizer, choose Change',
    'Microsoft Speech API version 5',
    "Under Voice, select the voice of NVDA's language from the list above",
    'JAWS',
    'Open JAWS',
    'Options',
    'Voice Adjustment',
    'Create or select a voice profile and set its Synthesizer to SAPI 5 (the label can differ between JAWS versions)',
    'Select the voice of each language the profile lists (ssc English for English, ssc German for German), apply them to all contexts and save the profile',
    'In Settings Center',
    'turn off',
    'Detect Language Changes',
    'or web pages are read by another voice',
    'Create the profile, and get an audible voice back',
    'opens in new tab',
    "JAWS in German or another language doesn't list the voice",
    'opens in new tab',
    'Prepare the VM for CI',
    'opens in new tab',
    'Screen reader licensing',
    'opens in new tab',
    'Test machine',
    "The bridge only listens on its own machine, so other machines can't connect",
    'to an address they reach and restart it',
    "the bridge's log says why it isn't used",
    'This machine already reaches the bridge, so the firewall lets it through',
    "On the test machine (Node 24.13.1 or newer), store the bridge's address and check it",
    'config set url',
    'Copy the client commands',
    'Playwright tests',
    'The Playwright server is off',
    'Turn on the Playwright server in Settings',
    'Set up the tests with the test client',
    'opens in new tab',
    'AI agents',
    "On the agent's machine, install the CLI globally (the agent skills need it) and store the address",
    'config set url',
    'Copy the agent CLI commands',
    'Install the agent skills as a Claude Code plugin, then restart the session',
    'The plugin installs neither the CLI nor Playwright',
    'claude plugin marketplace add',
    'Copy the skills commands',
    'What the skills do',
    'opens in new tab',
    'How agents use the bridge',
    'opens in new tab',
    'Update the bridge',
    "On the bridge's machine, stop the bridge (close its window), install the newest version, and start it again",
    'The settings, the socket voice and the firewall rule stay as they are',
    'bridge at latest',
    'Copy the update command',
    'A new version can bring a new Playwright version',
    "If the one under Test machine changed, install it again in the test projects and on the agents' machines",
    'Updating the bridge',
    'opens in new tab',
  ],
  // The Playwright server is off on the bridge under test, so it has a link to Settings.
  tabStops: [
    ...tabLinks('Instructions'),
    { role: 'button', name: 'Copy the install commands' },
    { role: 'button', name: 'Copy the voice commands' },
    { role: 'link', name: 'Check that the voice is installed (opens in new tab)' },
    { role: 'link', name: 'The voice is not listed (opens in new tab)' },
    { role: 'link', name: 'More voices, and removing them (opens in new tab)' },
    { role: 'link', name: 'Create the profile, and get an audible voice back (opens in new tab)' },
    {
      role: 'link',
      name: "JAWS in German or another language doesn't list the voice (opens in new tab)",
    },
    { role: 'link', name: 'Prepare the VM for CI (opens in new tab)' },
    { role: 'link', name: 'Screen reader licensing (opens in new tab)' },
    { role: 'button', name: 'Copy the client commands' },
    { role: 'link', name: 'Turn on the Playwright server in Settings.' },
    { role: 'link', name: 'Set up the tests with the test client (opens in new tab)' },
    { role: 'button', name: 'Copy the agent CLI commands' },
    { role: 'button', name: 'Copy the skills commands' },
    { role: 'link', name: 'What the skills do (opens in new tab)' },
    { role: 'link', name: 'How agents use the bridge (opens in new tab)' },
    { role: 'button', name: 'Copy the update command' },
    { role: 'link', name: 'Updating the bridge (opens in new tab)' },
  ],
  // The rail's Setup link goes to the Check page: not "same page" here.
  elements: {
    links: [
      ...railLinks(),
      { name: 'Check' },
      { name: 'Instructions', states: ['same page'] },
      { name: 'Check that the voice is installed (opens in new tab)' },
      { name: 'The voice is not listed (opens in new tab)' },
      { name: 'More voices, and removing them (opens in new tab)' },
      { name: 'Create the profile, and get an audible voice back (opens in new tab)' },
      { name: "JAWS in German or another language doesn't list the voice (opens in new tab)" },
      { name: 'Prepare the VM for CI (opens in new tab)' },
      { name: 'Screen reader licensing (opens in new tab)' },
      { name: 'Turn on the Playwright server in Settings.' },
      { name: 'Set up the tests with the test client (opens in new tab)' },
      { name: 'What the skills do (opens in new tab)' },
      { name: 'How agents use the bridge (opens in new tab)' },
      { name: 'Updating the bridge (opens in new tab)' },
    ],
    buttons: [
      { name: 'Copy the install commands' },
      { name: 'Copy the voice commands' },
      { name: 'Copy the client commands' },
      { name: 'Copy the agent CLI commands' },
      { name: 'Copy the skills commands' },
      { name: 'Copy the update command' },
    ],
  },
};

test.describe('Check', () => {
  test('the title is announced on load and read with Insert+T', announcesTitle(check));
  test('the landmark keys reach each landmark, which says its name', walksLandmarks(check));
  test('the heading keys walk one level 1 heading and the sections below it', walksHeadings(check));
  test('reading the whole page gives the visual order', readsWholePage(check));
  test(
    'Tab and Shift+Tab reach every control and no hidden one, each with its name and state',
    walksTabStops(check),
  );
  test(
    'the elements list names every link and button so that it makes sense out of context',
    namesElements(check),
  );
  test('a narrow or zoomed window says the same as a wide one', readsSameWhenNarrow(check));
});

test.describe('Instructions', () => {
  test('the title is announced on load and read with Insert+T', announcesTitle(instructions));
  test('the landmark keys reach each landmark, which says its name', walksLandmarks(instructions));
  test(
    'the heading keys walk one level 1 heading and the sections below it',
    walksHeadings(instructions),
  );
  test('reading the whole page gives the visual order', readsWholePage(instructions));
  test(
    'Tab and Shift+Tab reach every control and no hidden one, each with its name and state',
    walksTabStops(instructions),
  );
  test(
    'the elements list names every link and button so that it makes sense out of context',
    namesElements(instructions),
  );
  test('a narrow or zoomed window says the same as a wide one', readsSameWhenNarrow(instructions));
});
