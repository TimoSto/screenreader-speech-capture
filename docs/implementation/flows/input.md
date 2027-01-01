# Native input flows

Sequence diagrams of the bridge's input side through its layers: the input queue, a capture and
bringing a window to the front. The design is in
[Architecture → Native input in the bridge](../architecture.md#native-input-in-the-bridge), what
clients see in the [usage flows](../../usage/flows/native-input.md).

**Contents**

1. [A key press with capture](#a-key-press-with-capture)
2. [Bringing a window to the front](#bringing-a-window-to-the-front)

## A key press with capture

`InputCaptureService` hands `NativeInputService` a `beforeQueue` hook that settles (going by
`SpeechLog.lastSpeechTick`) **before** the request joins the input queue, so a chatty page doesn't
hold up other input, and a `beforeInject` hook that runs **inside** the queue and settles again for
speech that came meanwhile, for `settleHoldMs` at most
([usage](../../usage/native-input.md#capturing-the-speech-an-input-causes)). Right before the first chord,
`NativeInputService` appends the request's
[marker](../../usage/native-input.md#markers-in-the-speech-log) and calls `onSend`, which reads the
start `seq` (`SpeechLog.headSeq`) and starts to collect the speech; then come the keys. Nothing can get
between the start and the input
([decision](../decisions.md#captures-of-native-input-run-on-the-bridge)). The silence is timed after
the queue task, so the next input can already be sent; its speech then lands in this capture
too, if it comes before the silence.

```mermaid
sequenceDiagram
    accTitle: A key press with capture
    accDescr: The capture service lets earlier speech settle, before and inside the input queue. The input service adds a marker, notes the start position, from which the capture collects new speech, and sends the key through robotjs. The capture then follows new speech until a quiet period or the timeout, and answers with a status and the entries.
    participant R as input route<br/>(adapters/in/http)
    participant C as InputCaptureService
    participant N as NativeInputService<br/>(in the input queue)
    participant I as InputInjector<br/>(robotjs)
    participant Log as SpeechLog
    participant F as followUntil
    participant Clk as Clock

    R->>C: keys("h", capture)
    C->>C: parse options (API_LIMITS.capture)
    C->>N: keys("h", beforeQueue, beforeInject, onSend)
    N->>N: check the request
    opt settleMs > 0
        N->>C: beforeQueue: settle (outside the queue)
        C->>Clk: sleep until the last speech is settleMs old (at most timeoutMs)
    end
    Note over N: waits for earlier input in the queue
    opt settleMs > 0
        N->>C: beforeInject: settle again (speech while queued)
        C->>Clk: sleep at most settleHoldMs, not past timeoutMs
    end
    N->>Log: append marker "keys: h"
    N->>C: onSend: startSeq = Log.headSeq (4711),<br/>collect new speech from here on
    N->>I: keyDown modifiers, keyTap h, keyUp (modifiers twice)
    N-->>C: sent (queue free for the next input)
    C->>F: follow (new entries only)
    F-->>C: entries (live)
    Note over C: CaptureWindow: deadline = first entry? max(last receivedTick, sentAt) + quietForMs<br/>: sentAt + firstWithinMs (capped at timeoutMs)
    C->>Clk: sleep until the deadline (re-armed on each entry)
    Note over F: speech received after the deadline ends the capture and is left out
    C->>C: status from the entries' receivedTick:<br/>no-speech / silent / timeout
    C-->>R: {status, startSeq, entries (first 10 000), omitted, truncated}
```

A client that disconnects aborts its request (`hangUpSignal`, which watches the socket): the route
passes the `AbortSignal` to the capture or to the input queue, which drops queued input and stops a
sequence between chords. The shutdown signal, which `InputCaptureService` and the input queue
listen to, ends every pending request with `SERVICE_UNAVAILABLE`
([decisions](../decisions.md#a-client-that-gives-up-cancels-its-input),
[one shutdown signal](../decisions.md#one-shutdown-signal)).

## Bringing a window to the front

`WindowFocusService` holds the rules (which process tree, which window, how long to wait for a
title marker); `WindowSystem` only reports facts and does the Win32 calls. The focus runs in the same
input queue, so it never interleaves with a key press.

Details: [Bringing the browser to the front](../../usage/native-input.md#bringing-the-browser-to-the-front).

```mermaid
sequenceDiagram
    accTitle: Bringing a window to the front
    accDescr: The focus service asks the supervisor for the Playwright server's process and searches its windows for the title for up to 2 seconds. It then brings the window to the front, adds a marker and returns title and process id. No process or window is a not-found error, a refusal by Windows a focus-failed error.
    participant R as focus route
    participant W as WindowFocusService
    participant Sup as Supervisor<br/>(playwright)
    participant N as InputQueue
    participant WS as WindowSystem<br/>(win32 on koffi)

    R->>W: focus({target: "playwright", title: "sr-focus-k3x9"})
    W->>W: check target and title (invalid)
    W->>Sup: pid()
    alt not running
        W-->>R: AppError not-found
    end
    W->>N: exclusive(…)
    loop until the title shows up (at most 2 s)
        W->>WS: process tree below pid, top-level windows front to back
        W->>W: first window of the tree with a title containing the marker
    end
    alt no window
        W-->>R: AppError not-found
    end
    W->>WS: bringToFront(window): unless already in front, Alt tap,<br/>SetForegroundWindow, else AttachThreadInput and retry
    alt Windows refused
        WS-->>W: false
        W-->>R: AppError focus-failed
    else
        WS-->>W: true
        W->>W: append marker "focus: playwright" to the SpeechLog
        W-->>R: {title, pid}
    end
```

Without koffi, or not on Windows, `WindowSystem.availability` says so, and `WindowFocusService`
throws `input-disabled` before it queues anything (after the check that the service runs); the
client then falls back to a click.
