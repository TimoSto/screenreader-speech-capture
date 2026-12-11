import { describe, expect, it } from 'vitest';
import { CAPTURE_DEFAULTS } from './capture-defaults.js';
import { SpeechTimeoutError, TRUNCATED_HINT } from './errors.js';
import {
  resolveRecordTiming,
  resolveSilenceTiming,
  silenceVerdict,
  SilenceWindow,
  type SettledSilence,
  type SilenceTiming,
} from './silence-window.js';
import type { SpeechEntry } from './speech-entry.js';

const { quietFor, firstWithin, timeout } = CAPTURE_DEFAULTS;

describe('resolveSilenceTiming', () => {
  it.each([
    { options: {}, expected: { quietFor, firstWithin: undefined, timeout } },
    {
      options: { since: 5 },
      expected: { quietFor, firstWithin, timeout: Math.max(timeout, firstWithin + quietFor) },
    },
    {
      options: { since: 5, firstWithin: 20_000 },
      expected: { quietFor, firstWithin: 20_000, timeout: 20_000 + quietFor },
    },
    {
      options: { since: 5, quietFor: 9_000 },
      expected: { quietFor: 9_000, firstWithin, timeout: firstWithin + 9_000 },
    },
    {
      options: { firstWithin: 3_000 },
      expected: { quietFor, firstWithin: 3_000, timeout: Math.max(timeout, 3_000 + quietFor) },
    },
    {
      options: { since: 5, timeout: 1_000 },
      expected: { quietFor, firstWithin, timeout: 1_000 },
    },
    {
      options: { since: 5, firstWithin: Infinity },
      expected: { quietFor, firstWithin: Infinity, timeout: Infinity },
    },
  ])('$options → $expected', ({ options, expected }) => {
    expect(resolveSilenceTiming(options)).toEqual(expected);
  });

  it.each([
    { options: { quietFor: NaN, firstWithin: -1, timeout: -1 }, name: 'quietFor' },
    { options: { firstWithin: -1, timeout: -1 }, name: 'firstWithin' },
    { options: { since: 5, timeout: NaN }, name: 'timeout' },
  ])('checks quietFor, firstWithin, timeout in that order: $name', ({ options, name }) => {
    expect(() => resolveSilenceTiming(options)).toThrow(new RegExp(`^${name} must be`));
  });
});

describe('resolveRecordTiming', () => {
  it.each([
    { options: {}, expected: { quietFor, firstWithin, timeout } },
    { options: { firstWithin: 20_000 }, expected: { quietFor, firstWithin: 20_000, timeout } },
    {
      options: { quietFor: 1, timeout: 2, firstWithin: 3 },
      expected: { quietFor: 1, firstWithin: 3, timeout: 2 },
    },
  ])('$options → $expected', ({ options, expected }) => {
    expect(resolveRecordTiming(options)).toEqual(expected);
  });

  it.each([
    { options: { quietFor: -1, timeout: NaN, firstWithin: NaN }, name: 'quietFor' },
    { options: { timeout: NaN, firstWithin: NaN }, name: 'timeout' },
    { options: { firstWithin: NaN }, name: 'firstWithin' },
  ])('checks quietFor, timeout, firstWithin in that order: $name', ({ options, name }) => {
    expect(() => resolveRecordTiming(options)).toThrow(new RegExp(`^${name} must be`));
  });
});

describe('SilenceWindow', () => {
  const timing: SilenceTiming = { quietFor: 300, firstWithin: 500, timeout: 1000 };
  const fromCall: SilenceTiming = { ...timing, firstWithin: undefined };

  it('waits firstWithin for the first speech; none at all is silent', () => {
    const window = new SilenceWindow(100, timing);
    expect(window.deadline()).toBe(600);
    expect(window.result()).toEqual({ silent: true, spoken: false });
  });

  it('without firstWithin, counts the silence from the start', () => {
    const window = new SilenceWindow(100, fromCall);
    expect(window.deadline()).toBe(400);
    expect(window.result()).toEqual({ silent: true, spoken: false });
  });

  it('without firstWithin, is not silent if quietFor is longer than the timeout', () => {
    const window = new SilenceWindow(0, { ...fromCall, quietFor: 2000 });
    expect(window.deadline()).toBe(1000);
    expect(window.result()).toEqual({ silent: false, spoken: false });
  });

  it('is silent quietFor after the last speech, up to the timeout', () => {
    const window = new SilenceWindow(0, timing);
    window.onSpeech(200);
    expect(window.deadline()).toBe(500);
    window.onSpeech(700);
    expect(window.deadline()).toBe(1000);
    expect(window.result()).toEqual({ silent: true, spoken: true });
  });

  it('is not silent when the quiet would end after the timeout', () => {
    const window = new SilenceWindow(0, fromCall);
    window.onSpeech(701);
    expect(window.deadline()).toBe(1000);
    expect(window.result()).toEqual({ silent: false, spoken: true });
  });

  it('never waits past the timeout for the first speech', () => {
    expect(new SilenceWindow(0, { ...timing, firstWithin: 5000 }).deadline()).toBe(1000);
  });

  it('ends at the timeout', () => {
    const window = new SilenceWindow(0, timing);
    expect(window.ended(999)).toBe(false);
    expect(window.ended(1000)).toBe(true);
  });

  it('never ends without a timeout, and still has a deadline', () => {
    const window = new SilenceWindow(0, { ...timing, timeout: Infinity });
    window.onSpeech(1e9);
    expect(window.ended(Number.MAX_SAFE_INTEGER)).toBe(false);
    expect(window.deadline()).toBe(1e9 + 300);
    expect(window.result().silent).toBe(true);
  });
});

