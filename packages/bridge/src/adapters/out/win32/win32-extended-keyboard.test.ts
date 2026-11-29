import { describe, expect, it } from 'vitest';
import { bindExtendedKeyboard } from './win32-extended-keyboard.js';

function setup() {
  const calls: unknown[][] = [];
  const bound: string[] = [];
  const koffi = {
    load: (library: string) => ({
      func: (prototype: string) => {
        bound.push(`${library}: ${prototype}`);
        return (...args: unknown[]) => void calls.push(args);
      },
    }),
  };
  const keyboard = bindExtendedKeyboard(
    koffi as unknown as Parameters<typeof bindExtendedKeyboard>[0],
  );
  return { keyboard, calls, bound };
}

describe('bindExtendedKeyboard', () => {
  it('binds keybd_event', () => {
    expect(setup().bound).toEqual([
      expect.stringMatching(/^user32\.dll: void __stdcall keybd_event\(/),
    ]);
  });

  it('sends numpad Enter as Enter with the extended flag', () => {
    const { keyboard, calls } = setup();
    keyboard.keyDown('numpadenter');
    keyboard.keyUp('numpadenter');
    // Virtual key, scan code, KEYEVENTF_EXTENDEDKEY (1), plus KEYEVENTF_KEYUP (2).
    expect(calls).toEqual([
      [0x0d, 0x1c, 1, 0],
      [0x0d, 0x1c, 3, 0],
    ]);
  });

  it('sends numpad Divide with the extended flag', () => {
    const { keyboard, calls } = setup();
    keyboard.keyDown('numpaddivide');
    keyboard.keyUp('numpaddivide');
    expect(calls).toEqual([
      [0x6f, 0x35, 1, 0],
      [0x6f, 0x35, 3, 0],
    ]);
  });
});
