# Native input flows

Sequence diagrams of real OS clicks and key presses, for what Playwright input can't do. Details:
[Native input](../native-input.md).

**Contents**

1. [Why Playwright keys don't reach the screen reader](#why-playwright-keys-dont-reach-the-screen-reader)
2. [Bring the browser to the front](#bring-the-browser-to-the-front)
3. [Send a screen reader command](#send-a-screen-reader-command)
4. [Keys that require a target window](#keys-that-require-a-target-window)
5. [Capture the speech a command causes](#capture-the-speech-a-command-causes)
6. [A client gives up](#a-client-gives-up)
7. [Input is not available](#input-is-not-available)

## Why Playwright keys don't reach the screen reader

Playwright sends keys into the browser through its protocol (CDP for Chromium). The screen reader
catches its commands with an OS keyboard hook *before* the browser, so it never sees them.

Details: [Native input](../native-input.md).

```mermaid
sequenceDiagram
    accTitle: Why Playwright keys don't reach the screen reader
    accDescr: A key pressed through Playwright goes straight into the page, and the screen reader's keyboard hook never sees it. A key sent through the bridge goes through Windows, so the screen reader handles it as a command, moves its virtual cursor and speaks.
    participant T as Test
    participant B as Bridge :5151
    participant Br as Browser
    participant OS as Windows input
    participant SR as NVDA / JAWS<br/>+ socket voice

    T->>Br: page.keyboard.press('h') via CDP
    Note over SR: the hook sees nothing
    Br->>Br: types "h" into the page
    T->>B: POST /api/v1/input/keys {"keys": "h"}
    B->>OS: robotjs key tap
    OS->>SR: keyboard hook: browse mode "next heading"
    SR->>Br: moves the virtual cursor
    SR->>B: "Shipping, heading level 2" (TCP :4449)
```

## Bring the browser to the front

The screen reader follows the OS foreground window, which `page.bringToFront()` doesn't change. If
the bridge started the browser (its Playwright server), it finds the window by a title
marker and brings it forward itself; then `page.bringToFront()` moves the keyboard focus from the
browser's toolbar into the page. Otherwise the client computes a click point and the bridge
clicks there. Details: [Bringing the browser to the front](../native-input.md#bringing-the-browser-to-the-front).

```mermaid
sequenceDiagram
    accTitle: Bring the browser to the front
    accDescr: The client makes the page the active tab, gives it a unique title and asks the bridge to focus the window with it, then restores the title and moves the keyboard focus into the page. If the bridge can't find the window, the client falls back to a native click at a point calculated from the window's geometry.
    participant T as Test
    participant C as Client library
    participant Br as Browser (page)
    participant B as Bridge :5151
    participant OS as Windows (user32)
    participant SR as NVDA / JAWS

    T->>C: setFocus(page)
    C->>Br: page.bringToFront(): the page becomes its window's active tab
    C->>Br: document.title = "sr-focus-k3x9"
    C->>B: POST /api/v1/input/focus {"target": "playwright", "title": "sr-focus-k3x9"}
    B->>OS: processes below the Playwright server, their top-level windows
    OS-->>B: "sr-focus-k3x9 - Chromium" (pid 4242), …
    opt the window isn't in front yet
        B->>OS: Alt tap, SetForegroundWindow
        OS->>Br: browser window becomes foreground
        SR->>SR: reads the new foreground window
    end
    Note over B: marker "focus: playwright" in the speech log
    B-->>C: 200 {"title": "sr-focus-k3x9 - Chromium", "pid": 4242}
    C->>Br: document.title = original title, unless the page set another
    C->>Br: page.bringToFront(): keyboard focus from the toolbar into the page
    SR->>SR: reads the focused page
    Note over C,B: fallback, on 404 or 409 INPUT_DISABLED<br/>(a browser the bridge didn't start, not Windows)
    C->>Br: page.evaluate: screenX/Y, outer − inner size, devicePixelRatio
    Br-->>C: window geometry
    Note over C: click point = title bar<br/>(or the centre of target), in physical pixels
    C->>B: POST /api/v1/input/click {"x": 640, "y": 12, "button": "left"}
    B->>OS: robotjs: move + click
    OS->>Br: browser window becomes foreground
    SR->>SR: reads the new foreground window
    B-->>C: 200 {"window": the window in front before the click}
```

## Send a screen reader command

Chords are held with `keyToggle` (`Insert` and `CapsLock` work as modifiers, as the screen reader
key); sequences are sent one after the other with `delayMs` between them. The answer names the
[window that was in front](../native-input.md#which-window-received-the-input).

```mermaid
sequenceDiagram
    accTitle: Send a screen reader command
    accDescr: The test presses Insert+T through the client. The bridge notes the foreground window, adds a marker and sends the keys through Windows. The screen reader reads the window title, which the bridge records and the test's wait finds.
    participant T as Test
    participant C as Client library
    participant B as Bridge :5151
    participant OS as Windows input
    participant SR as NVDA / JAWS<br/>+ socket voice

    T->>C: pressKeys('Insert+T')
    C->>B: POST /api/v1/input/keys {"keys": "Insert+T"}
    Note over B,OS: in the input queue: read the foreground window,<br/>add the marker "keys: Insert+T"
    B->>OS: keyToggle Insert down, tap T, Insert up
    OS->>SR: keyboard hook: "read window title"
    B-->>C: 200 {"window": {"title": "Checkout - Google Chrome", "pid": 4242}}
    SR->>B: "Checkout - Google Chrome" (TCP :4449)
    T->>C: waitForOutput(/Checkout/)
    C-->>T: entry
```

## Keys that require a target window

With `expectedTarget` the bridge checks the foreground window before every chord and stops at the
first one that isn't of that browser. The client asks for the API version first, since a bridge
before 1.32 would ignore the field. Details:
[Requiring a target window](../native-input.md#requiring-a-target-window).

```mermaid
sequenceDiagram
    accTitle: Keys that require a target window
    accDescr: The client sends Tab and Enter for the Playwright browser only. The bridge checks the foreground window before each key. Tab is sent, then another window comes to the front, so the bridge answers 409 with one of two chords sent and Enter is not sent.
    participant C as Client / CLI
    participant B as Bridge :5151<br/>(input queue)
    participant OS as Windows

    C->>B: GET /api/v1/status
    B-->>C: X-SR-Speech-Api-Version: 1.32
    C->>B: POST /api/v1/input/keys {"keys": ["Tab", "Enter"], "expectedTarget": "playwright"}
    B->>OS: foreground window, process tree of the Playwright server
    OS-->>B: the window is in the tree
    B->>OS: Tab
    Note over B: pause delayMs
    B->>OS: foreground window, process tree of the Playwright server
    OS-->>B: another window took the foreground
    B-->>C: 409 WRONG_WINDOW {sentChords: 1, totalChords: 2, window}
    Note over C,OS: Enter is not sent
```

## Capture the speech a command causes

With `capture`, the bridge notes the newest `seq` (the input's
[marker](../native-input.md#markers-in-the-speech-log)) in the input queue right before the keys, then
follows the speech after it and times the silence from the entries' `receivedAt`. Details:
[Capturing the speech an input causes](../native-input.md#capturing-the-speech-an-input-causes).

```mermaid
sequenceDiagram
    accTitle: Capture the speech a command causes
    accDescr: The bridge can first wait until earlier speech has settled. It then adds a marker, sends the key and records what the screen reader says, until there is a quiet period. The entries come back in the same answer.
    participant T as Test / CLI
    participant C as Client library
    participant B as Bridge :5151
    participant OS as Windows input
    participant SR as NVDA / JAWS<br/>+ socket voice

    T->>C: recordKeys('h') / press h --capture
    C->>B: POST /api/v1/input/keys {"keys": "h", "capture": {"quietForMs": 500}}
    opt settleMs > 0
        Note over B: before the input queue: wait until the newest speech is settleMs old<br/>(other input goes on meanwhile)
        Note over B: in the input queue: speech since? wait again, briefly
    end
    Note over B: in the input queue: read the foreground window,<br/>add the marker "keys: h", startSeq = its seq (4711)
    B->>OS: robotjs key tap
    OS->>SR: keyboard hook: "next heading"
    SR->>B: "Shipping, heading level 2" (TCP :4449)
    Note over B: up to firstWithinMs for the first speech,<br/>then until quietForMs without speech
    B-->>C: 200 {"status": "silent", "startSeq": 4711, "entries": […], "window": {…}}
    C-->>T: { entries, truncated, startSeq, window }
```

## A client gives up

The bridge doesn't send input nobody waits for: a client that closes the connection cancels its
queued requests and stops its sequence between two chords. What was sent stays sent, so the client
says so. Details: [When the client gives up](../native-input.md#when-the-client-gives-up).

```mermaid
sequenceDiagram
    accTitle: A client gives up
    accDescr: A client that sends three keys closes the connection after the first. The bridge stops sending, logs that 1 of 3 chords was sent and is free for the next request. The client's error says that input may have been sent, so check before sending it again.
    participant C as Client / CLI
    participant B as Bridge :5151<br/>(input queue)
    participant OS as Windows desktop

    C->>B: POST /api/v1/input/keys {"keys": ["h", "h", "h"], "delayMs": 5000}
    B->>OS: h
    Note over C: gives up (stopped, or its timeout)
    C--xB: closes the connection
    Note over B: logs "1 of 3 chords sent",<br/>the queue is free for the next request
    Note over C: BridgeUnreachableError,<br/>inputMayHaveBeenSent: true (CLI: exit 2)
    Note over C: check what happened before sending again
```

## Input is not available

When robotjs failed to load: the bridge starts anyway, and both endpoints refuse with the reason.

Details: [When input is not available](../native-input.md#when-input-is-not-available).

```mermaid
sequenceDiagram
    accTitle: Input is not available
    accDescr: When the native input library isn't loaded, a request to press keys is answered with 409 INPUT_DISABLED and a message with the reason.
    participant C as Client
    participant B as Bridge :5151<br/>(robotjs not loaded)

    C->>B: POST /api/v1/input/keys {"keys": "h"}
    B-->>C: 409 INPUT_DISABLED (message names the reason)
```
