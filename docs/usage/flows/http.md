# HTTP flows

Sequence diagrams of the plain HTTP calls: reading, waiting, sessions, markers, config and the
errors on the way. The rules behind them are in the [HTTP API](../http-api.md); the
[test client](../client.md) wraps all of these calls.

**Contents**

1. [Read speech page by page](#read-speech-page-by-page)
2. [Wait for output: match](#wait-for-output-match)
3. [Wait for output: timeout](#wait-for-output-timeout)
4. [One session per test](#one-session-per-test)
5. [Two clients share the screen reader](#two-clients-share-the-screen-reader)
6. [A marker as a starting point](#a-marker-as-a-starting-point)
7. [Clear the buffer](#clear-the-buffer)
8. [Change the configuration](#change-the-configuration)
9. [Rejected requests](#rejected-requests)
10. [Version check on every answer](#version-check-on-every-answer)

## Read speech page by page

`GET /speech` returns at most `limit` entries after `since`. `hasMore` says that more follow: ask
again with the last `seq` as `since`. Details: [Endpoints](../http-api.md#endpoints).

```mermaid
sequenceDiagram
    accTitle: Read speech page by page
    accDescr: The client reads the first 1000 entries and is told that there are more. It reads again after the last entry it has and gets the rest. The last sequence number is where its next read starts.
    participant C as Client
    participant B as Bridge :5151

    C->>B: GET /api/v1/speech?since=0&limit=1000
    B-->>C: 200 entries seq 1..1000, hasMore: true, truncated: false
    C->>B: GET /api/v1/speech?since=1000&limit=1000
    B-->>C: 200 entries seq 1001..1420, hasMore: false
    Note over C: the last seq (1420) is the since of the next read
```

## Wait for output: match

`GET /speech/wait` first looks through the buffer after `since`, so speech that arrived before the
request is found too, then waits for new entries. Details: [Endpoints](../http-api.md#endpoints).

```mermaid
sequenceDiagram
    accTitle: Wait for output: match
    accDescr: The first wait is answered at once, because the buffer already has a matching entry. The second one stays open until the screen reader says the text and is then answered with the new entry.
    participant SR as NVDA / JAWS<br/>+ socket voice
    participant B as Bridge :5151
    participant C as Client

    SR->>B: "Submit, button" (TCP :4449) → seq 41
    C->>B: GET /api/v1/speech/wait?contains=Submit&since=40&timeoutMs=5000
    Note over B: buffer after seq 40 already has a match
    B-->>C: 200 matched: true, entry seq 41
    C->>B: GET /api/v1/speech/wait?contains=Name&since=41&timeoutMs=5000
    Note over B: no match yet, the request stays open
    SR->>B: "Name, edit, blank" → seq 42
    B-->>C: 200 matched: true, entry seq 42
```

## Wait for output: timeout

A timeout is an answer, not an error: `200` with `matched: false`, the last 1000 entries seen after
`since` and how many earlier ones were left out (`omitted`). Details:
[Endpoints](../http-api.md#endpoints).

```mermaid
sequenceDiagram
    accTitle: Wait for output: timeout
    accDescr: The client waits for a text that doesn't come. Two other phrases arrive, and after 5 seconds the bridge answers with matched false and those two entries.
    participant SR as NVDA / JAWS<br/>+ socket voice
    participant B as Bridge :5151
    participant C as Client

    C->>B: GET /api/v1/speech/wait?contains=Submit&since=40&timeoutMs=5000
    SR->>B: "Name, edit, blank" → seq 41
    SR->>B: "Email, edit" → seq 42
    Note over B: 5 s pass without a match
    B-->>C: 200 matched: false, entries seq 41..42, omitted: 0
    Note over C: the client library doesn't use this endpoint:<br/>its waits follow the stream (see the SSE flows)
```

## One session per test

A session groups the speech of one test or agent task. Its `startSeq` is the `since` that reads it
from its start; `session=current` limits reads and waits to it. Details:
[Sessions](../speech-capture.md#sessions).

```mermaid
sequenceDiagram
    accTitle: One session per test
    accDescr: The client starts a session, waits for and reads the speech of the current session, and ends it by its id. What is said during the session carries its id, and speech after the end belongs to no session.
    participant SR as NVDA / JAWS<br/>+ socket voice
    participant B as Bridge :5151
    participant C as Client

    C->>B: POST /api/v1/sessions {"name": "checkout test", "run": "nightly-42"}
    B-->>C: 201 session id 7 (shortened), startSeq 339, replaced: null
    SR->>B: "Checkout, heading level 1" → seq 340, sessionId 7
    C->>B: GET /api/v1/speech/wait?contains=Checkout&since=339&session=current
    B-->>C: 200 matched: true, entry seq 340
    C->>B: GET /api/v1/speech?since=339&session=current
    B-->>C: 200 entries of session 7
    C->>B: POST /api/v1/sessions/end?session=7
    B-->>C: 200 {"ended": session 7}<br/>({"ended": null} if another one is current)
    SR->>B: "Desktop" → seq 341, sessionId null
```

## Two clients share the screen reader

One screen reader means one current session. A second client's session is not refused: it ends the
first one, the bridge logs a warning, and the answer names the session it replaced. Details:
[Clients](../http-api.md#clients).

```mermaid
sequenceDiagram
    accTitle: Two clients share the screen reader
    accDescr: Client A starts a session. When client B starts its own, the bridge ends A's session, logs a warning and tells B what it replaced. A's speech now lands in B's session, so screen reader tests have to run one after the other.
    participant A as Client A<br/>(X-SR-Speech-Client: ci pid 1)
    participant B as Bridge :5151
    participant C2 as Client B<br/>(X-SR-Speech-Client: ci pid 2)

    A->>B: POST /api/v1/sessions {"name": "test 1"}
    B-->>A: 201 session 7, replaced: null
    C2->>B: POST /api/v1/sessions {"name": "test 2"}
    Note over B: session 7 ends, the log warns that<br/>session 8 (ci pid 2) replaced session 7 (ci pid 1)
    B-->>C2: 201 session 8, replaced: session 7
    Note over A: A's speech now lands in session 8:<br/>run screen reader tests serially
```

## A marker as a starting point

A marker is an entry in the timeline. Its `seq` is a `since` that starts right after it. Markers
never match a wait. Details: [Endpoints](../http-api.md#endpoints).

```mermaid
sequenceDiagram
    accTitle: A marker as a starting point
    accDescr: The client adds a marker and gets its sequence number, 50. After the screen reader has spoken, it reads the speech after 50 and gets only what came after the marker.
    participant SR as NVDA / JAWS<br/>+ socket voice
    participant B as Bridge :5151
    participant C as Client

    C->>B: POST /api/v1/markers {"label": "step 3"}
    B-->>C: 201 entry kind: marker, seq 50
    SR->>B: "Next, link" → seq 51
    C->>B: GET /api/v1/speech?since=50
    B-->>C: 200 entries seq 51.. (markers included)
```

## Clear the buffer

`DELETE /speech` is a global wipe for manual use: all entries and all ended sessions go, the current
session stays current and empty. `seq` keeps rising. Tests and agents start a session instead.
Details: [Sessions](../speech-capture.md#sessions).

```mermaid
sequenceDiagram
    accTitle: Clear the buffer
    accDescr: The client deletes all speech. The bridge removes the buffer and the ended sessions, keeps the current session and goes on counting. It answers 204 and sends a clear event to the readers of the live stream.
    participant B as Bridge :5151
    participant C as Client
    participant S as SSE readers

    C->>B: DELETE /api/v1/speech
    Note over B: buffer and ended sessions removed,<br/>current session stays, seq not reset
    B-->>C: 204
    B-->>S: event: clear
```

## Change the configuration

`PUT /config` checks the whole patch, and saves it. The settings take effect on the next start. Details:
[Changing settings](../configuration.md#changing-settings).

```mermaid
sequenceDiagram
    accTitle: Change the configuration
    accDescr: The client sends a patch. An invalid value or unknown setting is answered with 400, an unusable config file with 409, and neither changes anything. A valid patch is saved to the file and applies on the next start.
    participant C as Client
    participant B as Bridge :5151
    participant F as config.json

    C->>B: PUT /api/v1/config {"buffer": {"maxEntries": 50000}, "tcp": {"port": 4450}}
    alt a value is invalid or a setting unknown
        B-->>C: 400 INVALID_REQUEST, details.field (nothing changed)
    else the config file can't be used or written
        B-->>C: 409 CONFIG_FILE_UNUSABLE, details.file (nothing changed)
    else valid
        B->>F: save the file's settings + the patch
        Note over B: the running bridge keeps its settings,<br/>the next start uses them
        B-->>C: 200 config for the next start
    end
```

## Rejected requests

Every error has the same body (`error.code`, `message`, `details`). Details:
[Errors](../http-api.md#errors), [Requests](../http-api.md#requests),
[Host and origin](../security.md#host-and-origin).

```mermaid
sequenceDiagram
    accTitle: Rejected requests
    accDescr: An unknown host or a foreign origin gets 403. Asking for the current session when there is none gets 404. An invalid limit or an empty session value gets 400 with the field's name. A wait that is open when the bridge stops gets 503.
    participant C as Client
    participant B as Bridge :5151

    C->>B: GET /api/v1/speech (Host: unknown.example)
    B-->>C: 403 FORBIDDEN (host not allowed)
    C->>B: POST /api/v1/markers (Origin: https://other.page)
    B-->>C: 403 FORBIDDEN (foreign origin)
    C->>B: GET /api/v1/speech?session=current (no session current)
    B-->>C: 404 NOT_FOUND
    C->>B: GET /api/v1/speech?limit=0
    B-->>C: 400 INVALID_REQUEST, details.field: limit
    C->>B: DELETE /api/v1/speech?session= (an empty variable)
    B-->>C: 400 INVALID_REQUEST, details.field: session (nothing wiped)
    C->>B: GET /api/v1/speech/wait?contains=x
    Note over B: Ctrl+C on the VM, bridge stops
    B-->>C: 503 SERVICE_UNAVAILABLE
```

## Version check on every answer

Every answer under `/api/v1` (errors and the SSE stream included) carries the API version in the
`X-SR-Speech-Api-Version` header. The client checks it before it reads the body, so it needs no
extra request. Another major version stops it; another minor version works as far as the bridge
has what a call needs (a bridge refuses a field it doesn't know with a `400`).
Details: [Versioning](../http-api.md#versioning).

```mermaid
sequenceDiagram
    accTitle: Version check on every answer
    accDescr: The client library compares the API version header of each answer with its own. With the same major version it reads the body, with another one it throws an error. A field that an older bridge doesn't know is refused with 400 before any key is sent.
    participant T as Test / CLI
    participant C as Client library
    participant B as Bridge :5151

    T->>C: waitForOutput("Submit")
    C->>B: GET /api/v1/speech?since=…
    B-->>C: 200, X-SR-Speech-Api-Version: 1.28
    alt same major version
        Note over C: read the body
    else other major version (e.g. "2.0")
        C-->>T: IncompatibleBridgeError (CLI: exit code 2)
    end
    T->>C: pressKeys("a", { mark: false }) against API 1.33
    C->>B: POST /api/v1/input/keys {keys, mark: false}
    B-->>C: 400 INVALID_REQUEST (unknown field mark), no key sent
    C-->>T: BridgeHttpError
```
