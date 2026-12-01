// What the screen reader tests ask NVDA to do, as native keys for the client's `recordKeys`: its
// desktop layout with the default keys, and Insert as the NVDA key.

export const nvda = {
  readTitle: 'Insert+T',
  readFocus: 'Insert+Tab',
  /** NVDA's own dialog: send keys to it with `expectedTarget: 'any'`. */
  elementsList: 'Insert+F7',
  sayAll: 'Insert+Down',
  /** Between browse mode and focus mode. */
  toggleMode: 'Insert+Space',
  top: 'Control+Home',
  // Quick navigation, in browse mode only.
  nextHeading: 'h',
  previousHeading: 'Shift+h',
  nextLandmark: 'd',
  previousLandmark: 'Shift+d',
  nextLink: 'k',
  nextButton: 'b',
  nextField: 'f',
  nextTable: 't',
  nextColumn: 'Control+Alt+Right',
  previousColumn: 'Control+Alt+Left',
  nextRow: 'Control+Alt+Down',
  previousRow: 'Control+Alt+Up',
  // What the page or the browser handles.
  tab: 'Tab',
  shiftTab: 'Shift+Tab',
  enter: 'Enter',
  space: 'Space',
  escape: 'Escape',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
} as const;

/** Everything of a recording as one string, for assertions on what was said. */
export function spoken(recording: { entries: readonly { text: string }[] }): string {
  return recording.entries.map((entry) => entry.text).join(' ');
}
