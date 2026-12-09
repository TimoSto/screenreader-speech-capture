import { describe, expect, it } from 'vitest';
import { durationArg, optionalDuration } from './duration-arg.js';
import { UsageError, type Values } from './options.js';

const values = (v: Partial<Values>) =>
  ({ json: false, help: false, version: false, ...v }) as Values;

describe('durationArg', () => {
  it.each([
    ['0', 0],
    ['500', 500],
    ['500ms', 500],
    ['30s', 30_000],
    ['10m', 600_000],
    ['2h', 7_200_000],
    ['0s', 0],
    // Beyond a Node timer: the clock waits in steps.
    ['3000000000', 3_000_000_000],
  ])('reads %j as %d ms', (raw, ms) => {
    expect(durationArg(raw, 0, 'timeout')).toBe(ms);
  });

  it.each(['10x', '10S', '1.5s', '1m30s', ' 10s', '10 s', 's', '', '-1', '1e3', '9007199254740h'])(
    'rejects %j',
    (raw) => {
      expect(() => durationArg(raw, 0, 'timeout')).toThrow(
        new UsageError(
          `--timeout must be a time >= 0ms (500ms, 30s, 10m, 1h; a bare number is ms), got "${raw}".`,
        ),
      );
    },
  );

  it('rejects a time below min in any unit', () => {
    expect(() => durationArg('0s', 1, 'quiet-for')).toThrow('--quiet-for must be a time >= 1ms');
    expect(durationArg('1ms', 1, 'quiet-for')).toBe(1);
  });
});

describe('optionalDuration', () => {
  it('is undefined when the option is missing', () => {
    expect(optionalDuration(values({}), 'settle', 0)).toBeUndefined();
  });

  it('parses the option it names', () => {
    expect(optionalDuration(values({ delay: '2s' }), 'delay', 0)).toBe(2000);
  });
});
