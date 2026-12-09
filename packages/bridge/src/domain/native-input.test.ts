import { describe, expect, it } from 'vitest';
import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { AppError } from './errors.js';
import {
  BROWSER_TARGETS,
  clickInput,
  findTargetWindow,
  keySequence,
  parseTarget,
} from './native-input.js';

const windows = [
  { pid: 1, title: 'Other' },
  { pid: 2, title: '' },
  { pid: 3, title: 'Cart - Chromium' },
  { pid: 2, title: 'Checkout - Chromium' },
];
const tree = new Set([2, 3]);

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
    expect(parseTarget('target', 'mcp')).toBe(BROWSER_TARGETS.mcp);
    expect(parseTarget('target', 'playwright').service).toBe('playwright');
  });

  it.each(['', 'chrome', 'toString', '__proto__'])('refuses %j', (value) => {
    expect(invalid(() => parseTarget('target', value)).details).toMatchObject({
      field: 'target',
    });
  });
});
