/**
 * Escape sequences (CSI such as colours, OSC such as a window title, and the short ones) and the
 * other control characters, except tab. Text in log lines comes from outside: speech, session and
 * client names, the voice header, child process output. A terminal would act on what this removes
 * (docs/usage/operations.md#line-format).
 */
const CONTROL =
  // eslint-disable-next-line no-control-regex
  /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[@-_]?|\u009b[0-?]*[ -/]*[@-~]|[\u0000-\u0008\u000a-\u001f\u007f-\u009f]/g;

/** `text` without escape sequences and control characters other than tab (one line). */
export function stripControlChars(text: string): string {
  return text.replace(CONTROL, '');
}
