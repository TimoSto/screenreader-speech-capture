/**
 * The keys robotjs can't send: Windows tells them apart from their twins on the main keyboard
 * only by the extended-key flag, which robotjs doesn't set for them (it has no numpad Enter at
 * all, and its numpad Divide arrives as the main `/`).
 */
export const EXTENDED_KEYS = ['numpadenter', 'numpaddivide'] as const;
export type ExtendedKey = (typeof EXTENDED_KEYS)[number];

export const isExtendedKey = (key: string): key is ExtendedKey =>
  (EXTENDED_KEYS as readonly string[]).includes(key);

/** Sends the {@link EXTENDED_KEYS}. `win32-extended-keyboard.ts` does, with koffi. */
export interface ExtendedKeyboard {
  keyDown(key: ExtendedKey): void;
  keyUp(key: ExtendedKey): void;
}
