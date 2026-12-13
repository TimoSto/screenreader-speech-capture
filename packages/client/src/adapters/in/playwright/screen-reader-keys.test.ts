import { describe, expect, it } from 'vitest';
import { ClientConfigError, ScreenReaderKeyError } from '../../../domain/errors.js';
import { parseKeyChord } from '@screenreader-speech-capture/shared/rules';
import {
  isScreenReaderName,
  SCREEN_READER_COMMANDS,
  SCREEN_READER_KEYS,
  SCREEN_READERS,
  checkScreenReaderName,
  keysFor,
} from './screen-reader-keys.js';

/** The commands a screen reader has no key for, so a gap is a choice written down here. */
const UNSUPPORTED = {
  nvda: [],
  jaws: ['toggleMode', 'nextLink', 'elementsList', 'listLinks', 'listButtons'],
} as const;

describe('SCREEN_READER_KEYS', () => {
  describe.each(SCREEN_READERS)('%s', (name) => {
    const table = SCREEN_READER_KEYS[name];

    it.each(Object.entries(table))('%s is a key chord the bridge accepts', (_command, chord) => {
      expect(parseKeyChord(chord).ok).toBe(true);
    });

    it('has a key for every command except the listed ones', () => {
      const missing = SCREEN_READER_COMMANDS.filter((command) => table[command] === undefined);
      expect(missing).toEqual(UNSUPPORTED[name]);
    });

    it('has no key that is not a command', () => {
      expect(
        Object.keys(table).filter((key) => !SCREEN_READER_COMMANDS.some((c) => c === key)),
      ).toEqual([]);
    });
  });

  it('has no mode toggle for JAWS: Insert+Space starts a layered command, Insert+Z is no toggle', () => {
    expect(SCREEN_READER_KEYS.jaws.toggleMode).toBeUndefined();
    expect(keysFor('jaws').supports('toggleMode')).toBe(false);
    expect(() => keysFor('jaws').toggleMode).toThrow(ScreenReaderKeyError);
  });
});

describe('isScreenReaderName', () => {
  it('knows the names, in lower case', () => {
    expect(isScreenReaderName('nvda')).toBe(true);
    expect(isScreenReaderName('jaws')).toBe(true);
    expect(isScreenReaderName('NVDA')).toBe(false);
    expect(isScreenReaderName(undefined)).toBe(false);
  });
});

describe('checkScreenReaderName', () => {
  it('defaults to NVDA when unset or empty', () => {
    expect(checkScreenReaderName(undefined)).toBe('nvda');
    expect(checkScreenReaderName('  ')).toBe('nvda');
  });

  it('takes a name, trimmed', () => {
    expect(checkScreenReaderName('jaws')).toBe('jaws');
    expect(checkScreenReaderName(' nvda ')).toBe('nvda');
  });

  it('refuses another name, listing the known ones', () => {
    expect(() => checkScreenReaderName('voiceover')).toThrow(ClientConfigError);
    expect(() => checkScreenReaderName('voiceover')).toThrow(/nvda, jaws.*"voiceover"/);
  });
});

describe('keysFor', () => {
  it("gives the screen reader's keys", () => {
    expect(keysFor('nvda').nextLandmark).toBe('d');
    expect(keysFor('jaws').nextLandmark).toBe('r');
    expect(keysFor('jaws').name).toBe('jaws');
  });

  it('gives the number key of a heading level', () => {
    expect(keysFor('nvda').nextHeadingAt(2)).toBe('2');
  });

  it('throws for a key the screen reader has none for, and says so beforehand', () => {
    const jaws = keysFor('jaws');
    expect(jaws.supports('nextLink')).toBe(false);
    expect(jaws.supports('nextUnvisitedLink')).toBe(true);
    expect(() => jaws.nextLink).toThrow(ScreenReaderKeyError);
    expect(() => jaws.nextLink).toThrow(/JAWS has no key for nextLink/);
    expect(keysFor('nvda').supports('nextLink')).toBe(true);
  });
});
