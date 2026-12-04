import { describe, expect, it } from 'vitest';
import { duration, finiteDuration } from './duration.js';

describe('duration', () => {
  it.each([0, 0.5, 5000, 3_000_000_000, Infinity])('accepts %s', (ms) => {
    expect(duration('timeout', ms)).toBe(ms);
  });

  it.each([-1, -Infinity, NaN, '5' as unknown as number])('refuses %s and names it', (ms) => {
    expect(() => duration('quietFor', ms)).toThrow(RangeError);
    expect(() => duration('quietFor', ms)).toThrow(/^quietFor must be/);
  });
});

describe('finiteDuration', () => {
  it.each([0, 0.5, 5000])('accepts %s', (ms) => {
    expect(finiteDuration('timeout', ms)).toBe(ms);
  });

  it.each([-1, NaN])('refuses %s like duration', (ms) => {
    expect(() => finiteDuration('settle', ms)).toThrow(/^settle must be/);
  });

  it('refuses Infinity', () => {
    expect(() => finiteDuration('timeout', Infinity)).toThrow(RangeError);
    expect(() => finiteDuration('timeout', Infinity)).toThrow(/^timeout can't be Infinity/);
  });
});
