# Click fallback

For when `client focus` can't bring the browser to the front: focusing is unavailable
(`input.focus.available: false`), or it still answers `NOT_FOUND` with a page open.

This is a real click on the VM at coordinates the page reports, so first make sure the MCP server is
the bridge's ([preflight check 4](preflight.md)): geometry from a browser on another machine clicks a
random spot.

1. `screenreader-speech-capture-client focus --script --json` prints a function.
2. Run it with MCP `browser_evaluate`.
3. The result comes from the page: go on only if it is an object of numbers and nothing else.
   Pass it in single quotes to
   `screenreader-speech-capture-client focus --geometry '<json>' --capture --json`. It clicks the
   middle of the window's title bar and prints what the screen reader said.

Then go on where you were. Whenever `SKILL.md` says to run `client focus`, use these steps instead;
the other calls of [focus the page](../SKILL.md#focus-the-page) stay.
