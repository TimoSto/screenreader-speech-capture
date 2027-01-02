# HTTP API

The bridge's REST + SSE interface. Tests and agents usually use the [client](client.md) instead.

Flows: [HTTP](flows/http.md), [live feed (SSE)](flows/sse.md), [truncation](flows/truncation.md).

Machine-readable spec: [`openapi.yaml`](openapi.yaml)
(OpenAPI 3.1, the endpoints the bridge serves today).

Base URL: `http://<vm>:5151/api/v1`. All responses are JSON unless noted otherwise. Errors use one
format for every endpoint (see [Errors](#errors)).

## Data model

```jsonc
// SpeechEntry
{
  "seq": 1794641987742,                  // increasing: survives clear, keeps rising across restarts
  "kind": "speech",                      // "speech" | "marker"
  "text": "Submit, button",
  "receivedAt": "2026-11-07T14:03:12.345Z",
  "source": "tcp",                       // "tcp" | "api" (markers)
  "voice": "ssc5000",                    // tcpHeader of the sending voice, null if not set
  "connectionId": 3,                     // TCP connection that delivered it
  "sessionId": 1794641987000,            // session that was current, null outside any session
  "level": "info"                        // "info" | "error": a marker reporting a failure (since API 1.37)
}

// Session (see Sessions in speech-capture.md)
{
  "id": 1794641987000,                   // increasing, also across restarts (since API 1.29)
  "name": "form › submit button is announced",
  "run": "2026-11-12T09:30:00Z",         // optional label that groups sessions, null if not set
  "client": "ci-runner pid 4242",        // X-SR-Speech-Client of the starter, null if not sent (since API 1.10)
  "startedAt": "2026-11-12T09:31:04.120Z",
  "endedAt": null,                       // set when the session ends, null while it is current
  "startSeq": 339,                       // last seq before the session started (since API 1.9)
  "firstSeq": 340,                       // first and last entry still in the buffer, null if none
  "lastSeq": 342,
  "entries": 3,                          // entries of this session still in the buffer
  "errorMarkers": 0                      // error markers among them, e.g. a failed test (since API 1.37)
}
```

A [session](speech-capture.md#sessions) groups the entries of one test or agent task. Only one is
current at a time. The `session` parameter of the speech endpoints takes an `id`, `current`,
`active`, or `none` for the entries recorded outside any session (`sessionId: null`, since API 1.5).
`current` means the session that is current when the request arrives: a wait or stream stays on
it when a later session starts (a stream learns about that from the `session` event). `current`
while no session is current, or an `id` this bridge run never gave out, answers `404 NOT_FOUND`.
`active` (since API 1.23) is `current` when a session is current, and otherwise no filter at all
(every entry; on `DELETE /speech`, everything), never a 404: "the speech of the task in progress,
whether or not it started a session", in one request. An
ended session whose entries have all left the buffer is not an error: it just has no entries.

`seq` and session ids keep rising across bridge restarts: the first entry and the first session of
a run get the run's start time in milliseconds (`bridge.startedAt`), and each one after them the
next number. So a number from an earlier run is never given out again (session ids since API 1.29;
before, they started at 1 with every run):

- `since` or `Last-Event-ID` with a `seq` of an earlier run reads the new run from its start. The
  old run's entries are gone, so the answer is `truncated` (since API 1.29). `since=0` reads
  everything there is and is not.
- A `since` or `Last-Event-ID` above every `seq` the bridge has handed out comes from a run whose
  clock was ahead of this one's. It reads from the start and is `truncated`, the same for the list,
  the stream and the wait (since API 1.42; the stream since 1.12).
- A session id of an earlier run answers `404 NOT_FOUND`.

## Requests

Nothing in a request is ignored (since API 1.25). A typo or an empty shell variable would otherwise
change what the request does: `DELETE /speech?session=` would wipe everything. Under `/api/v1`, each
of these answers `400 INVALID_REQUEST` ([Errors](#errors)), and nothing is done:

| Refused | `details.field` |
|---|---|
| a query parameter the [endpoint](#endpoints) doesn't list | the parameter |
| a query parameter without a value (`?session=`, `?session`) or given twice | the parameter (`query` if it has no name) |
| a field the JSON body doesn't have, also inside an object | its path (`capture.quietFor`) |
| a body that isn't a JSON object | `body` |
| a body on an endpoint that takes none, such as `DELETE /speech` or `POST /sessions/end` | `body` |

The `message` of an unknown parameter or field names the ones the endpoint takes. An unknown
endpoint stays `404`. This doesn't apply to the paths outside `/api/v1`
([Playwright server](#playwright-server), the web UI).

## Endpoints

| Method & path | Description |
|---|---|
| `GET /api/v1/speech?since=<seq>&limit=<n>&session=<id>` | List speech entries and markers with `seq > since` (oldest first). `since` defaults to `0`, `limit` to `1000` (max `10000`). Response: `{ "entries": [...], "truncated": false, "hasMore": false }`. `truncated` is `true` when entries after `since` are missing: dropped because the buffer was full, or `since` is from [another run](#data-model) (since API 1.29). `hasMore` is `true` when more entries follow: ask again with the last entry's `seq` as `since`. `session` (an `id`, `current`, `active` or `none`) returns only that session's entries; `truncated` then only counts dropped entries of that session (and a `since` of another run). For an ended session with no entries left in the buffer it can also be `true` when only later sessions lost entries. |
| `DELETE /api/v1/speech?session=<id>` | Without `session`: wipe the buffer and all ended sessions (`204`, no body). The current session stays current. Tests and agents start a session instead (see [Sessions](speech-capture.md#sessions)). With `session` (the current session's `id`, `current`, `active` or `none`; since API 1.17): drop only that scope's entries and markers. The session keeps running, empty. `400` for an ended session (delete it with `DELETE /sessions`), `404` for `current` with none current or an id this run never gave out. |
| `GET /api/v1/speech/stream?session=<id>` | Server-Sent Events: without `Last-Event-ID`, a `position` event first (`data: {}`, its `id` is the highest `seq` handed out so far, also counting dropped and cleared entries; since API 1.12), so a client whose connection drops before its first entry reconnects with it and loses nothing; one `entry` event per new entry (event `id` = `seq`), a `clear` event after a clear (its data is `{}`, or `{ "sessionId": 3 }` / `{ "sessionId": null }` after a clear of one scope, since API 1.17), and a `session` event (data: the `Session`) when a session starts or ends. `session` (an `id`, `current`, `active` or `none`) limits `entry` events to that session; `session` events are always sent, and `clear` events unless they only cleared another scope. A `clear` sent while a client wasn't connected is not repeated: what it showed before the clear stays until it reads again. A reconnect with `Last-Event-ID` first gets the entries it missed from the buffer, preceded by a `truncated` event if some of them were already dropped because the buffer was full. After a bridge restart it goes on with the new run, also preceded by `truncated` (since API 1.29), which comes again with every reconnect until an entry of the new run arrives. A `Last-Event-ID` above every `seq` the bridge has handed out (after the clock went back) gets `truncated`, then the whole buffer (since API 1.12). The replay follows the client's reading speed; if entries are dropped while it runs, another `truncated` event comes at that point, and `clear` and `session` events that happen meanwhile come between the replayed entries. A `: ping` comment every 15 s keeps the connection open. A client that stops reading live events is disconnected once more than 1 MiB is waiting for it; it reconnects with `Last-Event-ID`. |
| `GET /api/v1/speech/wait?contains=<text>&since=<seq>&timeoutMs=<n>` | Long-poll until a speech entry with `seq > since` matches (also if it arrived before the request). `regex=<pattern>` can be used instead of `contains` (1 to 500 characters; it runs on every new entry, so a pattern that backtracks badly, such as `(a+)+$`, is slow and holds up the capture while it runs). `contains` compares in Unicode NFC (since API 1.44). `normalize=1` ignores case and extra whitespace and runs a regular expression against that normalized text in NFC without changing the pattern. Without it, `regex` tests the original text. The returned entry always keeps its original text. `session=<id>\|current\|active\|none` only matches that session's entries. Markers never match. `since` defaults to `0`, `timeoutMs` to `5000` (max `300000`). A `since` of [another run](#data-model) searches this run from its start: the answer doesn't say that speech is gone. Always `200`: `{ "matched": true, "entry": {...} }`, or on timeout `{ "matched": false, "entries": [...], "omitted": 0 }` with the last 1000 entries seen after `since` and how many earlier ones were left out (`omitted`, since API 1.11). The buffer is looked through in steps, so a long one doesn't hold up speech capture. `timeoutMs` counts from when the speech already buffered has been looked through, so even `0` finds a match there, and a long buffer can make the answer take longer than `timeoutMs`. A timeout is an expected answer, not an error (a `408` would make browsers and proxies repeat the request). |
| `POST /api/v1/markers` `{ "label": "step 3", "level": "info" }` | Insert a marker into the timeline (shown in the UI, returned in lists). `level` is optional: `error` marks a failure, such as the [failed test](client.md#sessions-and-the-transcript) the Playwright fixture marks; the UI shows it as an error and its session counts it in `errorMarkers` (since API 1.37; an older bridge answers `400` with `field: level`). Requires `content-type: application/json` (a web page can't send that cross-origin without a CORS preflight). Returns `201` with the new entry. |
| `GET /api/v1/markers/latest?label=step%203&session=<id>\|current\|active\|none` | The newest marker whose text is `label` (trimmed, compared exactly), in the session's scope or in all entries (since API 1.20). Always `200`: `{ "marker": {...} }`, or `{ "marker": null }` when there is none (also when it was dropped or cleared). Its `seq` is the `since` to read the step from. `400` for a missing or empty label, `404` for an unknown session. |
| `POST /api/v1/sessions` `{ "name": "checkout test", "run": "nightly-42" }` | Start a [session](speech-capture.md#sessions): it becomes current and the previous one ends. `name` is required, `run` optional (both trimmed, not empty, at most 1000 characters). Requires `content-type: application/json`. Returns `201` with the new `Session`; its `startSeq` is the `since` that reads it from its start. If another client's session was current (see [Clients](#clients)), it is not refused: the bridge logs a warning and the answer has that session in `replaced` (otherwise `null`, since API 1.10). With `"replace": false` (since API 1.46) it only starts if no session is current, whoever started that one; otherwise nothing changes and the answer is `409 SESSION_RUNNING`. |
| `POST /api/v1/sessions/end?session=<id>` | End the current session (`204`). Entries after this have `sessionId: null`. Does nothing if no session is current. Ending another client's session is logged as a warning. With `session` (an `id`, since API 1.27), end it only if it has that id, and say what happened: `200 { "ended": Session }`, or `{ "ended": null }` when that session is not current and nothing was ended. `404` for an id this run never gave out, also one from [before a restart](#data-model) (since API 1.29). |
| `DELETE /api/v1/sessions?session=<id>` | Delete an ended session and its entries (`204`, since API 1.16). `400` for the current session (end it first) and for `current` or `none`, `404` for an id this run never gave out. A session of this run that is already gone is not an error. Sends no event. |
| `GET /api/v1/sessions` | `{ "sessions": [...], "currentId": 7, "outsideEntries": 12 }`: the sessions that still have entries in the buffer, plus the current one, newest first. `currentId` is `null` when no session is current. `outsideEntries` counts the entries in the buffer outside any session, the ones `session=none` reads (since API 1.15). |
| `POST /api/v1/input/click` `{ "x": 640, "y": 12, "button": "left" }` | Native mouse click at screen coordinates (physical pixels), [marked in the speech log](native-input.md#markers-in-the-speech-log) unless `"mark": false` (since API 1.34). See [Native input](native-input.md). `200 { "window": { "title", "pid" } }`, the [window that was in front](native-input.md#which-window-received-the-input) (since API 1.31; before, `204`); when the body has `capture` also the speech it caused (since API 1.19, see [Capturing the speech an input causes](native-input.md#capturing-the-speech-an-input-causes)). |
| `POST /api/v1/input/focus` `{ "target": "playwright", "title": "sr-focus-…" }` | Bring a window of a browser the bridge started to the front (since API 1.21): the front-most window of the Playwright server's process tree, with `title` one whose title contains it. `200 { "title", "pid" }`; `404` no such window; `409 INPUT_DISABLED` (not Windows, `koffi` missing) or `FOCUS_FAILED`. See [Bringing the browser to the front](native-input.md#bringing-the-browser-to-the-front). A focus that worked is [marked in the speech log](native-input.md#markers-in-the-speech-log) (since API 1.34). |
| `POST /api/v1/input/keys` `{ "keys": "Insert+T" \| ["h", "h"], "delayMs": 50 }` | Native key presses: one chord, or a sequence with `delayMs` between them. Answer, `capture` and `mark` as for `click`. With `"expectedTarget": "playwright"` (since API 1.32) a chord is only sent while a window of that browser is in front, else `409 WRONG_WINDOW` ([Requiring a target window](native-input.md#requiring-a-target-window)). |
| `GET /api/v1/config` / `PUT /api/v1/config` | Read or update the configuration. `PUT` takes any subset as `application/json`, saves it to the config file and answers with the configuration the next start will use; `GET` answers with the one in use, and `GET ?view=saved` (since API 1.18) with the one the next start will use, so a client can tell a setting that is saved but not applied yet (it differs between the two views). A saved setting takes effect on the next start of the bridge. See [Changing settings](configuration.md#changing-settings). |
| `GET /api/v1/config/overrides` | The settings a flag or environment variable sets (since API 1.18): `{ "overrides": { "tcp.port": "--tcp-port" } }`, empty if none. They win over the config file on every start, so saving them has no effect. |
| `GET /api/v1/status` | Bridge and API version, when the bridge started (`startedAt`), state (`starting` / `ready` / `stopping`; `ready` means [startup finished](operations.md#startup), not that everything works), TCP connections, when speech last arrived (`tcp.lastSpeechAt`, since 1.33), buffer size and [latest issued sequence number](speech-capture.md#buffer) (`buffer.headSeq`, since API 1.43), Playwright server's process state, version and last error (`lastError`, since 1.33), current session, whether native input and focus work on this machine (`input`, since 1.24). |

`GET /api/v1/status` example:

```jsonc
{
  "bridge": {
    "version": "0.3.0",
    "apiVersion": "1.46",
    "state": "ready",
    "startedAt": "2026-11-07T14:00:58.000Z"
  },
  "tcp": {
    "listening": true,
    "host": "127.0.0.1",
    "port": 4449,
    "encoding": "windows-1252",
    "connections": [{ "id": 3, "voice": null, "connectedAt": "2026-11-07T14:01:02.000Z" }],
    "lastSpeechAt": "2026-11-07T14:03:12.345Z"
  },
  "buffer": { "size": 120, "maxEntries": 10000, "firstSeq": 223, "lastSeq": 342, "headSeq": 342 },
  "playwright": { "state": "running", "version": "1.66.1", "port": 3000, "restarts": 0, "exitCode": null, "lastError": null },
  "session": { "current": { "id": 7, "name": "checkout test", "run": null, "client": null, "startedAt": "2026-11-07T14:02:55.000Z", "endedAt": null, "startSeq": 339, "firstSeq": 340, "lastSeq": 342, "entries": 3, "errorMarkers": 0 }, "count": 12 },
  "input": {
    "native": { "available": true, "backend": "robotjs", "reason": null },
    "focus": { "available": true, "backend": "koffi", "reason": null }
  }
}
```

## Playwright server

The HTTP port also leads to the Playwright server (`ws://<bridge>:5151/playwright`), outside
`/api/v1`. The bridge passes those requests through, with the access rules of the API plus a
stricter `Origin` check, and answers `503 SERVICE_UNAVAILABLE` while the server is disabled or not
running. See
[Remote Playwright](playwright-server.md).

## Clients

A client may name itself with the `X-SR-Speech-Client` request header (since API 1.10; the
library sends `<host> pid <process id>`, the CLI `<host> cli`, or both what
[`SR_SPEECH_CLIENT_NAME`](client-api.md#client-name) says). The bridge stores it as the
session's `client`. One screen reader means one current session, so when a client starts or ends
a session another client started, the bridge doesn't refuse: it logs a `[bridge]` warning and
`POST /sessions` returns the replaced session in `replaced`. Without the header the client is
unknown (`null`); replacing an unknown client's session as an unknown client is not warned about
([decisions](../implementation/decisions.md#sessions-warn-instead-of-locking)). To end only its
own session, a client passes its id to `POST /sessions/end`; to start one without ending any, it
sends `"replace": false` to `POST /sessions`.

## curl examples

```bash
VM=http://my-test-vm:5151

curl -X POST $VM/api/v1/sessions -H 'content-type: application/json' -d '{"name":"checkout test"}'
curl "$VM/api/v1/speech?session=current"
curl "$VM/api/v1/speech/wait?contains=Submit%2C%20button&timeoutMs=5000"
curl -N $VM/api/v1/speech/stream
curl -X POST $VM/api/v1/sessions/end
curl -X POST "$VM/api/v1/sessions/end?session=7"   # only if session 7 is the current one
curl -X DELETE "$VM/api/v1/sessions?session=7"   # delete one ended session
curl -X DELETE "$VM/api/v1/speech?session=current"   # clear the current session's speech, keep it running
curl -X DELETE $VM/api/v1/speech   # wipe everything
curl -X POST $VM/api/v1/input/keys -H 'content-type: application/json' -d '{"keys":"Insert+T"}'
```

For tests and agents, the [test client](client.md) wraps these endpoints.

## Errors

Every error response has the same body:

```jsonc
{
  "error": {
    "code": "INVALID_REQUEST",         // stable, machine-readable
    "message": "limit: must be an integer from 1 to 10000",
    "details": { "field": "limit" }    // optional, depends on the code
  }
}
```

| HTTP status | `code` | When |
|---|---|---|
| `400` | `INVALID_REQUEST` | Bad query or body (unknown key name, invalid regex, invalid config value), also anything the endpoint wouldn't read ([Requests](#requests)). `details.field` names the field. |
| `403` | `FORBIDDEN` | The `Host` header names a host the bridge doesn't answer to, a `POST` / `PUT` / `DELETE` comes from another page's `Origin`, or a browser sent the request for another site's page (`Sec-Fetch-Site`) ([Host and origin](security.md#host-and-origin)). Since API 1.5. |
| `404` | `NOT_FOUND` | Unknown endpoint, or something a request names doesn't exist. `details` says which: `endpoint`, the method and path (since API 1.28; for a WebSocket path since 1.35); `session`, the id of a [session](#endpoints) this run never gave out, or `current` when none is current (since 1.35); `target`, whose [browser window](native-input.md#bringing-the-browser-to-the-front) is missing (since 1.35). |
| `409` | `INPUT_DISABLED` | Native input endpoint called, but the bridge couldn't load `@jitsi/robotjs`. For `/input/focus` and the keys [numpad Enter and Divide](native-input.md#numpad-keys): not on Windows, or `koffi` couldn't be loaded. |
| `409` | `FOCUS_FAILED` | `POST /input/focus` found the window, but Windows refused to bring it to the front (a locked desktop, an elevated window in front). Since API 1.21. |
| `409` | `WRONG_WINDOW` | Keys with an `expectedTarget`, and a window of that browser wasn't in front or the bridge couldn't tell. Part of a sequence may have been sent: `details.sentChords` ([Requiring a target window](native-input.md#requiring-a-target-window)). Since API 1.32. |
| `409` | `CONFIG_FILE_UNUSABLE` | `PUT /config` can't use the [config file](configuration.md#changing-settings): it can't be read, is not valid JSON, has an invalid setting or can't be written. `message` says why, `details.file` is the file on the bridge's machine, and `details.field` names the setting or section if one in the file is invalid. The same request fails until the cause is fixed. Since API 1.41 (before: `503 SERVICE_UNAVAILABLE`). |
| `409` | `SESSION_RUNNING` | `POST /sessions` with `"replace": false` while a session is current. `details.session` is its id. Nothing was started or ended. Since API 1.46. |
| `413` | `PAYLOAD_TOO_LARGE` | The JSON body is larger than 1 MiB. `details.field` is `body`. Since API 1.36 (before: `400 INVALID_REQUEST`). |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | An endpoint that takes a body was called without `content-type: application/json`. `details.field` is `content-type`. Since API 1.36 (before: `400 INVALID_REQUEST`). |
| `503` | `SERVICE_UNAVAILABLE` | The bridge is shutting down (for example a pending `wait`, a new stream, or input, of which part [may have been sent](native-input.md#when-the-client-gives-up)). |
| `500` | `INTERNAL` | Anything else. The bridge log has the details. |

New codes may be added in minor versions. Clients must handle unknown codes as errors of their HTTP
status.

## Versioning

- What the versions promise, for the API and everything else: [Compatibility promise](compatibility.md). The exceptions below happened before 1.0.0 and stop there.
- All paths start with **`/api/v1`**. A breaking change to the API gets a new prefix (`/api/v2`).
  For a while, the bridge may serve both.
- `GET /api/v1/status` returns `bridge.version` (the package version) and `bridge.apiVersion`
  (`<major>.<minor>` of the API). Minor versions only add things (endpoints, fields, error codes).
  There are exceptions: 1.7, 1.8 and 1.13 removed things, 1.25 started to
  [refuse unknown input](#requests), 1.26 to
  [cancel input whose client left](native-input.md#when-the-client-gives-up), 1.31 made the
  input endpoints answer `200` instead of `204` without `capture`, 1.36 answers `415` to a
  body that isn't declared as JSON and `413` to one over 1 MiB, instead of `400`, and 1.38 answers
  `503` instead of `500` to a `PUT /config` that can't use the config file (1.39 also if it can't write it). 1.40 removed Playwright MCP, and with it `mcp` from the status, the config and the browser targets: a client up to 0.16 refuses that status, so update it with the bridge. 1.41 answers `409 CONFIG_FILE_UNUSABLE` instead of `503` to such a `PUT /config`. 1.42 reads a `since` above every `seq` from the start in
  `GET /speech` and `GET /speech/wait`. So a bridge from 1.25 on answers `400` to a parameter or field
  of a later minor version, instead of silently leaving it out. A bridge before 1.25 does leave it
  out: it answers success and does what it would without it (so a `DELETE /speech?session=` before
  1.17 wipes the whole buffer).
- Since API 1.44, `GET /speech/wait` compares `contains` in Unicode NFC, even without `normalize`.
  With `normalize=1` it also uses NFC for the text a regular expression runs on.
  The pattern and the returned speech keep their original spelling.
- Since API 1.45, clearing the speech or a full buffer takes nothing out of a
  [capture](native-input.md#capturing-the-speech-an-input-causes), so its `truncated` is always `false`.
- **The answers are frozen** within a major version: a field keeps its type and limits, and a
  client refuses an answer that doesn't match them. The limits of the settings (`GET` and
  `PUT /config`, the ranges and patterns of `Config`) are the exception: they may be widened, never
  narrowed, except that [Playwright versions below 1.62.0](playwright-server.md#version) may be
  refused. How many entries an answer holds is not frozen either: the numbers in these docs are
  what the bridge does now.
- **The enums of the answers** are part of that: a client can rely on the listed values, and
  refuses others. A new state or kind needs a new major version.

  | Field | Values |
  |---|---|
  | `SpeechEntry.kind` | `speech`, `marker` |
  | `SpeechEntry.source` | `tcp`, `api` |
  | `Status.bridge.state` | `starting`, `ready`, `stopping` |
  | `ServiceStatus.state` (`playwright`) | `stopped`, `starting`, `running`, `crashed`, `failed` |
  | `InputCapture.status` | `silent`, `no-speech`, `timeout` |
  | `Config.log.level` | `error`, `warn`, `info`, `debug` |
  | `WaitResult.matched` | `true`, `false` |

  [Error codes](#errors) and the event types of the live feed may grow: handle an unknown code by
  its HTTP status, and skip an unknown event. A field added to an answer is missing from older
  bridges.
- The bridge and client packages are **versioned independently**: a package is only released when
  it changes, and its semver covers its own surface (for the bridge also CLI flags and the config
  file). Whether a client works with a bridge depends only on `apiVersion`, not on the package
  versions.
- Every answer under `/api/v1`, errors and the SSE stream included, carries the API version in
  the `X-SR-Speech-Api-Version` response header. The client checks it on every answer, before
  reading the body, instead of asking `GET /status` first.
- The client checks the version of every answer:
  - **different major version:** error (`IncompatibleBridgeError`, CLI exit code `2`),
  - **newer minor version:** works: minor versions only add.
  - **older minor version:** works, except for what a call needs from a newer one: the bridge
    answers `400` to a field it doesn't know (`mark: false` needs API 1.34). Bridges before API
    1.33, the oldest released, are not supported.
