# Native input

Real OS mouse clicks and key presses, for things Playwright input cannot do.

Flows: [Native input](flows/native-input.md).

Playwright sends keys and clicks **into the browser** through its browser protocol (CDP for
Chromium). The operating system, and so the screen reader, never sees them. This is how it plays
out:

| What you do | Works with Playwright input? | Why |
|---|---|---|
| `Tab`, typing, clicking buttons | **Yes** | Focus and value changes happen in the page. The screen reader announces them through the accessibility API. |
| Screen reader commands: NVDA browse mode `H` / `K` / arrows, `Insert+T`, `Insert+F7`, JAWS virtual cursor | **No** | The screen reader catches these keys with a keyboard hook *before* the browser gets them. Synthetic browser keys skip that hook. |
| Making the browser the active window | **No** | `page.bringToFront()` only switches tabs. The screen reader follows the **OS foreground window**. |

So the bridge has three native-input endpoints:

- **`POST /api/v1/input/focus`** brings a browser window to the front, so the screen reader reads
  it. It works for browsers the bridge started: those its Playwright server
  launched. See [Bringing the browser to the front](#bringing-the-browser-to-the-front).
- **`POST /api/v1/input/click`** does a real mouse click at screen coordinates. A click also makes a
  window the foreground window: the fallback for browsers the bridge didn't start.
- **`POST /api/v1/input/keys`** sends real key presses, for screen reader commands.

Clicks and keys are built on [`@jitsi/robotjs`](https://github.com/jitsi/robotjs), a maintained
robotjs fork with prebuilt binaries.

For the click fallback the **client calculates the coordinates**, because the bridge doesn't know
where that window is. `setFocus(page)` reads three things through `page.evaluate`:
`window.screenX/Y`, the difference between the outer and inner window size, and
`devicePixelRatio`. From those it computes a click point:

- by default, the window's title bar,
- with a `target` element, the centre of that element,
- with `reload: true`, the top-left corner of the page content. The page is reloaded after the
  click.

Then it calls `/api/v1/input/click`.

**Which keys to use:**

| Goal | Use |
|---|---|
| Interact with the page (Tab, type, Enter on a button) | Playwright: `page.keyboard.press('Tab')` |
| Give the screen reader a command (next heading, read title, elements list) | Native: `pressKeys('h')`, or `recordKeys('Insert+T')` to also get what it said. These are members of the `screenReader` fixture; the library has the same functions. |
| Before either: make the browser the foreground window | `setFocus(page)`. The [Playwright fixture](client.md#playwright-fixture) does it before each test. An agent runs the CLI's `focus`. |

How each of them focuses:

- `speech.setFocus(page)`: the bridge brings the window forward if it started the browser.
  Otherwise the client clicks the title bar.
- The fixture's own `setFocus()` is `setFocus(page, { reload: true })`. Its fallback is a click on
  the top-left corner of the page content, then a reload. `setFocus(otherPage)` of the fixture
  doesn't reload.
- An agent runs the CLI's [`focus`](client-cli.md#commands) without options.
  `focus --script` / `--geometry` is the click fallback.

## Key names

For `POST /api/v1/input/keys`:

- **Chords** join keys with `+`: `Insert+T`, `Control+Home`.
- **Sequences** are an array: `["h", "h", "Insert+Down"]`. A request holds at most 100 chords.
  `delayMs` pauses between them (default 50, at most 10000).
- **Names** follow robotjs and are case-insensitive: `a`–`z`, `0`–`9`, `enter`, `tab`, `escape`,
  `up`, `down`, `left`, `right`, `home`, `end`, `pageup`, `pagedown`, `f1`–`f12`, `space`,
  `backspace`, `delete`, `insert`, `capslock` and the [numpad keys](#numpad-keys).
- **Aliases:** `Ctrl`, `Esc`, `Return`, `Del`, `Ins`, `PgUp`, `PgDn`, `Windows` and `Meta`.
- **Modifiers** are `Control`, `Shift`, `Alt`, `Win`. `Insert` and `CapsLock` also work as
  modifiers, because NVDA and JAWS use them as their screen reader key. They are held down with
  `keyToggle` while the other keys are pressed, and 250 ms after them: NVDA in browse mode sends `Tab`
  on to the browser a moment later, and if `Shift` is up by then, the browser mostly gets a plain
  `Tab`. On an overloaded machine that can still happen
  ([decisions](../implementation/decisions.md#modifiers-are-held-for-250-ms)). 50 ms after their
  release they are released a second time, also one pressed on its own, because NVDA can miss the
  first one
  ([decisions](../implementation/decisions.md#modifiers-are-released-twice)).

A name the bridge doesn't know answers `400 INVALID_REQUEST` with `details.field` `keys`, before any
key is sent. The rule is part of the contract (`packages/shared/src/rules/key-chord.ts`). The CLI's
`press` checks the keys with it before sending: an unknown name is a usage error, exit `3`.
`press --help` lists the names.

### Numpad keys

`numpad0`–`numpad9`, `numpadPlus`, `numpadMinus`, `numpadMultiply`, `numpadDivide`,
`numpadDecimal` (or `numpadDelete`, NVDA's name) and `numpadEnter`. Since API 1.30.

NVDA's desktop layout and JAWS read with them, for example `Insert+numpad8`. They are sent like the
physical keys, so NumLock decides what they do. With NumLock **off** they are the screen reader's
commands; with it on, they type digits.

`numpadEnter` and `numpadDivide` need the optional dependency [`koffi`](https://koffi.dev/), since
robotjs can't send them. Without it a request that names one answers `409 INPUT_DISABLED` before
any key is sent, and the other keys keep working.

## Bringing the browser to the front

`POST /api/v1/input/focus` makes a window of a browser the bridge started the foreground window,
without a click. The body is `{ "target": "playwright", "title"?: "…" }`. Since API 1.21.

How it works:

1. The bridge supervises the Playwright server, so it knows its process id.
   The browsers it launches are processes below it.
2. It lists the visible top-level windows, front to back, and keeps those owned by a process of
   that tree that have a title. With `title`, only the ones whose title contains it.
3. It restores the window if it is minimised and makes it the foreground window. Windows only lets
   a background process do that in some cases. So the bridge first taps Alt, which makes it the
   process that sent the last input. If the window still isn't in front, it tries again, attached
   to the input thread of the window that is.
4. It answers `200 { "title", "pid" }` once the window is in front. A window that is already in
   front gets no input: the browser would receive the Alt tap and move keyboard focus to its menu.

The screen reader follows the foreground window. Unlike a click, this doesn't depend on display
scaling or where the title bar is.

The browser restores the focus its window had, which can be its toolbar. A new blank tab focuses
the address bar, and `page.goto` doesn't move it. Tab and native keys would then land in the
toolbar. So `setFocus(page)` and the [fixture](client.md#playwright-fixture) then call Playwright's
`page.bringToFront()`, which moves the keyboard focus into the page. They also call it before
anything else: it makes the page its window's active tab, the only one whose title the window shows.

The CLI's `focus` (for agents) can't do that: it has no page. Afterwards, an agent selects the
current tab with the Playwright CLI (`tab-select`), which calls `page.bringToFront()`.

**Which window.** Without `title`, it is the front-most one of the server's tree. The server can run several browsers at once, each with several windows. So
`setFocus(page)` and the fixture put a unique marker into `document.title` for a moment
(`sr-focus-<random>`). The browser shows it in the window title, and the client sends it as
`title`. The bridge waits up to 2 seconds for it to show up. Then the client puts the page title
back, unless the page has set another one meanwhile: that one stays. If the page replaced the marker
before the bridge saw it, the client tries once more before it falls back to the click.

The screen reader announces a window that comes to the front while the marker is its title. So a
fixture test's transcript may start with a line like `sr-focus-kgx42azq - Google Chrome`, with the
screen reader's word for window. The fixture moves the cursor past it. Don't rely on that line: a
window that was already in front doesn't come to the front again. Restoring the title isn't
announced.

**Answers.**

| Answer | When | The client |
|---|---|---|
| `404 NOT_FOUND` | The service isn't running. Or the server has no headed browser open yet. Or no window has `title`: a browser the bridge didn't start. `details.target` is the request's (since API 1.35). | Falls back to the click. |
| `409 INPUT_DISABLED` | Not on Windows, or the optional dependency [`koffi`](https://koffi.dev/) could not be loaded or used. It calls the Win32 functions. | Falls back to the click. |
| `409 FOCUS_FAILED` | Windows refused, for example on a locked desktop. | Reports an error. |

The request runs in the input queue, so a focus and a key press never interleave.

## Which window received the input

Native input goes to whatever window is in the foreground, and a toast, a dialog or a new window can
take that place. So the answers of `/input/click` and `/input/keys` name the window that was in
front. They do so with and without [`capture`](#capturing-the-speech-an-input-causes). Since API
1.31.

```bash
curl -X POST $VM/api/v1/input/keys -H 'content-type: application/json' -d '{"keys":"Enter"}'
# → {"window":{"title":"Checkout - Google Chrome","pid":4242}}
```

| `window` | Meaning |
|---|---|
| `{ "title", "pid" }` | The foreground window: its title (may be empty) and the process that owns it. |
| `null` | No window was in front, for example on a locked desktop or while windows switch. |
| missing | The bridge can't tell: not Windows, [`koffi`](https://koffi.dev/) not loaded (`input.focus` in `GET /status` says so), reading it failed (a warning in the bridge log), or a bridge before 1.31. |

It is read in the input queue right before the input is sent: after `settleMs`, before the first
chord of a sequence. It does not say what happened after that:

- a window that takes the foreground **during** a sequence gets the later chords unnoticed,
- a **click** goes to the window at its point, which comes to the front through the click. `window`
  is what was in front before; the next input's answer names the clicked window.

To check that keys went to the browser, compare `pid` with the one
[`focus`](#bringing-the-browser-to-the-front) answered. Look at the title too: a browser's dialogs
and other windows can have the same `pid`.

The bridge only reports the window. It sends the input whichever window is in front, unless you
[require a target window](#requiring-a-target-window).

The [CLI](client-cli.md#command-output) prints it. The library returns it from `click`, `pressKeys`,
`recordClick` and `recordKeys`.

## Requiring a target window

`window` tells where keys went only after they are there. With `expectedTarget`, `POST /input/keys`
sends them only while a window of a browser the bridge started is in front. This works with and
without [`capture`](#capturing-the-speech-an-input-causes). Since API 1.32.

```bash
curl -X POST $VM/api/v1/input/keys -H 'content-type: application/json' \
  -d '{"keys":"Enter","expectedTarget":"playwright"}'
# the terminal is in front → 409 {"error":{"code":"WRONG_WINDOW","message":"0 of 1 chords sent: …",
#   "details":{"expectedTarget":"playwright","sentChords":0,"totalChords":1,
#              "window":{"title":"Windows PowerShell","pid":812}}}}
```

| `expectedTarget` | The window in front must belong to |
|---|---|
| `playwright` | the process tree of the Playwright server (the browsers of tests and agents) |

The bridge supervises the server, so the caller needs no process id. The tree is the one
[`focus`](#bringing-the-browser-to-the-front) searches. The window's process may be any process of
that tree, so a browser's dialogs count, even one a child process of the browser owns.

- **Before every chord.** In the input queue, after `settleMs` and after each pause of a sequence.
  At the first chord that fails, nothing more is sent. `details.sentChords` of `totalChords` says
  how many were: those stay sent.
- **When the bridge can't tell, it refuses**: the service isn't running, no window is in front, not
  Windows, `koffi` not loaded, or reading the window or the processes failed.
  `details.window` is the window it read, `null` if none was in front, and missing otherwise.
- The answer's `window` is the one the first chord was checked against.

**What it doesn't promise:**

- A window can take the foreground in the moment between the check and the key.
- It tells browsers apart by service, not by page: another window, tab or leftover browser of the
  same service passes, and so does the browser's own toolbar or address bar.
- A program the browser itself started belongs to its tree.
- **The screen reader's own windows are refused**, such as the NVDA menu or the elements list
  (`Insert+F7`): send keys meant for them without `expectedTarget`.
- A click has no such option: it goes to the window at its point, not to the one in front.

The field needs API 1.32, which every released bridge has.

The library takes it as `expectedTarget`, the CLI as `press --expect`, and the
[fixture](client.md#playwright-fixture) requires `playwright` unless told otherwise.

## When the client gives up

Input requests run one after the other, and a sequence can take minutes. The bridge doesn't send
input nobody waits for. Since API 1.26.

The client may close the connection before the answer: its timeout ran out, it was stopped, or
`curl --max-time` ended it. Then:

- a request still **queued** is dropped,
- a **sequence** stops before its next chord. The chord being sent is completed, so no modifier
  stays pressed,
- a **focus** brings no window to the front.

What was sent stays sent. The bridge logs what it left out:
`[native-input] WARN  keys a b c: 1 of 3 chords sent (the client hung up)`. A shutdown stops input
the same way and answers `503`.

The bridge only knows what the connection tells it. It doesn't notice a client that loses the
network without closing the connection, or a proxy that keeps it open. (For Playwright connections
it [does after a while](playwright-server.md#when-a-client-vanishes).) Older bridges send everything.

So after a request without a successful answer, part of the input may have arrived: check what
happened before sending it again. How long the client waits, and what it reports, is in
[Input requests](client-api.md#input-requests).

## Capturing the speech an input causes

`/input/click` and `/input/keys` take an optional `capture` object. With it, the bridge sends the
input, records what the screen reader says about it, and answers with that speech and the
[window](#which-window-received-the-input). Since API 1.19.

The CLI's `--capture` and the library's [`recordKeys` / `recordClick`](client-api.md#functions) use
it:

```bash
curl -X POST $VM/api/v1/input/keys -H 'content-type: application/json' \
  -d '{"keys":"h","capture":{"quietForMs":500}}'
# → {"status":"silent","startSeq":4711,"entries":[{"seq":4712,"text":"Heading level 1, Welcome",…}],
#    "omitted":0,"truncated":false,"window":{"title":"Checkout - Google Chrome","pid":4242}}
```

| `capture` field | Default | Meaning |
|---|---|---|
| `firstWithinMs` | 2000 (max 300000) | How long the first speech may take after the input. |
| `quietForMs` | 500 (1 to 60000) | The capture ends when nothing was spoken for this long, counted from the last speech, but not before the whole input was sent. |
| `timeoutMs` | 10000 (max 300000) | Longest capture, counted from the input. |
| `settleMs` | 0 (max 60000) | Before the input, wait until nothing was spoken for this long, so speech still trailing from the previous step isn't captured. It goes by when speech was received, so a marker or a [clear](http-api.md#endpoints) doesn't shorten the wait. After `timeoutMs`, counted from the request, the input is sent anyway. Other input isn't held up by the wait (see below). |

The answer's `status` is one of:

- `silent`: speech came and paused.
- `no-speech`: nothing within `firstWithinMs`.
- `timeout`: speech went on until `timeoutMs`. `entries` holds what was said until then.

All three are results: the input was sent. `startSeq` is the newest `seq` right before the input,
since API 1.34 that of the input's [marker](#markers-in-the-speech-log) (unless `mark` is
`false`). `entries` are the speech entries after `startSeq`,
without markers, at most 10000; `omitted` counts the rest. The bridge
collects them as they arrive, so clearing the speech or a full buffer takes nothing out of a capture.
`truncated` is therefore always `false` since API 1.45. Before, `true` said that a full buffer had
dropped some, and a clear while the keys were being sent lost speech without notice.

Why on the bridge, not in the client:

- **The start is exact.** The bridge reads the newest `seq` inside the input queue, right before the
  input. Speech that arrived before the input is left out, also that of input queued before it;
  speech of earlier input that arrives later is not (use `settleMs`). A client would read the
  `seq` one round trip earlier.
- **Silence is timed where the speech arrives**, from when the bridge received it, so network jitter
  on the way to the client doesn't look like a pause or like speech. Setting the VM's system time
  during a capture (a time sync) doesn't change when it ends, only the entries' `receivedAt`.
- **One request** instead of a status read, the input, a live feed and a read.

Input requested **after** it is not held back: the queue is free again once the input is sent, not
when the capture ends. Speech such input causes while the capture runs is part of the capture, so
don't send other input until the answer is there.

`settleMs` waits before the request joins the input queue, so other input isn't held up by a page
that keeps talking; input requested later can therefore be sent first (a client that awaits each
request doesn't notice). When its turn comes, the bridge checks again: speech that came while the
request waited in the queue is waited for too, but for 1 second at most (this part holds the queue),
and never past `timeoutMs` after the request. Then the input is sent anyway, and the trailing speech
shows in the answer. A client that gives up
ends the capture and cancels the input that isn't sent yet
([When the client gives up](#when-the-client-gives-up)).

**Caveats:**

- The bridge must run **non-elevated in the logged-in user session**. Windows (UIPI) blocks input
  from or to elevated windows, and input can't reach a locked or disconnected desktop.
- Use a fixed screen resolution and **100 % display scaling** on the VM. With other scaling the
  client corrects for `devicePixelRatio`. Browser zoom and multi-monitor setups can still move the
  click point.
- Native input goes to whatever window is in the foreground. After anything that could steal
  focus, such as a new window or a dialog, call `setFocus` (CLI: `focus`) again.
  Check [which window received the input](#which-window-received-the-input).
- On a VM with NVDA, `Insert` and `CapsLock` work as held modifiers (`CapsLock` once it is
  set as an NVDA key), the [numpad keys](#numpad-keys) arrive as the physical keys with NumLock on (also `numpadEnter` and `numpadDivide`), and clicks hit their
  target at 100 % display scaling. Not verified: the numpad keys with NumLock off and the click point at other display scalings.

Sending the same clicks and keys by hand from the [web UI](web-ui.md#actions) is
*(planned, [Later](../ROADMAP.md#later))*.

## Markers in the speech log

So the log shows which input caused which speech, the bridge puts a [marker](http-api.md#endpoints)
into it for the input it sends and the windows it focuses (since API 1.34):

| Request | Marker |
|---|---|
| `POST /input/keys` | `keys: Tab`, one per request: `keys: h h Insert+Down` |
| `POST /input/click` | `click: left 640,12` |
| `POST /input/focus` | `focus: playwright`, never the window title |

- **Before the input.** The marker is added in the input queue right before the first chord or the
  click, after `settleMs` and every check. A focus is marked once it worked, ahead of the speech it
  causes.
- **Only for input that goes out.** A refused request (an unknown key, `INPUT_DISABLED`,
  `WRONG_WINDOW` before the first chord), a request the client gave up while it was queued, and a
  failed focus add none. A sequence that stops later keeps its marker.
- **Opting out.** `"mark": false` in the body of `/input/keys` or `/input/click` (library:
  `mark: false`, CLI: `--no-mark`) adds none, for example for many keys in a loop. A focus is
  always marked.
- **Ordinary markers.** They have `level: "info"`, take a place in the buffer, count as entries of the current session,
  and `GET /markers/latest` finds them by their label like your own. Waits, captures and reads
  without `includeMarkers` skip them. A long sequence's label is cut at 1000 characters.
- The typed keys are readable in the log, the [web UI](web-ui.md) and test transcripts.

Input that doesn't go through the bridge, such as Playwright's `page.keyboard` or the Playwright CLI,
isn't marked.

## When input is not available

Keys and clicks work wherever robotjs loads, **also on Linux and macOS**. A bridge you run on your
own desktop, for example while developing, then sends real keys and clicks to it, and no setting
turns that off. Only [bringing windows to the front](#bringing-the-browser-to-the-front) and the
[numpad Enter and Divide keys](#numpad-keys) need Windows.

When robotjs failed to load, the bridge still starts. It logs why under `[native-input]`.
`/input/click` and `/input/keys` answer `409 INPUT_DISABLED` with the reason in `error.message`:
at once, without waiting for queued input or `settleMs`, and also with an `expectedTarget`. Only an
invalid request (`400`) is refused before that.
Clients throw a `BridgeHttpError` with that code, and the CLI exits with 2.

To check before a run, read `input` in `GET /status`. The CLI's `status` prints it. It has `native` for keys and clicks and `focus` for bringing windows to the front. Each
has `available`, the `backend`, and the `reason` when it is off. Since API 1.24.
