// What the screen reader tests ask NVDA to do, as native keys for the client's `recordKeys`: its
// desktop layout with the default keys, and Insert as the NVDA key.

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export const nvda = {
  readTitle: 'Insert+T',
  /** Stops the speech, say all included. */
  stopSpeech: 'Control',
  readFocus: 'Insert+Tab',
  /** NVDA's own dialog: send keys to it with `expectedTarget: 'any'`. */
  elementsList: 'Insert+F7',
  /** In the elements list: the type of element it lists. */
  listLinks: 'Alt+k',
  listButtons: 'Alt+b',
  sayAll: 'Insert+Down',
  /** Between browse mode and focus mode. */
  toggleMode: 'Insert+Space',
  top: 'Control+Home',
  // Quick navigation, in browse mode only.
  nextHeading: 'h',
  previousHeading: 'Shift+h',
  /** The next heading of that level only. */
  nextHeadingAt: (level: HeadingLevel) => String(level),
  nextLandmark: 'd',
  previousLandmark: 'Shift+d',
  nextLink: 'k',
  nextButton: 'b',
  nextField: 'f',
  nextTable: 't',
  nextList: 'l',
  nextColumn: 'Control+Alt+Right',
  previousColumn: 'Control+Alt+Left',
  nextRow: 'Control+Alt+Down',
  previousRow: 'Control+Alt+Up',
  // What the page or the browser handles.
  back: 'Alt+Left',
  forward: 'Alt+Right',
  zoomIn: 'Control+numpadplus',
  zoomReset: 'Control+0',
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
