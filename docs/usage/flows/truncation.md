# Truncation flows

What happens when speech a reader asks for is already gone: dropped from the bridge's full buffer,
or lost in a [restart](#reading-across-a-restart). The buffer rules are in
[Speech capture → Buffer](../speech-capture.md#buffer), the client's errors in
[Test client → Errors](../client-api.md#errors). For a full buffer the fix is always the same: raise
`buffer.maxEntries` ([Configuration](../configuration.md)) or read more often.

**Contents**

1. [The buffer drops the oldest entry](#the-buffer-drops-the-oldest-entry)
2. [Reading a range with a gap](#reading-a-range-with-a-gap)
3. [A wait times out after a gap](#a-wait-times-out-after-a-gap)
4. [A stream replay with a gap](#a-stream-replay-with-a-gap)
5. [record() with a gap](#record-with-a-gap)
6. [The CLI with a gap](#the-cli-with-a-gap)
7. [Reading across a restart](#reading-across-a-restart)

## The buffer drops the oldest entry

The buffer holds at most `buffer.maxEntries` entries (default 10 000). Each new entry beyond that
drops the oldest one, and `buffer.firstSeq` moves up. Entries removed by a clear don't count as dropped.

Details: [Buffer](../speech-capture.md#buffer).

```mermaid
sequenceDiagram
    accTitle: The buffer drops the oldest entry
    accDescr: A buffer for three entries holds 1 to 3. When entry 4 arrives, entry 1 is dropped, and the status reports 2 as the first and 4 as the last sequence number.
    participant SR as NVDA / JAWS<br/>+ socket voice
    participant B as Bridge :5151<br/>(maxEntries 3)
    participant C as Client

    SR->>B: seq 1, 2, 3
    Note over B: buffer: 1 2 3
    SR->>B: seq 4
    Note over B: seq 1 dropped, buffer: 2 3 4
    C->>B: GET /api/v1/status
    B-->>C: buffer.firstSeq 2, lastSeq 4
```

## Reading a range with a gap

`GET /speech` sets `truncated: true` when entries after `since` were dropped. The client library
turns that into `SpeechTruncatedError`, so an assertion never runs on a transcript with a gap;
`allowTruncated: true` returns what is left instead.

Details: [Errors](../client-api.md#errors).

```mermaid
sequenceDiagram
    accTitle: Reading a range with a gap
    accDescr: The test asks for the text from the beginning, but entry 1 has been dropped, so the bridge marks the answer as truncated. By default the client throws an error with the entries it got. With allowTruncated it returns their text.
    participant T as Test
    participant C as Client library
    participant B as Bridge :5151<br/>(buffer: seq 2..4)

    T->>C: getText({ since: 0 })
    C->>B: GET /api/v1/speech?since=0
    B-->>C: 200 entries seq 2..4, truncated: true
    alt default
        C-->>T: SpeechTruncatedError (entries: seq 2..4,<br/>message suggests raising buffer.maxEntries)
    else allowTruncated: true
        C-->>T: text of seq 2..4
    end
```

## A wait times out after a gap

A match may have been among the dropped entries. A match found anyway is still a match; only a
timeout reports the gap, as `SpeechTimeoutError.truncated`.

Details: [Errors](../client-api.md#errors).

```mermaid
sequenceDiagram
    accTitle: A wait times out after a gap
    accDescr: A wait from the beginning gets a truncated answer without a match, follows the stream and reads once more at the timeout. Its timeout error says truncated, because the match may have been among the dropped entries.
    participant T as Test
    participant C as Client library
    participant B as Bridge :5151<br/>(buffer: seq 2..4)

    T->>C: waitForOutput("Submit", { since: 0 })
    C->>B: GET /api/v1/speech?since=0
    B-->>C: entries seq 2..4, truncated: true, no match
    C->>B: GET /api/v1/speech/stream<br/>Last-Event-ID: 4
    Note over C: timeout, still no match
    C->>B: GET /api/v1/speech?since=4
    B-->>C: no further entries
    C-->>T: SpeechTimeoutError, truncated: true<br/>(the match may have been dropped)
```

## A stream replay with a gap

When a reconnect asks for entries that are already gone, the replay starts with a `truncated`
event. Entries dropped while a slow replay runs bring another `truncated` event at that point.
`onSpeech` reports both to `onTruncated`. Details: [Endpoints](../http-api.md#endpoints).

```mermaid
sequenceDiagram
    accTitle: A stream replay with a gap
    accDescr: The client asks for everything, but entry 1 is gone, so a truncated event comes before the replay. When entry 5 is dropped before the replay reaches it, another truncated event follows, then the entries from 6 on.
    participant C as Client<br/>(onSpeech)
    participant B as Bridge :5151<br/>(buffer: seq 2..4)

    C->>B: GET /api/v1/speech/stream<br/>Last-Event-ID: 0
    B-->>C: event: truncated (seq 1 is gone)
    Note over C: onTruncated()
    B-->>C: event: entry seq 2, 3, 4 (replay)
    Note over B: speech keeps arriving fast,<br/>seq 5 is dropped before the replay reaches it
    B-->>C: event: truncated
    B-->>C: event: entry seq 6, … then live
```

## record() with a gap

`record(fn)` doesn't throw: it returns what is left with `truncated: true`, so the test decides.
The fixture's matchers [fail where the gap matters](../client.md#asserting-what-was-said). Speech
cleared while `fn` runs has the same result.

Details: [Functions](../client-api.md#functions).

```mermaid
sequenceDiagram
    accTitle: record() with a gap
    accDescr: During a recording the screen reader says so much that the buffer drops some entries before the client has received them. The recording still returns the rest, with truncated set to true.
    participant T as Test
    participant C as Client library
    participant B as Bridge :5151

    T->>C: record(fn)
    Note over C: fn runs, the screen reader says a lot,<br/>the buffer drops entries of this recording
    C->>B: GET /api/v1/speech/stream<br/>Last-Event-ID: start
    B-->>C: event: truncated, then the entries that are left
    Note over C: nothing said for quietFor ms, confirmed from the buffer
    C-->>T: { result, entries, truncated: true }
```

## The CLI with a gap

`speech` and `text` print what is left, warn on stderr and still exit `0`; with `--json` the
answer has `"truncated": true`. `wait` reports it on a timeout, `tail --json` prints a
`{"type":"truncated"}` line. Details: [CLI reference](../client-cli.md#commands).

```mermaid
sequenceDiagram
    accTitle: The CLI with a gap
    accDescr: The text command prints the text it got with truncated true, warns on stderr and exits with 0. The wait command, when it finds no match, prints a timeout with truncated true and exits with 1.
    participant A as Agent / script
    participant CLI as client CLI
    participant B as Bridge :5151

    A->>CLI: text --json
    CLI->>B: GET /api/v1/speech?session=active
    B-->>CLI: entries, truncated: true
    CLI-->>A: stdout: {"text": …, "truncated": true}<br/>stderr: warning, exit code 0
    A->>CLI: wait "Submit" --json
    CLI->>B: read the buffer, follow the stream
    CLI-->>A: {"status": "timeout", "entries": […], "truncated": true}, exit code 1
```

## Reading across a restart

A `since` from before a restart is `truncated` (API 1.29), so the client treats it like any other
gap. `waitForSilence` also checks whether the bridge restarted and then gives no verdict. What goes
unnoticed: [Restarting the bridge](../operations.md#restarting-the-bridge).

```mermaid
sequenceDiagram
    accTitle: Reading across a restart
    accDescr: The client waits for silence from a position of before the bridge's restart. The bridge reports a gap, and its status shows that it started after that position, so the client's timeout error says that the bridge was restarted.
    participant T as Test
    participant C as Client library<br/>(cursor 1794641987742)
    participant B as Bridge :5151

    Note over B: bridge restarts, new run starts at 1794642100000
    T->>C: waitForSilence({ since: 1794641987742 })
    C->>B: read the buffer, follow the stream
    B-->>C: truncated: true
    C->>B: GET /api/v1/status
    B-->>C: bridge.startedAt is after since
    C-->>T: SpeechTimeoutError, truncated: true<br/>(the bridge restarted)
```
