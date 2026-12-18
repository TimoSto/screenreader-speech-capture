import { describe, expect, it, vi } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { loadExtendedKeyboard, loadWin32 } from './load-win32.js';

/** As much of koffi as binding needs; nothing is called. */
const koffi = {
  load: () => ({ func: () => () => 0 }),
  proto: () => undefined,
  struct: () => undefined,
  array: () => undefined,
  sizeof: () => 0,
  offsetof: () => 0,
};
const windows = {
  platform: 'win32',
  importKoffi: () => Promise.resolve({ default: koffi }),
} as const;
const missing = {
  platform: 'win32',
  importKoffi: () => Promise.reject(new Error('not installed')),
} as const;
const reason = 'koffi could not be loaded (not installed)';

describe('loadWin32', () => {
  it('binds the calls on Windows', async () => {
    const logger = new MemoryLogger();
    expect(await loadWin32(logger, windows)).toMatchObject({ ok: true });
    expect(logger.lines).toEqual(['info bringing windows to the front is available (koffi)']);
  });

  it('does not load koffi elsewhere, and is no warning there', async () => {
    const logger = new MemoryLogger();
    const importKoffi = vi.fn(windows.importKoffi);
    expect(await loadWin32(logger, { platform: 'linux', importKoffi })).toEqual({
      ok: false,
      reason: 'only on Windows',
    });
    expect(importKoffi).not.toHaveBeenCalled();
    expect(logger.lines).toEqual(['debug bringing windows to the front is off: only on Windows']);
  });

  it('says why when koffi cannot be loaded', async () => {
    const logger = new MemoryLogger();
    expect(await loadWin32(logger, missing)).toEqual({ ok: false, reason });
    expect(logger.lines).toEqual([`warn bringing windows to the front is off: ${reason}`]);
  });

  it('says why when the calls cannot be bound', async () => {
    const logger = new MemoryLogger();
    const load = () => {
      throw new Error('no user32.dll');
    };
    const importKoffi = () => Promise.resolve({ default: { ...koffi, load } });
    expect(await loadWin32(logger, { platform: 'win32', importKoffi })).toEqual({
      ok: false,
      reason: 'koffi was loaded but could not be used (no user32.dll)',
    });
  });
});

describe('loadExtendedKeyboard', () => {
  it('binds the keys on Windows', async () => {
    const logger = new MemoryLogger();
    expect(await loadExtendedKeyboard(logger, windows)).toBeDefined();
    expect(logger.lines).toEqual([]);
  });

  it('is missing elsewhere without a word: the robotjs line says what works', async () => {
    const logger = new MemoryLogger();
    expect(await loadExtendedKeyboard(logger, { ...windows, platform: 'linux' })).toBeUndefined();
    expect(logger.lines).toEqual([]);
  });

  it('names the keys that are off when koffi cannot be loaded', async () => {
    const logger = new MemoryLogger();
    expect(await loadExtendedKeyboard(logger, missing)).toBeUndefined();
    expect(logger.lines).toEqual([`warn the keys numpadenter and numpaddivide are off: ${reason}`]);
  });
});
