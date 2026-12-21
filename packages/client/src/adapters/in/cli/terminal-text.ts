import { stripControlChars } from '@screenreader-speech-capture/shared/rules';

/**
 * `write` without escape sequences and control characters other than tab and line feed. The CLI
 * prints text from the bridge: speech, markers, session names, window titles
 * (docs/usage/client-cli.md#output-format). JSON output is unaffected if it comes from
 * {@link jsonLine}, which leaves nothing to match.
 */
export const terminalSafe =
  (write: (text: string) => void) =>
  (text: string): void =>
    write(stripControlChars(text, { keepLineFeeds: true }));

/**
 * One line of `--json` output. `JSON.stringify` escapes only the controls below U+0020, so the
 * others are escaped here, with the two line separators: the value stays as it was, and
 * {@link terminalSafe} has nothing to remove.
 */
export function jsonLine(value: unknown): string {
  const escaped = JSON.stringify(value).replace(
    /[\u007f-\u009f\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  return `${escaped}\n`;
}
