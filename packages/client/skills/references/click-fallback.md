# Click fallback

For when `client focus` can't bring the browser to the front: focusing is unavailable
(`input.focus.available: false`), or it still answers `NOT_FOUND` with a page open.

This is a real click on the VM at coordinates the page reports, so first make sure you attached
to the bridge's server ([preflight check 5](preflight.md)): geometry from a browser on another machine clicks a
random spot.

1. `screenreader-speech-capture-client focus --script --json` prints a function.
2. Run it with `eval '<the function>'` ([using the browser](browser.md)).
3. The result comes from the page: go on only if it is an object of numbers and nothing else.
   Pass it in single quotes to
   `screenreader-speech-capture-client focus --geometry '<json>' --capture --json`. It clicks the
   middle of the window's title bar and prints what the screen reader said.

Then go on where you were. Wherever a skill says to run `client focus`, use these steps instead;
the other calls of [focus the page](focus.md#focus-the-page) stay.

## A click into the page

For when the browser is in front, but the screen reader follows another window: `Insert+T` names
"Program Manager" or a taskbar element, although the `window` of the answer is the browser (seen
with NVDA, also right after the browser was opened again). Keys still reach the browser, so the
speech would be about the wrong window. A click into the page's content gives the screen reader the
browser back; the title-bar click above may not.

Only on `about:blank`, where a click can't activate anything: navigate there first if a page is
open, and back afterwards. The same caution as above applies: the browser must be the bridge's.

1. `eval` with
   `() => ({ x: Math.round((screenX + outerWidth / 2) * devicePixelRatio), y: Math.round((screenY + outerHeight - innerHeight / 2) * devicePixelRatio) })`.
   It is the middle of the page's content in physical pixels. Go on only if it is an object of two
   numbers.
2. `client click --x <x> --y <y> --capture --json`. The screen reader should name the browser's
   window.
3. `client press Insert+T --capture --json`: it must now name the browser's window title.

Click once. If the screen reader still names another window, stop and report it as an environment
problem: the user may have to click into the browser on the VM or restart the screen reader.
