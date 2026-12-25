# Playwright flows

Sequence diagrams of the remote browser: tests through the Playwright server, reached through the bridge's HTTP port. Details:
[Remote Playwright](../playwright-server.md).

**Contents**

1. [A test connects to the Playwright server](#a-test-connects-to-the-playwright-server)
2. [A test with the fixture, step by step](#a-test-with-the-fixture-step-by-step)
3. [A test with the Playwright fixture](#a-test-with-the-playwright-fixture)
4. [A service that isn't running](#a-service-that-isnt-running)
5. [Host and origin on the passthrough](#host-and-origin-on-the-passthrough)

## A test connects to the Playwright server

The bridge passes `/playwright` through to the Playwright server on `127.0.0.1:3000`. The browser
must be headed, or the screen reader has no window to read.

Details: [Playwright server](../playwright-server.md#playwright-server).

```mermaid
sequenceDiagram
    accTitle: A test connects to the Playwright server
    accDescr: The test connects to the bridge's Playwright path, and the bridge passes the connection to the Playwright server, which opens a visible browser. When the test focuses an element, the screen reader speaks it to the bridge, and the test reads it with a wait.
    participant T as Playwright test<br/>(remote / CI)
    participant B as Bridge :5151
    participant PW as Playwright server<br/>127.0.0.1:3000
    participant Br as Browser
    participant SR as NVDA / JAWS<br/>+ socket voice

    T->>B: WebSocket ws://vm:5151/playwright<br/>launch options: headless false
    B->>PW: same connection (path and Host rewritten)
    PW->>Br: launch Chromium / Chrome / Edge (headed)
    T->>B: page.goto(url), locator.focus()
    B->>PW: protocol messages
    PW->>Br: CDP
    Br-->>SR: focus change (accessibility API)
    SR->>B: "Submit, button" (TCP :4449)
    T->>B: GET /api/v1/speech/wait?contains=Submit (or the client library)
    B-->>T: matched: true
```

## A test with the fixture, step by step

One test as its writer sees it, and where the cursor stands after each step: everything before it
is out of the test's reach, but stays in the transcript. Details:
[What the fixture does for you](../client.md#what-the-fixture-does-for-you),
[Sessions and the transcript](../client.md#sessions-and-the-transcript),
[Asserting on what a step said](../client.md#asserting-on-what-a-step-said). The HTTP calls behind
it are in the [next diagram](#a-test-with-the-playwright-fixture).

```mermaid
sequenceDiagram
    accTitle: A test with the fixture, step by step
    accDescr: The fixture starts a session, brings the browser to the front and skips the speech this causes. Each recorded step runs its action or key press and returns the entries spoken until a pause. At the end the fixture marks a failed test, ends the session and attaches the transcript to the report.
    participant T as Your test
    participant F as Fixture
    participant B as Bridge
    participant SR as Browser +<br/>screen reader

    F->>B: start a session (named after the test)
    Note over F: cursor = session start
    F->>B: bring the browser window to the front
    B->>SR: window focus
    SR->>B: what the focus change says
    F->>B: wait until the speech pauses
    Note over F: cursor = end of that speech:<br/>the test starts clean
    T->>F: speech.record(() => focus "Name")
    F->>SR: focus the field (Playwright)
    SR->>B: "Name, edit"
    F->>B: read until the speech pauses
    B-->>F: entries
    F-->>T: entries
    Note over F: cursor = end of the step
    Note over T: expect(r.text).toMatch(/Name/)
    T->>F: recordKeys("h")
    Note over F: step "press h"<br/>(speechCaptureSteps)
    F->>B: press h, record until the speech pauses
    B->>SR: native key h
    SR->>B: "Contact, heading, level 2"
    B-->>F: entries
    Note over F: step → "Contact, heading, level 2"
    F-->>T: entries
    Note over F: cursor = end of the step
    Note over T: test ends
    opt the test failed (speechCaptureMarkFailures)
        F->>B: marker "Test failed: …" into the session
    end
    F->>B: read the session's transcript
    F->>B: end the session
    Note over F: attach the transcript to the report<br/>(speechCaptureAttach), trouble here<br/>is a warning, not a failed test
```

## A test with the Playwright fixture

The fixture checks that its Playwright matches the bridge's
([Version](../playwright-server.md#version)), connects through the bridge, brings the browser to the front (the bridge finds the
window by a title marker; where it can't, a native click on the page content, then a reload), moves
the cursor past what that said, and wraps every test in a session. Details: [Playwright fixture](../client.md#playwright-fixture),
[Bringing the browser to the front](../native-input.md#bringing-the-browser-to-the-front).

```mermaid
sequenceDiagram
    accTitle: A test with the Playwright fixture, as requests
    accDescr: The fixture checks the Playwright version, connects, starts a session and focuses the browser window, with a click as the fallback. It reads the speech of each recorded step. After the test it checks that the session is still its own, marks a failure, reads the transcript and ends the session.
    participant R as Playwright runner<br/>(workers: 1)
    participant F as speech fixture
    participant B as Bridge :5151
    participant Br as Browser on the VM

    R->>F: test "form › form fields are announced"
    F->>B: GET /api/v1/status
    Note over F: playwright.version: another major or minor<br/>than here fails with PlaywrightVersionError
    F->>B: connect ws://vm:5151/playwright (headless false)
    F->>B: POST /api/v1/sessions {name: test title path, run: run label}
    B-->>F: session, cursor = startSeq
    F->>Br: document.title = "sr-focus-k3x9"
    F->>B: POST /api/v1/input/focus {"target": "playwright", "title": "sr-focus-k3x9"}
    alt window found
        B-->>F: 200 {"title", "pid"}
        F->>Br: put the page title back
    else 404 or 409 INPUT_DISABLED (a browser the bridge can't find)
        F->>B: POST /api/v1/input/click (top-left corner of the page content)
        F->>Br: reload the page
    end
    F->>B: GET /speech + stream until the speech pauses
    Note over F: cursor = end: the test doesn't see what the focusing said
    R->>F: speech.record(() => page action)
    F->>Br: the page action
    F->>B: GET /speech + stream until the speech pauses (see the SSE flows)
    B-->>F: entries
    F-->>R: entries, cursor = end
    R->>F: test ends
    F->>B: GET /api/v1/sessions (still the current session?)
    Note over F: if not: annotation speech-session-lost,<br/>another client's session keeps running
    opt the test failed and the session is still its own
        F->>B: POST /api/v1/markers "Test failed: …"
    end
    F->>B: GET /api/v1/speech?session=id (transcript for the report)
    F->>B: POST /api/v1/sessions/end?session=id
    Note over F: a failure of any of these is a warning,<br/>never a failed test
```

## A service that isn't running

While a service is disabled, starting (installing), crashed or failed, its path answers
`503 SERVICE_UNAVAILABLE` in the API's error format. Speech capture and the API keep working.
Details: [Child service crashes](../operations.md#child-service-crashes).

```mermaid
sequenceDiagram
    accTitle: A service that isn't running
    accDescr: A connection to the Playwright server while it is starting is answered with 503. The client reads the status until Playwright is running and the bridge is ready, then connects successfully.
    participant T as Test / agent
    participant B as Bridge :5151

    T->>B: ws://vm:5151/playwright
    B-->>T: 503 SERVICE_UNAVAILABLE (playwright is starting)
    T->>B: GET /api/v1/status
    B-->>T: playwright.state: "starting", bridge.state: "starting"
    Note over T: client: waitForReady() / CLI: status --wait-ready
    T->>B: GET /api/v1/status
    B-->>T: playwright.state: "running", bridge.state: "ready"
    T->>B: ws://vm:5151/playwright
    B-->>T: 101 Switching Protocols
```

## Host and origin on the passthrough

The proxied paths follow the API's [Host and origin](../security.md#host-and-origin) rules, plus a
stricter `Origin` check: a request from a web page with a foreign `Origin` is refused, even a read.

```mermaid
sequenceDiagram
    accTitle: Host and origin on the passthrough
    accDescr: A web page from a foreign origin, or a request with a host name that isn't allowed, gets 403 from the bridge and never reaches the Playwright server.
    participant P as Web page in some browser
    participant B as Bridge :5151
    participant PW as Playwright server

    P->>B: WebSocket /playwright (Origin: https://evil.example)
    B-->>P: 403 FORBIDDEN (never reaches the server)
    P->>B: GET /playwright (Host: name not in allowedHosts)
    B-->>P: 403 FORBIDDEN
```
