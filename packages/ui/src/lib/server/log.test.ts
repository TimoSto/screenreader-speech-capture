import { afterEach, describe, expect, it, vi } from 'vitest';
import { UI_LOGGER_KEY as KEY } from '@screenreader-speech-capture/shared';
import { serverLog, warnSparingly } from './log.js';

const global = globalThis as Record<symbol, unknown>;

afterEach(() => {
  delete global[KEY];
  vi.restoreAllMocks();
});

describe('warnSparingly', () => {
  it('repeats a message only after a minute, and another one at once', () => {
    vi.useFakeTimers();
    const warn = vi.fn();
    global[KEY] = { error: vi.fn(), warn };
    warnSparingly('a');
    warnSparingly('a');
    warnSparingly('b');
    expect(warn.mock.calls).toEqual([['a'], ['b']]);
    vi.advanceTimersByTime(60_000);
    warnSparingly('a');
    expect(warn).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

describe('serverLog', () => {
  it('writes to the logger the bridge put on globalThis', () => {
    const error = vi.fn();
    global[KEY] = { error, warn: vi.fn() };
    serverLog().error('broken');
    expect(error).toHaveBeenCalledWith('broken');
  });

  it('falls back to the console without a bridge (pnpm dev:ui)', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    global[KEY] = { not: 'a logger' };
    serverLog().error('broken');
    expect(error).toHaveBeenCalledWith('[web-ui] broken');
  });
});
