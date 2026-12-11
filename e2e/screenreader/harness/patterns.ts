// Patterns of this UI's speech that the client's `{ words: … }` can't express, as regular
// expressions. Prefer `{ words }` wherever it fits: its failure message reads like the text.

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * `text` as the screen reader says it, as a regular expression source: its words with any
 * whitespace between them, and not part of a longer word ("Listen" isn't in "Listening",
 * "register" not in "engine-register"). The rule of `{ words }`, for patterns built around it.
 */
export const spokenSource = (text: string): string =>
  `(?<![\\w-])${text.trim().split(/\s+/).map(escapeRegExp).join('\\s+')}(?![\\w-])`;

/**
 * `text` and a session's id. NVDA says "#" as "number" (recorded on the VM): "explore test #7" is
 * "explore test  number 7".
 */
export const numbered = (text: string, id: number): RegExp =>
  new RegExp(`${spokenSource(text)}\\s+(?:#|number\\s+)${id}\\b`, 'i');
