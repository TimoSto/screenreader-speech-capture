import { describe, expect, it } from 'vitest';
import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { AppError } from './errors.js';
import {
  BROWSER_TARGETS,
  checkTarget,
  clickInput,
  findTargetWindow,
  isWindowOfTarget,
  keySequence,
  parseTarget,
  type TargetFacts,
} from './native-input.js';

const windows = [
  { pid: 1, title: 'Other' },
  { pid: 2, title: '' },
  { pid: 3, title: 'Cart - Chromium' },
  { pid: 2, title: 'Checkout - Chromium' },
];
const tree = new Set([2, 3]);

describe('isWindowOfTarget', () => {
  it('is whether the window belongs to a process of the tree', () => {
    expect(isWindowOfTarget({ pid: 3 }, tree)).toBe(true);
    expect(isWindowOfTarget({ pid: 1 }, tree)).toBe(false);
  });
});

describe('checkTarget', () => {
  const front = { pid: 3, title: 'Cart - Chromium' };

  it('allows the window in front when it is of the target tree', () => {
    expect(checkTarget('playwright', { state: 'in-front', window: front, tree })).toEqual({
      ok: true,
      window: front,
    });
  });

  it.each<[string, TargetFacts, RegExp, unknown]>([
    ['the service is not running', { state: 'not-running' }, /is not running/, undefined],
    [
      'windows cannot be read',
      { state: 'no-window-system' },
      /cannot read windows here/,
      undefined,
    ],
    ['no window is in front', { state: 'none-in-front' }, /no window is in front/, null],
    [
      'reading failed',
      { state: 'unreadable', reason: 'boom' },
      /could not be checked \(boom\)/,
      undefined,
    ],
    [
      'the window is of another process',
      { state: 'in-front', window: { pid: 1, title: 'Other' }, tree },
      /"Other", pid 1\) does not belong to the browser of/,
      { pid: 1, title: 'Other' },
    ],
  ])('refuses when %s', (_what, facts, reason, window) => {
    const verdict = checkTarget('playwright', facts);
    expect(verdict.ok).toBe(false);
    expect('reason' in verdict ? verdict.reason : '').toMatch(reason);
    expect('window' in verdict ? verdict.window : undefined).toEqual(window);
  });
});

describe('findTargetWindow', () => {
  it('takes the front-most window of the tree that has a title', () => {
    expect(findTargetWindow(windows, tree)?.title).toBe('Cart - Chromium');
  });

  it('takes the front-most one whose title contains the given one', () => {
    expect(findTargetWindow(windows, tree, 'Checkout')?.title).toBe('Checkout - Chromium');
    expect(findTargetWindow(windows, tree, 'Other')).toBeUndefined();
  });
});

const { coordinate, maxKeys } = API_LIMITS.input;

/** The `AppError` a check throws, with the field it names. */
function invalid(run: () => unknown) {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error('did not throw');
}

describe('clickInput', () => {
  it('accepts integer coordinates up to the limit and names the marker label', () => {
    expect(clickInput(-coordinate, coordinate, 'right')).toEqual({
      x: -coordinate,
      y: coordinate,
      button: 'right',
      label: `click: right ${-coordinate},${coordinate}`,
    });
  });

  it.each([
    ['x', () => clickInput(coordinate + 1, 0, 'left')],
    ['y', () => clickInput(0, -coordinate - 1, 'left')],
    ['x', () => clickInput(1.5, 0, 'left')],
    ['y', () => clickInput(0, Number.NaN, 'left')],
    ['button', () => clickInput(0, 0, 'back')],
  ])('refuses an invalid %s', (field, run) => {
    expect(invalid(run).details).toMatchObject({ field });
  });
});

describe('keySequence', () => {
  it('takes one chord or a sequence and builds the label and text', () => {
    expect(keySequence('Tab').chords).toHaveLength(1);
    const sequence = keySequence(['Ctrl + A', 'Tab']);
    expect(sequence.chords).toHaveLength(2);
    // Spaces inside a chord go, a space separates chords.
    expect(sequence.label).toBe('keys: Ctrl+A Tab');
    expect(sequence.text).toBe('keys Ctrl + A Tab');
  });

  it('refuses no chords and more than the limit', () => {
    expect(invalid(() => keySequence([])).details).toMatchObject({ field: 'keys' });
    const tooMany = Array.from({ length: maxKeys + 1 }, () => 'Tab');
    expect(invalid(() => keySequence(tooMany)).details).toMatchObject({ field: 'keys' });
    expect(keySequence(tooMany.slice(1)).chords).toHaveLength(maxKeys);
  });

  it('refuses a chord that does not parse', () => {
    expect(() => keySequence('Nope+Tab')).toThrow(AppError);
  });
});

describe('parseTarget', () => {
  it('maps a target to the service holding its browser', () => {
    expect(parseTarget('target', 'playwright')).toBe(BROWSER_TARGETS.playwright);
    expect(parseTarget('target', 'playwright').service).toBe('playwright');
  });

  it.each(['', 'chrome', 'toString', '__proto__'])('refuses %j', (value) => {
    expect(invalid(() => parseTarget('target', value)).details).toMatchObject({
      field: 'target',
    });
  });
});
