// Patterns of this UI's speech that the client's `{ words: … }` can't express, as regular
// expressions. Prefer `{ words }` wherever it fits: its failure message reads like the text.

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * `text` as the screen reader says it, as a regular expression source: its words with any
 * whitespace between them, and not part of a longer word ("Listen" isn't in "Listening",
 * "register" not in "engine-register"). The rule of `{ words }`, for patterns built around it.
 */
export const spokenSource = (text: string): string =>
  `(?<![\\w-])${text
    .trim()
    .split(/\s+/)
    // NVDA speaks parentheses and hyphens. JAWS leaves parentheses out and says a space for a
    // hyphen ("windows 1252"): either is the same text. It also reads a number of five or more
    // digits digit by digit ("1 0 0 0 0").
    .map((word) =>
      escapeRegExp(word)
        // JAWS spells the word "id" ("run i D") and says "login" as "log in".
        .replace(/^id$/i, 'i\\s*d')
        .replace(/^login$/i, 'log\\s*in')
        // JAWS leaves out the dashes of an option ("tcp port" for "--tcp-port").
        .replace(/^((?:\\\()?)--/, '$1(?:--)?')
        // JAWS says a number and its unit apart ("2 px").
        .replace(/^(\d+)([a-z]+)/i, '$1\\s*$2')
        .replace(/\\([()])/g, '\\$1?')
        // JAWS may put a space before a colon, a comma or a full stop ("statement : what",
        // "reachable , so"). Only the marks of the text itself: not the colon of a `(?:`.
        .replace(/(?<!\?):|,|\\\./g, '\\s*$&')
        .replace(/(?<!\?:|-)-(?!-)/g, '(?:-|\\s+)')
        .replace(/\d{5,}/g, (number) => number.split('').join('\\s*')),
    )
    .join('\\s+')}(?![\\w-])`;

/**
 * `text` as a pattern for `toSay` and `toSayInOrder`: use it instead of `{ words }` for a text with
 * parentheses, a hyphen or a long number, which not every screen reader speaks as written.
 */
export const spoken = (text: string): RegExp => new RegExp(spokenSource(text), 'i');

/**
 * `text` and a session's id. NVDA says "#" as "number" (recorded on the VM): "explore test #7" is
 * "explore test  number 7". JAWS also says "number", and reads a long id digit by digit: "checkout
 * test number  1 7 9 7 0 1 5 0 5 1 7 0 3", so the digits may have whitespace between them.
 */
export const numbered = (text: string, id: number): RegExp =>
  new RegExp(
    `${spokenSource(text)}\\s+(?:#|number\\s+)${String(id).split('').join('\\s*')}\\b`,
    'i',
  );
