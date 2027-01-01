/**
 * The `normalize` rule of the HTTP API (docs/usage/http-api.md). The bridge applies it in
 * `GET /speech/wait`, the client in its own waits, so both must use this one copy: it belongs to
 * the contract, not to either side.
 */

/** Lower case in Unicode NFC, whitespace runs collapsed to one space, trimmed. */
export function normalizeText(text: string): string {
  return text.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** Tests whether one text matches. */
export type TextTest = (text: string) => boolean;

/**
 * Test for a substring or a regular expression. Substrings compare in NFC even in case-sensitive
 * waits. With `normalize`, the text and any substring go through {@link normalizeText} and a
 * regular expression gets the `i` flag. `g` / `y` are dropped, so the test keeps no state between
 * texts. Returns `undefined` for an empty substring after preparation.
 */
export function createTextTest(match: string | RegExp, normalize: boolean): TextTest | undefined {
  if (match instanceof RegExp) {
    let flags = match.flags.replace(/[gy]/g, '');
    if (normalize && !flags.includes('i')) flags += 'i';
    const pattern = new RegExp(match.source, flags);
    return (text) => pattern.test(normalize ? normalizeText(text) : text);
  }

  const prepare = normalize ? normalizeText : (text: string) => text.normalize('NFC');
  const needle = prepare(match);
  if (needle === '') return undefined;
  return (text) => prepare(text).includes(needle);
}
