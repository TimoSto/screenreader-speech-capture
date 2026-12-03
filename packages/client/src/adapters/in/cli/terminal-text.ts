/**
 * Escape sequences (CSI such as colours, OSC such as a window title, and the short ones) and the
 * other control characters, except tab and line feed. The CLI prints text from the bridge: speech,
 * markers, session names, window titles. A terminal would act on what this removes
 * (docs/usage/client-cli.md#output-format). JSON output is unaffected: `JSON.stringify` escapes
 * control characters, so nothing in it matches.
 */
const CONTROL =
  // eslint-disable-next-line no-control-regex
  /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[@-_]?|\u009b[0-?]*[ -/]*[@-~]|[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/** `text` without escape sequences and control characters other than tab and line feed. */
export function stripControlChars(text: string): string {
  return text.replace(CONTROL, '');
}

/** `write` that strips what {@link stripControlChars} strips first. */
export const terminalSafe =
  (write: (text: string) => void) =>
  (text: string): void =>
    write(stripControlChars(text));
