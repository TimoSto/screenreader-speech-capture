# Focusing the page

Read this before the first key. `client` is short for `screenreader-speech-capture-client`.

## Focus the page

`client focus` brings the window to the front, but keyboard focus can be left in the browser's
address bar, toolbar or menu: keys then miss the page. So focusing the page is three
calls:

1. `client focus --target playwright --json`
2. `tab-select <index>` with the tab the workflow is on (`tab-list` shows it; the form of these
   commands is in [using the browser](browser.md)). Keyboard focus goes back into the page, to the
   element that had it.
3. `client press Insert+Tab --capture --settle 500 --json` (report focus; it moves nothing). It must
   name the page (its document) or an element of it, not the browser's menu, toolbar, tabs or
   address bar. `document.activeElement` can't show this.

Calls 2 and 3 make the screen reader speak: set the next step's marker after them.

**A step that listens to a page load:** open `about:blank`, make calls 1 and 2, set the marker, then
`goto` the page. Skip call 3 there: on a blank page the screen reader may keep naming
the toolbar. A load that is read out shows that focus was in the page.

Focus the page again after anything that could steal the foreground: a new window or tab, or a
popup. While a native dialog or a file picker should have the focus, run only call 1.

## Check the window

Keys go to whatever window is in front, and a toast, a dialog or a new window can take that place.

**Add `--expect playwright` to every `client press`** whose keys are meant for the page: the bridge then sends a
key only while a browser of the bridge's Playwright server is in front, and otherwise exits `2` with code `WRONG_WINDOW`. Leave
it out, and rely on the check below,

- for keys meant for the screen reader's own window (its menu, a list of elements and the keys in
  it, including the `Escape` that closes it),
- after the click fallback (the bridge may refuse a window it couldn't bring to the front),
- if `press --help` doesn't list `--expect`, `client status --json` shows
  `input.focus.available: false`, or `bridge.apiVersion` is below `1.32`.

It doesn't tell the page from the browser's toolbar, or your browser from another of the same server,
such as a test run's.

Every `press --json` and `click --json` answer names the window that was in front right before the
input: `"window": {"title": "…", "pid": 4242}`. **Check it after every key**, before you judge the
speech:

- `pid` is the one `client focus` answered (after the click fallback: the one of the focus
  check that named the page),
- `title` names the page under test, or the browser dialog or window the step expects: those can
  have the same `pid`.

Anything else, also `null` (no window in front): the keys didn't go to the page, so the speech says
nothing about it. Don't repeat the key blindly; follow
[when a step fails](when-a-step-fails.md). `window` can't show a window that took over
during a key sequence, and after a `click` it is the window in front *before* the click: check the
next key's. Without the field (the bridge can't read windows, or is older), rely on the speech and
the focus check.

**If you run on the VM itself**, read [running on the VM](running-on-the-vm.md) before
your first key: a permission prompt puts your terminal in front.

If focusing is unavailable (`input.focus.available: false`), or `client focus` still answers
`NOT_FOUND` with a page open, follow [the click fallback](click-fallback.md) in place of
call 1. Read it first: it is a real click on the VM.
