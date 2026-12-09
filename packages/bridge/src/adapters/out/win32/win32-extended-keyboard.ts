import type * as Koffi from 'koffi';
import type { ExtendedKey, ExtendedKeyboard } from '../../common/input/extended-keyboard.js';

const KEYEVENTF_EXTENDEDKEY = 0x1;
const KEYEVENTF_KEYUP = 0x2;

/** Virtual-key code and scan code: those of Enter and `/`, told apart by the extended flag. */
const KEY_CODES: Readonly<Record<ExtendedKey, { vk: number; scan: number }>> = {
  numpadenter: { vk: 0x0d, scan: 0x1c },
  numpaddivide: { vk: 0x6f, scan: 0x35 },
};

/**
 * The numpad keys robotjs can't send, as `keybd_event` calls bound with koffi (Windows only).
 * The unit tests cover it with a fake koffi; the keys themselves are checked on the Windows VM.
 */
export function bindExtendedKeyboard(koffi: Pick<typeof Koffi, 'load'>): ExtendedKeyboard {
  const keybdEvent = koffi
    .load('user32.dll')
    .func(
      'void __stdcall keybd_event(uint8_t bVk, uint8_t bScan, uint32_t dwFlags, uintptr_t dwExtraInfo)',
    );
  const send = (key: ExtendedKey, flags: number) => {
    const { vk, scan } = KEY_CODES[key];
    keybdEvent(vk, scan, KEYEVENTF_EXTENDEDKEY | flags, 0);
  };
  return {
    keyDown: (key) => send(key, 0),
    keyUp: (key) => send(key, KEYEVENTF_KEYUP),
  };
}
