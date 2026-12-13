// The keys of the screen readers, which the Playwright fixture offers as `keys`
// (docs/usage/client.md#screen-reader-keys). A key is a fact about a screen reader, not a rule of the
// model, and nothing in the domain depends on which one it is: so this is the fixture's, not the
// domain's (docs/implementation/decisions.md#the-screen-readers-keys-live-in-the-client-its-words-in-the-tests).
import { ClientConfigError, ScreenReaderKeyError } from '../../../domain/errors.js';

/**
 * The keys of the screen readers a test sends as native keys: their desktop layout with the default
 * keys, Insert as the screen reader key. Chords that `parseKeyChord` accepts.
 *
 * What a screen reader *says* (its words for a list's end, a role, a landmark) is not here: it
 * depends on the version, the verbosity and the language, and stays with the tests.
 */

export const SCREEN_READERS = ['nvda', 'jaws'] as const;
export type ScreenReaderName = (typeof SCREEN_READERS)[number];

export function isScreenReaderName(value: unknown): value is ScreenReaderName {
  return SCREEN_READERS.some((name) => name === value);
}

/** What a test asks a screen reader to do. */
export const SCREEN_READER_COMMANDS = [
  'readTitle',
  /** Stops the speech, say all included. */
  'stopSpeech',
  'readFocus',
  /** Reads the page from the cursor on. */
  'sayAll',
  /** Between browse mode and focus mode, both ways (NVDA only: JAWS has no such toggle). */
  'toggleMode',
  /** Moves the cursor to the top of the page. */
  'top',
  // Quick navigation, in browse mode only.
  'nextHeading',
  'previousHeading',
  'nextLandmark',
  'previousLandmark',
  'nextLink',
  'nextUnvisitedLink',
  'nextButton',
  'nextField',
  'nextTable',
  'nextList',
  // In a table.
  'nextColumn',
  'previousColumn',
  'nextRow',
  'previousRow',
  /** NVDA's elements list, a dialog of its own. */
  'elementsList',
  /** In the elements list: the type of element it lists. */
  'listLinks',
  'listButtons',
] as const;
export type ScreenReaderCommand = (typeof SCREEN_READER_COMMANDS)[number];

/** A command the screen reader has no key for is missing. */
export type ScreenReaderKeyTable = { readonly [C in ScreenReaderCommand]?: string };

const NVDA: ScreenReaderKeyTable = {
  readTitle: 'Insert+T',
  stopSpeech: 'Control',
  readFocus: 'Insert+Tab',
  sayAll: 'Insert+Down',
  toggleMode: 'Insert+Space',
  top: 'Control+Home',
  nextHeading: 'h',
  previousHeading: 'Shift+h',
  nextLandmark: 'd',
  previousLandmark: 'Shift+d',
  nextLink: 'k',
  nextUnvisitedLink: 'u',
  nextButton: 'b',
  nextField: 'f',
  nextTable: 't',
  nextList: 'l',
  nextColumn: 'Control+Alt+Right',
  previousColumn: 'Control+Alt+Left',
  nextRow: 'Control+Alt+Down',
  previousRow: 'Control+Alt+Up',
  elementsList: 'Insert+F7',
  listLinks: 'Alt+k',
  listButtons: 'Alt+b',
};

/**
 * Experimental: from JAWS's documentation, partly tried on a VM
 * (docs/usage/client.md#screen-reader-keys). Where JAWS differs from NVDA the key says why.
 */
const JAWS: ScreenReaderKeyTable = {
  readTitle: 'Insert+T',
  stopSpeech: 'Control',
  readFocus: 'Insert+Tab',
  sayAll: 'Insert+Down',
  // No `toggleMode`: `Insert+Space` starts a layered command, and `Insert+Z` turns the virtual
  // cursor off altogether in English JAWS and typed a "z" in German JAWS (recorded, see
  // docs/usage/nvda-and-jaws.md#keys-and-moving). `Escape` leaves forms mode.
  top: 'Control+Home',
  nextHeading: 'h',
  previousHeading: 'Shift+h',
  nextLandmark: 'r',
  previousLandmark: 'Shift+r',
  // No `nextLink`: JAWS has no key for any link, only for an unvisited (`u`) and a visited one.
  nextUnvisitedLink: 'u',
  nextButton: 'b',
  nextField: 'f',
  nextTable: 't',
  nextList: 'l',
  nextColumn: 'Control+Alt+Right',
  previousColumn: 'Control+Alt+Left',
  nextRow: 'Control+Alt+Down',
  previousRow: 'Control+Alt+Up',
  // No elements list of NVDA's kind: `Insert+F7` lists links only, buttons have a list of their own.
};

export const SCREEN_READER_KEYS: Readonly<Record<ScreenReaderName, ScreenReaderKeyTable>> = {
  nvda: NVDA,
  jaws: JAWS,
};

/** The environment variable that names the screen reader the Playwright fixture defaults to. */
export const SCREEN_READER_ENV = 'SR_SPEECH_SCREEN_READER';

/** The heading levels the number keys reach. */
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * What a test presses to ask the screen reader for something: each command is a key chord for
 * `recordKeys`, `walkTo` and the like. A command the screen reader has no key for throws
 * {@link ScreenReaderKeyError} when read; ask `supports` first to skip a test instead.
 */
export type ScreenReaderKeys = { readonly [C in ScreenReaderCommand]: string } & {
  readonly name: ScreenReaderName;
  supports(command: ScreenReaderCommand): boolean;
  /** The key for the next heading of one level (the number keys, in NVDA and JAWS alike). */
  nextHeadingAt(level: HeadingLevel): string;
};

/**
 * `value` as a screen reader name, `'nvda'` if it is unset or empty. Throws
 * {@link ClientConfigError} for any other: a typo would otherwise send another screen reader's keys.
 */
export function checkScreenReaderName(value: string | undefined): ScreenReaderName {
  const name = value?.trim() ?? '';
  if (name === '') return 'nvda';
  if (isScreenReaderName(name)) return name;
  throw new ClientConfigError(
    `the screen reader must be one of ${SCREEN_READERS.join(', ')}, got ${JSON.stringify(name.slice(0, 40))}`,
  );
}

export function keysFor(name: ScreenReaderName): ScreenReaderKeys {
  const table = SCREEN_READER_KEYS[name];
  const keys = {
    name,
    supports: (command: ScreenReaderCommand) => table[command] !== undefined,
    nextHeadingAt: (level: HeadingLevel) => String(level),
  } as ScreenReaderKeys;
  for (const command of SCREEN_READER_COMMANDS) {
    Object.defineProperty(keys, command, {
      enumerable: true,
      get: () => {
        const chord = table[command];
        if (chord === undefined) throw new ScreenReaderKeyError(name, command);
        return chord;
      },
    });
  }
  return keys;
}