describe('silenceVerdict', () => {
  const seen: SpeechEntry[] = [
    {
      seq: 8,
      kind: 'speech',
      text: 'Hello',
      receivedAt: '2026-12-07T10:00:00.000Z',
      source: 'tcp',
      voice: null,
      connectionId: 1,
      sessionId: null,
      level: 'info',
    },
  ];
  const fromCall: SilenceTiming = { quietFor: 500, firstWithin: undefined, timeout: 10_000 };
  const withFirst: SilenceTiming = { quietFor: 500, firstWithin: 2000, timeout: 10_000 };
  const notSilent = `Speech did not pause for 500 ms within 10000 ms`;

  const row = (
    timing: SilenceTiming,
    settled: Partial<SettledSilence>,
    { sinceGiven = false, restarted = false } = {},
  ) =>
    silenceVerdict({
      timing,
      from: 7,
      sinceGiven,
      restarted,
      settled: { silent: true, spoken: false, truncated: false, seen: [], ...settled },
    });

  it.each([
    { name: 'silent', verdict: row(fromCall, { spoken: true }) },
    { name: 'silent, nothing said, no firstWithin', verdict: row(fromCall, {}) },
    {
      name: 'silent, truncated without since (only a gap of a scoped clear)',
      verdict: row(fromCall, { spoken: true, truncated: true }),
    },
    {
      name: 'silent after speech with firstWithin',
      verdict: row(withFirst, { spoken: true }, { sinceGiven: true }),
    },
  ])('$name', ({ verdict }) => {
    expect(verdict).toEqual({ status: 'silent' });
  });

  it.each([
    { name: 'nothing said in firstWithin', verdict: row(withFirst, {}, { sinceGiven: true }) },
    {
      name: 'firstWithin without since, truncated is no gap',
      verdict: row(withFirst, { truncated: true }),
    },
    {
      name: 'timeout as long as firstWithin',
      verdict: row({ ...withFirst, timeout: 2000 }, {}, { sinceGiven: true }),
    },
  ])('no-speech: $name', ({ verdict }) => {
    expect(verdict).toEqual({ status: 'no-speech' });
  });

  it.each([
    {
      name: 'not silent',
      verdict: row(fromCall, { silent: false, spoken: true, seen }),
      reason: notSilent,
      entries: seen,
      truncated: false,
    },
    {
      name: 'not silent, truncated without since',
      verdict: row(fromCall, { silent: false, spoken: true, truncated: true, seen }),
      reason: notSilent,
      entries: seen,
      truncated: false,
    },
    {
      name: 'not silent, truncated after the given since',
      verdict: row(
        withFirst,
        { silent: false, spoken: true, truncated: true, seen },
        { sinceGiven: true },
      ),
      reason: `${notSilent}; ${TRUNCATED_HINT}`,
      entries: seen,
      truncated: true,
    },
    {
      name: 'not silent, restarted',
      verdict: row(
        fromCall,
        { silent: false, spoken: true, truncated: true, seen },
        { restarted: true },
      ),
      reason: `${notSilent}; ${TRUNCATED_HINT}`,
      entries: seen,
      truncated: true,
    },
    {
      name: 'silent, but the bridge restarted',
      verdict: row(
        withFirst,
        { spoken: true, truncated: true, seen },
        { sinceGiven: true, restarted: true },
      ),
      reason: `Can't tell what was said since seq 7: the bridge restarted`,
      entries: seen,
      truncated: true,
    },
    {
      name: 'nothing said, but speech after since was dropped',
      verdict: row(withFirst, { truncated: true }, { sinceGiven: true }),
      reason: `No speech left to see within 10000 ms; ${TRUNCATED_HINT}`,
      entries: [],
      truncated: true,
    },
    {
      name: 'nothing said, timeout shorter than firstWithin',
      verdict: row({ ...withFirst, timeout: 1000 }, {}, { sinceGiven: true }),
      reason: 'No speech seen within 1000 ms, less than the 2000 ms the first speech may take',
      entries: [],
      truncated: false,
    },
  ])('fails: $name', ({ verdict, reason, entries, truncated }) => {
    expect(verdict.status).toBe('failed');
    const { error } = verdict as { error: SpeechTimeoutError };
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect(error.reason).toBe(reason);
    expect(error.entries).toEqual(entries);
    expect(error.truncated).toBe(truncated);
  });
});
