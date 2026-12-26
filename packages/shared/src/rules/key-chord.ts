/**
 * The key names of `POST /input/keys` (docs/usage/native-input.md#key-names). The bridge parses
 * chords with this rule, and the CLI checks them before sending and lists the names in `--help`,
 * so both use this one copy. Like `text-match.ts`, it belongs to the contract, not to either side.
 */

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const FUNCTION_KEYS = [
  'f1',
  'f2',
  'f3',
  'f4',
  'f5',
  'f6',
  'f7',
  'f8',
  'f9',
  'f10',
  'f11',
  'f12',
] as const;

type Letter =
  | 'a'
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'f'
  | 'g'
  | 'h'
  | 'i'
  | 'j'
  | 'k'
  | 'l'
  | 'm'
  | 'n'
  | 'o'
  | 'p'
  | 'q'
  | 'r'
  | 's'
  | 't'
  | 'u'
  | 'v'
  | 'w'
  | 'x'
  | 'y'
  | 'z';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('') as Letter[];

/** Keys that can be held down while another key is pressed. `Insert` and `CapsLock` are the screen reader keys. */
export const MODIFIER_KEYS = ['control', 'shift', 'alt', 'win', 'insert', 'capslock'] as const;

/**
 * The keys of the numeric keypad (API 1.30), which NVDA's desktop layout and JAWS use for
 * reading commands. With NumLock off they are those commands, with NumLock on they type.
 */
export const NUMPAD_KEYS = [
  ...DIGITS.map((digit) => `numpad${digit}` as const),
  'numpadplus',
  'numpadminus',
  'numpadmultiply',
  'numpaddivide',
  'numpaddecimal',
  'numpadenter',
] as const;

/** Keys with a name, besides `a`–`z` and `0`–`9`. */
export const NAMED_KEYS = [
  'enter',
  'tab',
  'escape',
  'space',
  'backspace',
  'delete',
  'up',
  'down',
  'left',
  'right',
  'home',
  'end',
  'pageup',
  'pagedown',
  ...FUNCTION_KEYS,
  ...NUMPAD_KEYS,
] as const;

/** Aliases accepted in a chord, by their lower-case spelling. */
export const KEY_ALIASES: Readonly<Record<string, KeyName>> = {
  ctrl: 'control',
  windows: 'win',
  meta: 'win',
  esc: 'escape',
  return: 'enter',
  del: 'delete',
  ins: 'insert',
  pgup: 'pageup',
  pgdn: 'pagedown',
  numpaddelete: 'numpaddecimal',
};

const KEYS: ReadonlySet<string> = new Set([...MODIFIER_KEYS, ...NAMED_KEYS, ...LETTERS, ...DIGITS]);

const isKeyName = (name: string): name is KeyName => KEYS.has(name);

const MODIFIER_SET: ReadonlySet<string> = new Set(MODIFIER_KEYS);

/** Whether the key can be held down in a chord. */
export const isModifierKey = (name: string): boolean => MODIFIER_SET.has(name);

/** A key by its canonical lower-case name: `a`–`z`, `0`–`9` or one of the lists above. */
export type KeyName =
  (typeof MODIFIER_KEYS)[number] | (typeof NAMED_KEYS)[number] | Letter | (typeof DIGITS)[number];

/** One chord: the modifiers held down while `key` is pressed, for example `Insert+T`. */
export interface KeyChord {
  readonly modifiers: readonly KeyName[];
  readonly key: KeyName;
}

/** A parsed chord, or why it is invalid (callers report that in their own way). */
export type KeyChordResult = { ok: true; chord: KeyChord } | { ok: false; message: string };

/**
 * Parses `Insert+T` or `Control+Shift+Home`: modifiers and one last key, joined with `+`, names
 * case-insensitive. Only modifiers may come before the last key, and none twice. A lone modifier
 * (`Insert`) is a chord of that key.
 */
export function parseKeyChord(chord: string): KeyChordResult {
  const names: KeyName[] = [];
  for (const part of chord.split('+')) {
    const lower = part.trim().toLowerCase();
    const name = KEY_ALIASES[lower] ?? lower;
    if (!isKeyName(name))
      return { ok: false, message: `unknown key "${part.trim()}" in "${chord}"` };
    names.push(name);
  }
  const key = names.pop()!;
  if (new Set(names).size !== names.length || names.includes(key)) {
    return { ok: false, message: `"${chord}" repeats a key` };
  }
  const notModifier = names.find((name) => !isModifierKey(name));
  if (notModifier !== undefined) {
    return { ok: false, message: `"${notModifier}" in "${chord}" is not a modifier` };
  }
  return { ok: true, chord: { modifiers: names, key } };
}
