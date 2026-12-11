// What the page or the browser handles, not the screen reader: the same keys with NVDA and JAWS.
// The screen reader's own keys are the client's `keys` fixture
// (docs/usage/client.md#screen-reader-keys).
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
