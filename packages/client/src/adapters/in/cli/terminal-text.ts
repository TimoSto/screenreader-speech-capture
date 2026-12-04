import { stripControlChars } from '@screenreader-speech-capture/shared/rules';

/**
 * `write` without escape sequences and control characters other than tab and line feed. The CLI
 * prints text from the bridge: speech, markers, session names, window titles
 * (docs/usage/client-cli.md#output-format). JSON output is unaffected: `JSON.stringify` escapes
 * control characters, so nothing in it matches.
 */
export const terminalSafe =
  (write: (text: string) => void) =>
  (text: string): void =>
    write(stripControlChars(text, { keepLineFeeds: true }));
