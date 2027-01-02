# Library reference

Every function of `SpeechCaptureClient` from `@screenreader-speech-capture/client`, its options,
times and errors. How to set up a test project, the cursor and which call to use are in the
[Test client](client.md) guide.

Flows: [HTTP](flows/http.md), [live feed and waits](flows/sse.md), [truncation](flows/truncation.md).

The library only uses `fetch` (Node ≥ 24.13.1) and depends only on `packages/shared`.
`@playwright/test` is an optional peer dependency, needed only for the fixture; `setFocus(page)`
takes any page with `evaluate()`.

On every answer, the client checks the bridge's API version (a response header) and throws
`IncompatibleBridgeError` if the major version differs ([Versioning](http-api.md#versioning)).
The client's package version doesn't have to match the bridge's. With an older minor version,
calls work as far as the bridge has what they need; one that needs more rejects with the bridge's
own `BridgeHttpError` (`INVALID_REQUEST` for an option it doesn't know, `NOT_FOUND` for an endpoint it
lacks). Notes like "API 1.32" below name the bridge's API version a call needs.

## Library

```ts
import { SpeechCaptureClient } from '@screenreader-speech-capture/client';

const sr = new SpeechCaptureClient(); // URL from SR_SPEECH_URL or the config file, see Bridge URL
const vm = new SpeechCaptureClient({ baseUrl: 'http://my-test-vm:5151' }); // or pass it explicitly
// `clientName` names this client to the bridge (see Client name).
```

The client implements `SpeechCapture` and [`NativeInput`](native-input.md). `SpeechCapture` is made
of smaller interfaces, so your own code, or a fake in its tests, can ask for just a part:
`SpeechTranscript` (`getSpeech`, `getText`, `clear`, `onSpeech`), `SpeechWaits` (`waitForOutput`,
`waitForSequence`, `waitForSilence`, `record`), `SpeechSessions` (`startSession`, `endSession`,
`deleteSession`, `sessions`), `SpeechMarkers` (`mark`, `findMarker`), `SpeechCursorControl`
(`cursor`, `setCursor`) and `BridgeHealth` (`status`, `waitForReady`). `playwrightEndpoint` is
in `PlaywrightServer`.

## Client name

A client names itself to the bridge, which warns when one client ends or replaces another one's
session ([Clients](http-api.md#clients)). Two users of one screen reader are only told apart if
their names differ:

| Client | Name, first that is set |
|---|---|
| Library | the `clientName` option, `SR_SPEECH_CLIENT_NAME`, `<host> pid <process id>` |
| CLI | `SR_SPEECH_CLIENT_NAME`, `<host> cli` |
| [Playwright fixture](client.md#playwright-fixture) | `SR_SPEECH_CLIENT_NAME` followed by `pid <process id>`, `<host> pid <process id>` |

So give each agent on a shared machine its own `SR_SPEECH_CLIENT_NAME`, and the same one to all of
its calls. It takes printable Latin-1 characters, at most 980; the `clientName` option takes the same,
at most 1000. Anything else is a `ClientConfigError` (exit `3`), which the option throws in the
constructor. A blank name counts as not set. In `<host>`, characters outside Latin-1 are escaped:
`Łukasz-PC` becomes `\u{141}ukasz-PC`.

The client reads the config file once, on its first request, and only if no explicit URL or
`SR_SPEECH_URL` is set.

## Times

The `timeout`, `quietFor` and `firstWithin` of the waits, `record` and `waitForReady` are
milliseconds, 0 or more; `Infinity` waits without a limit. (The CLI also takes units, `10m`:
[Times](client-cli.md#times).) `NaN` or a negative number rejects with
a `RangeError`, before `record` runs its function.

The times of `recordKeys` and `recordClick` (`settle` too) and the `delay` of `pressKeys` and
`recordKeys` are checked the same way, before any input is sent, but `Infinity` is refused as well:
the bridge limits them ([limits](native-input.md#capturing-the-speech-an-input-causes)). A value
outside the bridge's range is its `400` (`BridgeHttpError`).

No time option carries a unit in its name.

`waitForReady`'s `timeout` limits the call: a probe still open then is cut off (each gets at least
1 s). A wait's `timeout` is how long it waits for speech, not a limit on the whole call. Every
request to the bridge has its own limit, mostly 10 s (input: [Input requests](#input-requests)), and
a wait makes some besides the waiting: one read [before it says no](#before-a-wait-says-no), for
example. To bound the call, [cancel](#cancelling) it.

## Cancelling

Every function that talks to the bridge takes a `signal` (an `AbortSignal`) in its options;
`deleteSession`, `sessions`, `mark`, `status` and `focusBrowser` take
`{ signal }` as an extra last argument. When it aborts, the call ends at once and rejects with the
signal's reason:

```ts
await sr.waitForOutput('Saved', { timeout: 30_000, signal: AbortSignal.timeout(40_000) });
```

- The [cursor](client.md#the-cursor) doesn't move.
- A request that was already sent may have been carried out: a session may have started, and keys
  or a click may have been sent, partly. The bridge leaves out what it hasn't sent yet
  ([When the client gives up](native-input.md#when-the-client-gives-up)). Check before repeating.
- `record` doesn't stop its function. Aborted before it, the function doesn't run; aborted while it
  runs, `record` rejects once it returned.
- `onSpeech` takes no signal: call the function it returns.

## Functions

| Function | Returns | Description |
|---|---|---|
| `getSpeech({ since?, limit?, includeMarkers?, session?, allowTruncated? })` | `SpeechEntry[]` | Recorded speech entries, oldest first. `since` defaults to the cursor, `includeMarkers` to `false`. `limit` returns at most that many, the oldest: an integer >= 1, omitted for no limit; anything else rejects with a `RangeError`. `session` (an `id` or `'current'`) returns only that session's entries; `'active'` the current session's, or all entries when none is current; without it, all entries. If some of them are missing (dropped from the bridge's full buffer, or a restart since the cursor), it throws `SpeechTruncatedError` (with what is left in `entries`), so an assertion never runs on a transcript with a gap; `allowTruncated: true` returns what is left instead. |
| `getText({ since?, separator?, session?, allowTruncated? })` | `string` | All speech since `since` (default: the cursor), joined into one string (`separator` default `'\n'`). Handy for snapshot assertions. Throws `SpeechTruncatedError` like `getSpeech`. |
| `startSession(name, { run? })` | `Session` + `replaced` | Start a [session](speech-capture.md#sessions) (the previous one ends) and move the cursor to its start. `run` groups sessions, for example of one test run. `replaced` is the session of another client it ended (`null` if none): a sign that two clients share the screen reader. The CLI prints a warning for it. |
| `endSession({ session? })` | `boolean` | End the current session. Speech after this belongs to no session. With `session` (an id), only if that is the current one: `false` if it isn't, and nothing is ended; without it `true`. |
| `deleteSession(id)` | `void` | Delete an ended session and its speech from the bridge. Rejects with `BridgeHttpError` for the current session (`INVALID_REQUEST`) or an id this bridge run never gave out (`NOT_FOUND`). The cursor stays where it is. |
| `sessions()` | `{ sessions, currentId }` | The sessions still in the buffer plus the current one, newest first. |
| `clear({ session? })` | `void` | Wipe the whole buffer (all sessions) and reset the cursor. For manual use. With `session` (`'current'`, the current session's id, `'active'` (that, or everything when none is current), or `'none'` for the speech outside sessions) it clears only that scope: the session keeps running and the cursor stays. Rejects with `BridgeHttpError` for an ended session (`INVALID_REQUEST`) or `'current'` with none current (`NOT_FOUND`). |
| `waitForOutput(match, { timeout?, since?, normalize?, session? })` | `SpeechEntry` | Wait until a speech entry after the cursor (or `since`) matches, then move the cursor past it. `match` is a `string` (substring), a `RegExp`, [whole words](client.md#asserting-what-was-said) (`{ words: 'Save' }`) or a predicate `(u) => boolean`. Strings match in Unicode NFC. Strings and regular expressions respect case; `normalize: true` ignores case and extra whitespace. `{ words }` always ignores both. `session` (an `id` or `'current'`) only matches that session's entries; `'current'` is the session current when the wait starts, even if another one starts meanwhile. `'active'` is the same, or all entries when none is current. Markers never match. Waits read the buffer, then follow the [live feed](#live-feed) without polling, and read the buffer once more [before they say no](#before-a-wait-says-no). Throws `SpeechTimeoutError` (with the speech seen so far in `entries`) on timeout. Default `timeout`: 5000 ms. |
| `waitForSequence(matches[], { timeout?, since?, normalize?, session? })` | `SpeechEntry[]` | Wait until the matches occur in this order (other entries may come in between). Moves the cursor past the last match. Throws `SpeechTimeoutError` like `waitForOutput`. |
| `waitForSilence({ since?, firstWithin?, quietFor?, timeout? })` | `{ status }` | Wait until nothing new has been spoken for `quietFor` ms (default 500): `silent`. Without `since` and `firstWithin`, counted from the call. With either, [first wait for speech](#waiting-for-speech-that-comes-late): `no-speech` if none comes in `firstWithin` ms. Throws `SpeechTimeoutError` if speech goes on until `timeout` (default 10000 ms). Silence is [confirmed from the buffer](#before-a-wait-says-no). Doesn't move the cursor. Useful before asserting on "everything that was said". |
| `record(fn, { firstWithin?, quietFor?, timeout? })` | `{ result, entries, utterances, text, truncated }` | Run `fn` and return everything spoken while it ran and after it: waits up to `firstWithin` ms (default 2000) for the first speech, then until nothing new was said for `quietFor` ms (default 500), and moves the cursor to the end, also when nothing was said. Empty `entries`: nothing was said within `firstWithin`. `text` is the entries' texts joined with a space, for assertions: a pattern can span entries, unlike `getText`'s default `\n`. `utterances` is the text of each entry, [trimmed](client.md#single-utterances). `truncated: true`: some of it is missing, because it was gone before the client received it (the bridge restarted, the speech was cleared, or the buffer was full: raise `buffer.maxEntries`), so `entries` is incomplete. The client starts to receive once `fn` has returned; what it has received stays in the recording. A clear is noticed since API 1.43, also when it only removed a marker. Throws `SpeechTimeoutError` if speech goes on until `timeout` (default 10000 ms); its `entries` are everything recorded until then. The end is [confirmed from the buffer](#before-a-wait-says-no): speech that arrives after that read isn't part of the recording, and stays for the next wait. |
| `mark(label, { level? })` | `SpeechEntry` | Insert a marker. Its `seq` can be used as `since`. `level: 'error'` marks a failure, as the fixture does for a [failed test](client.md#sessions-and-the-transcript): the web UI shows it as an error and its session counts it in `errorMarkers` (API 1.37; an older bridge rejects it with `BridgeHttpError` `INVALID_REQUEST`). |
| `findMarker(label, { session? })` | `SpeechEntry \| undefined` | The newest marker with this label, in `session` (an id, `'current'` or `'active'`) or in all entries. For a step marked in another process. `undefined` if there is none, also when it was dropped or cleared. |
| `setFocus(page, { target?, reload? })` | `void` | Make the page the active tab (its own `bringToFront()`, if it has one) and its browser window the OS foreground window. Without `target`, the bridge brings it forward if it started the browser (found by a marker in `document.title`), then `bringToFront()` again moves the keyboard focus into it; otherwise, and with `target`, a native click (on the title bar, or the centre of the `target` locator). With `reload: true` (not with `target`) the click goes to the top-left corner of the page content and the page is reloaded, as the fixture does. Throws `BridgeHttpError` `FOCUS_FAILED` when Windows refused. See [Native input](native-input.md). |
| `focusBrowser(target)` | `{ title, pid }` | Bring the front-most window of a [browser the bridge started](native-input.md#bringing-the-browser-to-the-front) to the front: `'playwright'` (the Playwright server's). `NOT_FOUND` before that browser is open. |
| `click({ x, y }, { button?, mark? })` | `{ window? }` | Native click at screen coordinates in physical pixels, [marked in the speech log](native-input.md#markers-in-the-speech-log) unless `mark: false`. `window` is the [window that was in front](native-input.md#which-window-received-the-input) before it. |
| `pressKeys(keys, { delay?, expectedTarget?, mark? })` | `{ window? }` | Native key presses, for screen reader commands (`'Insert+T'`, `['h', 'h']`). `window`: as for `click`, the window that got the keys unless that changed during the call. With `expectedTarget` `'playwright'` (API 1.32) a chord is only sent while a window of [that browser is in front](native-input.md#requiring-a-target-window), else `BridgeHttpError` `WRONG_WINDOW`; `'any'` (the library's default) requires nothing. |
| `recordKeys(keys, { delay?, expectedTarget?, mark?, firstWithin?, quietFor?, timeout?, settle? })` | `{ status, entries, utterances, text, truncated, startSeq, window? }` | `pressKeys` plus the speech it caused, recorded by the bridge ([Capturing the speech an input causes](native-input.md#capturing-the-speech-an-input-causes)): like `record(() => pressKeys(keys))` with the same defaults, but the start is taken right before the keys and the silence is timed where the speech arrives. `settle` ms (default 0) first waits for that much silence. `status` is `silent` (speech came and paused) or `no-speech`. Throws `SpeechTimeoutError` like `record`. Moves the cursor to the end of the recording, like `record`. |
| `recordClick({ x, y }, { button?, mark?, firstWithin?, quietFor?, timeout?, settle? })` | `{ status, entries, utterances, text, truncated, startSeq, window? }` | The same for a click. |
| `onSpeech(cb, { since?, includeMarkers?, onSession?, onClear?, onTruncated?, onError? })` | `() => void` | Subscribe to the live feed (see [Live feed](#live-feed)). `cb` gets every new speech entry as the bridge receives it. Returns an unsubscribe function. |
| `status()` | `BridgeStatus` | Bridge health (TCP connections, Playwright state and version, whether native input and focus work, and `input.guardKeys`: whether the bridge can send keys only while its browser is in front, `expectedTarget: 'playwright'`). Since API 1.43, [`buffer.headSeq`](speech-capture.md#buffer) also counts entries that were cleared or dropped. |
| `waitForReady({ timeout? })` | `BridgeStatus` | Wait until the bridge answers and is `ready` (default `timeout` 120000 ms). Throws `BridgeNotReadyError` on timeout. `ready` means [startup finished](operations.md#startup), not that every service works. |
| `playwrightEndpoint()` | `Promise<string>` | WebSocket URL of the bridge's Playwright server, for `browserType.connect()`. |

## Live feed

The bridge pushes every entry the moment it arrives, over
[Server-Sent Events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)
(SSE): one long-lived HTTP response that the bridge keeps writing to. `onSpeech` and the CLI's
[`tail`](client-cli.md#commands) wrap it, so you never parse the stream yourself, and they reconnect
without losing an entry ([sequence diagrams](flows/sse.md)).

`onSpeech` keeps a connection to [`GET /speech/stream`](http-api.md#endpoints) (Server-Sent
Events) open and calls `cb` for every new entry, with no polling:

```ts
const stop = sr.onSpeech((entry) => console.log(entry.text), {
  onError: (error, { retrying }) => console.warn(error.message, retrying ? '(reconnecting)' : ''),
});
// …
stop();
```

- It starts with the entries that arrive after the call. `since: <seq>` first replays the buffered
  entries after that `seq` (`since: 0`: the whole buffer).
- Markers are left out unless `includeMarkers: true`. `onSession(session)` is called when a
  session starts or ends (`endedAt` is set once it ended), `onClear` after a clear,
  `onTruncated` when entries of a replay are gone: dropped from the bridge's full buffer, or from
  before a restart.
- It doesn't move the [cursor](client.md#the-cursor): waits work the same with or without a feed.
- A lost connection is reconnected by itself (after 250 ms, doubling up to 5 s), and the bridge
  replays what was missed, so no entry still in the buffer is missed or repeated. A clear is not
  replayed: `onClear` doesn't fire for one sent while disconnected. After a bridge
  restart the feed goes on from the new bridge's first entry and calls `onTruncated`. This also holds when the connection drops before the first
  entry: the bridge's `position` event gives the feed its first cursor. If no data, not even the bridge's
  15 s ping, arrives for 45 s, the connection counts as lost.
- `onError(error, { retrying })`: `retrying: true` for a lost connection or an
  exception thrown by a callback (the feed goes on; an `async` callback's rejection counts too,
  but the feed doesn't wait for its promise); `retrying: false` when the feed has stopped for good
  (`IncompatibleBridgeError`, an HTTP `4xx` except `408` and `429`, an invalid bridge URL or a
  `BridgeHttpError` with code `INVALID_RESPONSE`). A login page or an empty HTTP 204 response
  in place of the event stream causes this last error, even on a reconnect.
  Without `onError`, the console warns when the feed stops for good and when a callback of the
  subscription fails for the first time. Lost connections stay quiet. A callback that fails after
  unsubscribing doesn't reach `onError`, so it is warned about in the same way.
- A failed assertion in a callback does not fail the test. Collect the entries and assert on them in
  the test itself, or use `waitForOutput`.

## Waiting for speech that comes late

After an action the library didn't send, for example through the Playwright CLI, the screen reader may
not have started talking when the next call runs, so quiet counted from that call proves nothing.
`since` or `firstWithin` make `waitForSilence` wait for speech first:

- `since` is a `seq`: speech after it counts, also if it was said before the call. Pass the `seq` of
  a [marker](#functions) set before the action, or the `startSeq` of a capture.
- The first speech may take up to `firstWithin` ms (default 2000), **counted from the call**. Then
  the quiet time counts from it: `silent`.
- Nothing in all of `firstWithin`: `no-speech`. It is only reported if the whole time passed. With
  a shorter `timeout`, or when speech after `since` was dropped from the bridge's full buffer and
  none is left, the call throws `SpeechTimeoutError` instead.
- A [restart](operations.md#restarting-the-bridge) while it waits, or since `since`, gives no
  verdict at all, with or without these options: `SpeechTimeoutError` with `truncated: true`.
- The default `timeout` is 10000 ms, or `firstWithin + quietFor` if that is longer.

**Any speech counts as the first**: the echo of typed text, or a button's name before its
"Saved". For an announcement you expect, wait for it (`waitForOutput`), then for silence;
otherwise use a `quietFor` longer than the gap before the late speech.

## Before a wait says no

The live feed is as quiet for a bridge that is gone as for a screen reader that says nothing. So
before `waitForOutput`, `waitForSequence`, `waitForSilence` or `record` report a timeout or silence,
they read the buffer once more:

- If that read fails, the call rejects with its error, mostly `BridgeUnreachableError`: nothing is
  known about what was said.
- Speech the feed didn't deliver counts. A match found by that read is a match, also when it was
  said just after `timeout`. For silence, the quiet time starts again at that read, and the call
  times out if there is no time left.

So a call can take longer than `timeout` by that request, which gives up after 10 seconds
([Times](#times)). A bridge
that restarted and is up again by then answers the read as `truncated`: `waitForSilence` then
gives no verdict, and the other calls report it
([Restarting the bridge](operations.md#restarting-the-bridge)).

## Input requests

`pressKeys`, `click`, `recordKeys`, `recordClick` (the CLI's `press`,
`click` and `focus --geometry`) and the bridge's
`focus` wait as long as the request can take:

| Part of the timeout | Time |
|---|---|
| The request itself | 10 s |
| Waiting behind other input in the bridge's queue | 15 s |
| The keys | 500 ms per chord, and (chords − 1) × `delay` for the pauses |
| With a capture | `timeout`, and as long again with `settle` |
| `focus` | 2 s for the window title |

A request whose timeout is over 300 s goes over `node:http`, because `fetch` gives up then
([why](../implementation/decisions.md#requests-longer-than-fetch-waits-use-nodehttp)). Unlike `fetch`, it
ignores a proxy set for `fetch`, so it needs a direct route to the bridge, follows no redirect and
has no 10 s limit for connecting.

A client that gives up cancels what the bridge hasn't sent
([When the client gives up](native-input.md#when-the-client-gives-up)).

A `BridgeUnreachableError` from keys or a click has `inputMayHaveBeenSent: true` unless no
connection was made: **check what happened before sending them again**. A `BridgeHttpError` with a
`5xx` status (`503` while the bridge stops, `500`, a proxy's `502` / `504`) can also follow input
that was partly sent.

## Errors

`kind` of a `BridgeHttpError` and `failure` of a `KeyWalkError` may get new values in a
[minor version](compatibility.md#what-a-minor-version-may-add).

| Error | When |
|---|---|
| `SpeechTruncatedError` | `getSpeech` / `getText` without `allowTruncated`: some of the speech asked for is missing (the bridge's buffer was full, or it restarted). `entries` holds what is left; the message suggests raising `buffer.maxEntries`. |
| `SpeechTimeoutError` | A wait ended without a match (the bridge [could be read](#before-a-wait-says-no)). From `recordKeys` / `recordClick` it also has `startSeq` and `window`, from `recordClick` the `point` clicked. For `waitForOutput`, `waitForSequence` and `waitForSilence`, `entries` holds at most the last 1,000 speech entries seen while waiting. For `record` it holds the whole recording. The message lists the last 20 of them (or says no speech arrived), so a test report shows what was said instead, and `reason` is the message without them. `truncated: true` if speech the wait should have looked at is missing (a full buffer, a restart, for `record` also a clear): the match may have been among it. The message then says so and suggests raising `buffer.maxEntries`. |
| `BridgeNotReadyError` | `waitForReady` timed out. |
| `BridgeUnreachableError` | No connection to the bridge (wrong URL, bridge not running, network), or no answer, also one that was lost during a wait. `inputMayHaveBeenSent`: see [Input requests](#input-requests). |
| `BridgeHttpError` | The bridge answered with an [error](http-api.md#errors): `status`, `code`, `details`; `reason` is the bridge's message alone. `kind` says what it means without the status: `rejected` (the request was refused), `not-found`, `input-disabled`, `unavailable` (not ready yet, a `503`), `failed` (any other failure to answer) or `invalid-response` (not the API's contract). New kinds may appear. |
| `IncompatibleBridgeError` | The bridge has another major API version (see [Versioning](http-api.md#versioning)). |
| `FocusError` | `setFocus`: the page didn't report its window geometry, or the `target` element has no bounding box (not visible). |
| `SayAtFocusError` | Playwright fixture only: no answer of `sayAtFocus` said every pattern. `key`, `say`, `asks` (what each ask said, and whether its speech didn't pause), `cause` ([Asking for the focus](client.md#asking-for-the-focus)). |
| `KeyWalkError` | Playwright fixture only: `walkKeys`, `walkTo` or `expectWalk` ended at a press that said nothing, timed out or failed, `walkKeys` or `walkTo` didn't reach `until`, or a stop of `expectWalk` wasn't met (`mismatch`). `failure`, `steps` (the steps so far), `press`, `entries`, `focused`, `label`, `missing`, `unwanted`, `truncated`, `checkError`, `reason`, `cause` ([Walking with a key](client.md#walking-with-a-key), [Asserting a walk](client.md#asserting-a-walk)). |
| `PlaywrightVersionError` | Playwright fixture only: another major or minor Playwright than the bridge's server (`serverVersion`, `localVersion`; see [Version](playwright-server.md#version)). |
| `ClientConfigError` | Invalid bridge URL or client config file, or a config file that can't be read or written. |
