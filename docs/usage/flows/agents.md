# Agent flows

Sequence diagrams of an AI agent working with the bridge through the client CLI and the Playwright CLI.
Details: [Agents](../agents.md), [CLI reference](../client-cli.md).

**Contents**

1. [Preflight](#preflight)
2. [The agent loop](#the-agent-loop)
3. [Recovering from a silent step](#recovering-from-a-silent-step)
4. [Following speech with tail](#following-speech-with-tail)

## Preflight

Before the first step, the agent checks that the setup can work at all, so it doesn't take silence
for a finding. `status --wait-ready` waits for the bridge's startup; the answer says whether
the Playwright server runs (`playwright`) and whether native input and focus work (`input`). One captured screen
reader command, in a browser of the bridge's own server, then proves the whole chain. Only after that
speech does an empty `tcp.connections` mean that the screen reader isn't connected. Details:
[Preflight](../agents.md#preflight).

```mermaid
sequenceDiagram
    accTitle: Preflight
    accDescr: The agent waits until the bridge is ready, opens a blank page through the Playwright CLI, brings the browser to the front and presses Insert+T with capture. If the window title is spoken, the task can start. If nothing is said, the agent checks the status for a voice connection and reports the problem.
    participant A as AI agent
    participant CLI as client CLI
    participant B as Bridge :5151
    participant SR as NVDA / JAWS<br/>+ socket voice

    A->>CLI: status --wait-ready --json
    CLI->>B: GET /api/v1/status (until bridge.state "ready")
    B-->>CLI: {"bridge": {"state": "ready"}, "tcp": {"connections": []}, "playwright": {"state": "running", "version": "1.66.1"}, "input": {…}}
    CLI-->>A: {"status": "ready", …}, exit 0 (or 1: "not-ready")
    Note over A: stop and report if input.native is unavailable<br/>or playwright isn't running (no voice connection yet is fine)
    A->>B: Playwright CLI: attach, goto about:blank (/playwright)
    A->>CLI: focus --target playwright
    CLI->>B: POST /api/v1/input/focus {"target": "playwright"}
    B-->>CLI: {"title": "about:blank - Chromium", "pid": 4242}
    A->>CLI: press Insert+T --capture --json
    CLI->>B: POST /api/v1/input/keys {"keys": "Insert+T", "capture": {}}
    alt the screen reader speaks
        SR->>B: connect with the first words, "about:blank - Chromium" (TCP :4449)
        B-->>CLI: {"status": "silent", "entries": […]}
        CLI-->>A: {"pressed": true, "status": "silent", "entries": [{"text": "about:blank - Chromium", …}], …}
        Note over A: the screen reader hears native keys<br/>and reads the browser: start the task
    else nothing is said
        CLI-->>A: {"pressed": true, "status": "no-speech", "entries": [], …}
        A->>CLI: status --json
        CLI-->>A: {"tcp": {"connections": […]}, …}
        Note over A: no connection: the screen reader doesn't speak<br/>through the socket voice, stop and report<br/>(otherwise see why the step failed)
    end
```

## The agent loop

One session per task, `focus` and a tab selection through the Playwright CLI so native keys reach
the page, a check with `Insert+Tab` that they do, then per step one of three
patterns: `press … --capture` (a keyboard operation or screen reader command: one call acts and
prints the speech it caused), **mark → press → wait → wait-silence → speech --since** (a key that
activates something, or speech that may come late), or **mark → act → wait-silence --since →
speech --since** (typing with the Playwright CLI, which doesn't go through the client). A CLI call has no
memory, so the marker is the step's starting point: `--since mark:<label>` finds it again by its
label, in the current session (`session=active`). The exit codes let the agent branch without
parsing output. Details: [Agent loop](../agents.md#agent-loop).

```mermaid
sequenceDiagram
    accTitle: The agent loop
    accDescr: The agent starts a session, opens the page, focuses the browser and checks that the focus is in the page. Then it repeats steps: a key press with captured speech, an activation with a marker and a wait for late speech, or typing followed by a wait for silence. It judges each step's speech and finally ends the session.
    participant A as AI agent
    participant CLI as client CLI
    participant B as Bridge :5151
    participant PW as Playwright server
    participant SR as NVDA / JAWS<br/>+ socket voice

    A->>CLI: session start "audit checkout page"
    CLI->>B: POST /api/v1/sessions
    CLI-->>A: session id 7, exit 0
    A->>B: Playwright CLI: attach, goto (/playwright)
    B->>PW: passthrough (the server opens a browser)
    A->>CLI: focus --target playwright
    CLI->>B: POST /api/v1/input/focus {"target": "playwright"}
    Note over B: finds the window of the server's browser,<br/>brings it to the front
    B-->>CLI: {"title": "Checkout - Chromium", "pid": 4242}
    Note over SR: the browser is the foreground window
    A->>B: Playwright CLI: tab-select (/playwright)
    B->>PW: passthrough
    Note over SR: keyboard focus is in the page
    A->>CLI: press Insert+Tab --capture --settle 500 --json
    CLI->>B: POST /api/v1/input/keys {"keys": "Insert+Tab", "capture": {"settleMs": 500}}
    SR->>B: the focused element (TCP :4449)
    CLI-->>A: the speech: it must name the page or an element of it
    loop each step
        alt keyboard operation or screen reader command
            A->>CLI: press Tab --capture --json
            CLI->>B: POST /api/v1/input/keys {"keys": "Tab", "capture": {}}
            Note over B: buffer ends at seq 119, then the key
            SR->>B: speech (TCP :4449)
            Note over B: until 500 ms quiet (by receivedAt)
            B-->>CLI: {"status": "silent", "startSeq": 119, "entries": […]}
            CLI-->>A: {"pressed": true, "status": "silent", "startSeq": 119, "entries": […], …}, exit 0 (or 1: "timeout")
        else activation, or speech that may come late
            A->>CLI: mark step-2
            CLI->>B: POST /api/v1/markers
            CLI-->>A: the marker, seq 120 (no need to keep it)
            A->>CLI: press Enter --capture --json
            CLI->>B: POST /api/v1/input/keys {"keys": "Enter", "capture": {}}
            SR->>B: speech (TCP :4449)
            CLI-->>A: the immediate speech
            A->>CLI: wait "Saved" --since mark:step-2 --timeout 15s --json
            CLI->>B: GET /api/v1/markers/latest?label=step-2&session=active
            CLI->>B: read after seq 120, then follow the stream<br/>(and read again before a timeout)
            SR->>B: "Saved" (live region, TCP :4449)
            CLI-->>A: {"status": "matched", "entry": {…}}, exit 0<br/>(or 1: {"status": "timeout", "entries": […]})
            A->>CLI: wait-silence
            CLI-->>A: exit 0 (or 1: speech didn't pause)
            A->>CLI: speech --since mark:step-2 --json
            CLI-->>A: {"entries": […], "truncated": false}
        else typing text
            A->>CLI: mark step-3
            A->>B: Playwright CLI: fill (/playwright)
            B->>PW: passthrough
            SR->>B: speech, if any (TCP :4449)
            A->>CLI: wait-silence --since mark:step-3 --first-within 5s
            CLI->>B: GET /api/v1/markers/latest?label=step-3&session=active
            CLI->>B: follow the stream after the marker: first speech<br/>within 5000 ms, then 500 ms quiet
            CLI->>B: read the buffer to confirm it
            CLI-->>A: {"status": "silent"} or {"status": "no-speech"}, exit 0
            A->>CLI: speech --since mark:step-3 --json
            CLI->>B: GET /api/v1/speech?since=…&session=active
            CLI-->>A: {"entries": […], "truncated": false}
        end
        Note over A: judge what was announced
    end
    A->>CLI: session end 7
    CLI->>B: GET /api/v1/sessions (still current?)
    CLI->>B: POST /api/v1/sessions/end?session=7
```

## Recovering from a silent step

A `press … --capture` that hears nothing (`no-speech`) almost always means the keys went
elsewhere: a dialog, a new window or the bridge console took the foreground, or keyboard focus left
the page for the browser itself. `focus` again, select the tab and repeat the step if that is
harmless; a step the screen reader is slow to announce needs a larger `--first-within` instead.
Details: [When a step fails](../agents.md#when-a-step-fails).

```mermaid
sequenceDiagram
    accTitle: Recovering from a silent step
    accDescr: A key press is answered without speech because the keys went to another window. The agent focuses the browser again. If that works, it goes back to the page and repeats the key. If no browser is open, it opens a page first. If Windows refuses the focus, it stops and reports.
    participant A as AI agent
    participant CLI as client CLI
    participant B as Bridge :5151
    participant SR as NVDA / JAWS<br/>+ socket voice

    A->>CLI: press h --capture --json
    CLI->>B: POST /api/v1/input/keys {"keys": "h", "capture": {}}
    Note over SR: the keys went to another window
    Note over B: nothing within 2000 ms (firstWithinMs)
    B-->>CLI: {"status": "no-speech", "entries": []}
    CLI-->>A: {"pressed": true, "status": "no-speech", "entries": []}, exit 0
    A->>CLI: focus --target playwright
    CLI->>B: POST /api/v1/input/focus {"target": "playwright"}
    alt window found
        B-->>CLI: 200 {"title", "pid"}
        A->>B: Playwright CLI: tab-select (/playwright)
        A->>CLI: press h --capture --json
        SR->>B: "Shipping, heading level 2"
        CLI-->>A: {"status": "silent", "entries": […]}
    else no browser of the server is open
        B-->>CLI: 404 NOT_FOUND
        CLI-->>A: {"error": {"type": "BridgeHttpError", "code": "NOT_FOUND", …}}, exit 2
        Note over A: goto a page first, then focus<br/>(still NOT_FOUND: attach again)
    else Windows refused (locked or disconnected desktop)
        B-->>CLI: 409 FOCUS_FAILED
        CLI-->>A: error object, exit 2
        Note over A: stop and report: nobody can fix it from here
    end
```

## Following speech with tail

`tail` prints each entry as it arrives until Ctrl+C, `SIGTERM` or a closed pipe. A lost connection
is reconnected without losing entries; a bridge that isn't reachable at the start is exit code `2`
([errors with `--json`](../client-cli.md#errors-with---json)). The first `GET /status` only checks that
the bridge answers; the API version comes with every answer, the stream's too
([Versioning](../http-api.md#versioning)).

```mermaid
sequenceDiagram
    accTitle: Following speech with tail
    accDescr: The tail command checks that the bridge is reachable, or exits with code 2. It then prints each entry and session event of the live stream as a JSON line. After a lost connection it reconnects and prints what was missed. It ends on Ctrl+C with code 0, or on an error a reconnect can't fix with code 2.
    participant U as Agent / person
    participant CLI as client CLI (tail --json)
    participant B as Bridge :5151

    U->>CLI: tail --json
    CLI->>B: GET /api/v1/status (is the bridge reachable?)
    alt bridge not reachable
        CLI-->>U: {"error":{"type":"BridgeUnreachableError",…}}, exit code 2
    else reachable
        CLI->>B: GET /api/v1/speech/stream
        B-->>CLI: event: entry seq 41
        CLI-->>U: {"type":"entry","entry":{…}}
        B-->>CLI: event: session
        CLI-->>U: {"type":"session","session":{…}}
        Note over CLI,B: connection lost
        CLI-->>U: stderr: reconnecting
        CLI->>B: GET /api/v1/speech/stream, Last-Event-ID: 41
        B-->>CLI: missed entries, then live
        alt error a reconnect can't fix (HTTP 4xx except 408 and 429)
            CLI-->>U: last line {"error":{"type":"BridgeHttpError",…}}, exit code 2
        else
            U->>CLI: Ctrl+C
            CLI-->>U: exit code 0
        end
    end
```
