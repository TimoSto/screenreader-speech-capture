// Keys that are the same with NVDA and JAWS. Who acts on one depends on the mode: in browse mode
// the screen reader may handle it itself (the arrows read lines). The screen reader's commands are
// the client's `keys` fixture (docs/usage/client.md#screen-reader-keys).
export const pageKeys = {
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
