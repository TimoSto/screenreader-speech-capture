// Escape sequences (CSI such as colours, OSC such as a window title, and the short ones) and the
// other control characters, except tab. A terminal would act on them, so the bridge removes them
// from log lines and the client's CLI from its text output.
const CONTROL =
  // eslint-disable-next-line no-control-regex
  /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[@-_]?|\u009b[0-?]*[ -/]*[@-~]|[\u0000-\u0008\u000a-\u001f\u007f-\u009f]/g;

/**
 * `text` without escape sequences and control characters other than tab and, with
 * `keepLineFeeds`, line feed.
 */
export function stripControlChars(text: string, { keepLineFeeds = false } = {}): string {
  return text.replace(CONTROL, (match) => (keepLineFeeds && match === '\n' ? match : ''));
}
