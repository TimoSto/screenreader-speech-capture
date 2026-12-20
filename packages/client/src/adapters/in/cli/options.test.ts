import { describe, expect, it } from 'vitest';
import {
  GLOBAL_OPTIONS,
  OPTIONS,
  UsageError,
  checkOptions,
  choice,
  expectArgs,
  optionalInt,
  scope,
  sinceOption,
  type Values,
} from './options.js';

/** Parsed options; like parseArgs, an option may be present but `undefined`. */
const values = (v: { [K in keyof Values]?: Values[K] | undefined }) =>
  ({ json: false, help: false, version: false, ...v }) as Values;

describe('checkOptions', () => {
  it('accepts global options and the allowed ones', () => {
    expect(() =>
      checkOptions('wait', ['timeout'], values({ url: 'http://x', json: true, timeout: '5' })),
    ).not.toThrow();
  });

  it('rejects an option the command does not take', () => {
    expect(() => checkOptions('clear', [], values({ since: '1' }))).toThrow(
      new UsageError('"clear" does not take --since.'),
    );
  });

  it('ignores options that were not given', () => {
    expect(() => checkOptions('clear', [], values({ since: undefined }))).not.toThrow();
  });
});

describe('optionalInt', () => {
  it('is undefined when the option is missing', () => {
    expect(optionalInt(values({}), 'since', 0)).toBeUndefined();
  });

  it('parses integers >= min', () => {
    expect(optionalInt(values({ since: '0' }), 'since', 0)).toBe(0);
    expect(optionalInt(values({ limit: '25' }), 'limit', 1)).toBe(25);
  });

  it.each(['-1', '1.5', '1e3', 'abc', '', ' 1', '99999999999999999999'])('rejects %j', (raw) => {
    expect(() => optionalInt(values({ since: raw }), 'since', 0)).toThrow(UsageError);
  });

  it('rejects values below min and names the option', () => {
    expect(() => optionalInt(values({ limit: '0' }), 'limit', 1)).toThrow(
      '--limit must be an integer >= 1, got "0".',
    );
  });
});

describe('expectArgs', () => {
  it('returns the arguments when the count matches', () => {
    expect(expectArgs(['a', 'b'], 2, 'x <a> <b>')).toEqual(['a', 'b']);
    expect(expectArgs([], 0, 'x')).toEqual([]);
  });

  it('throws the usage line otherwise', () => {
    expect(() => expectArgs(['a'], 0, 'clear')).toThrow(
      'Usage: screenreader-speech-capture-client clear',
    );
  });
});

describe('sinceOption', () => {
  it('takes a seq, with or without the # the text output prints', () => {
    expect(sinceOption(values({ since: '5' }))).toBe(5);
    expect(sinceOption(values({ since: '#5' }))).toBe(5);
  });

  it('takes the label of a marker', () => {
    expect(sinceOption(values({ since: 'mark: step-2 ' }))).toEqual({ label: 'step-2' });
  });

  it.each(['#', '#x', '#-1', '##5', '# 5'])('rejects %j', (raw) => {
    expect(() => sinceOption(values({ since: raw }))).toThrow(UsageError);
  });
});

describe('scope', () => {
  it('uses --session', () => {
    expect(scope(values({ session: '4' }))).toBe(4);
    expect(scope(values({ session: 'current' }))).toBe('current');
  });

  it('reads the whole buffer with --all', () => {
    expect(scope(values({ all: true }))).toBeUndefined();
  });

  it('rejects --session together with --all', () => {
    expect(() => scope(values({ session: '1', all: true }))).toThrow(
      'Use either --session or --all.',
    );
  });

  it('rejects --session 0', () => {
    expect(() => scope(values({ session: '0' }))).toThrow(UsageError);
  });

  it('defaults to active: the bridge reads the current session, or everything without one', () => {
    expect(scope(values({}))).toBe('active');
  });
});

it('every global option is a known option', () => {
  for (const { option } of GLOBAL_OPTIONS) expect(Object.hasOwn(OPTIONS, option)).toBe(true);
});

describe('choice', () => {
  it.each([
    [['a'], 'a'],
    [['a', 'b'], 'a or b'],
    [['a', 'b', 'c'], 'a, b or c'],
  ])('names the allowed values %j', (allowed, list) => {
    expect(() => choice('target', 'x', allowed)).toThrow(`--target must be ${list}, got "x".`);
  });
});
