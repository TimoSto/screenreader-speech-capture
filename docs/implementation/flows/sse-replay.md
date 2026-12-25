# SSE replay flows

Sequence diagrams of how `followLog` (`application/support/follow-log.ts`) and `SseHub`
(`adapters/in/http/sse/`) hand a reader the buffer and then the live events, with nothing missed or
sent twice. The rules are in [Decisions → The SSE replay follows the reader](../decisions.md#the-sse-replay-follows-the-reader)
and [Runtime model](../architecture.md#runtime-model); what a client sees is in the
[usage SSE flows](../../usage/flows/sse.md).

**Contents**

1. [Subscribe first, then read](#subscribe-first-then-read)
2. [Pacing and backpressure](#pacing-and-backpressure)
3. [Entries dropped during a replay](#entries-dropped-during-a-replay)

## Subscribe first, then read

`followLog` subscribes to `SpeechEvents` **before** it reads the first page. So every entry is
either in the log when a page is read, or published afterwards. While it replays, live entries are
ignored: the next page reads them from the log, in order. `SeqCursor` keeps the position across both,
so no entry comes twice.

Details: [The SSE replay follows the reader](../decisions.md#the-sse-replay-follows-the-reader).

```mermaid
sequenceDiagram
    accTitle: Subscribe first, then read
    accDescr: The stream subscribes to new entries before it reads the buffer. An entry published during the replay is ignored as an event and picked up by the next page read, so nothing is lost or sent twice. After the replay, new entries are sent live.
    participant R as SSE route<br/>(adapters/in/http)
    participant F as followLog
    participant Bus as SpeechEvents
    participant Log as SpeechLog
    participant S as SpeechService

    R->>F: watch(since 40, session)
    F->>Bus: subscribe (replaying = true)
    F->>Log: page(after 40, 500)
    Log-->>F: seq 41..43, hasMore false
    S->>Log: append seq 44
    Log->>Bus: publish entry 44
    Bus-->>F: entry 44: replaying, ignored
    F-->>R: entry 41, 42, 43 (cursor 43)
    F->>Log: page(after 43): seq 44
    F-->>R: entry 44 (cursor 44), replaying = false
    S->>Log: append seq 45
    Log->>Bus: publish entry 45
    Bus-->>F: entry 45: cursor.advance → new
    F-->>R: entry 45 (live)
```

## Pacing and backpressure

Every 256 entries (`REPLAY_BATCH`), `followLog` waits for a turn of the event loop
(`EventLoop.turn()`), so TCP capture and other requests run in between: for watches, waits and
captures alike. After each entry it also calls the reader's `pace`, if there is one. For SSE,
`SseHub.pace` waits for `drain` while the socket has unread data. When both pause on the same entry,
the replay waits for both: `drain` can come before any other work has run. After a pause it reads
again from the cursor, because the log may have changed meanwhile. Only one page (500 entries) is
held at a time.

Details: [Runtime model](../architecture.md#runtime-model).

```mermaid
sequenceDiagram
    accTitle: Pacing and backpressure
    accDescr: During a replay the stream pauses while the reader's connection is full and then reads on from its cursor. Every 256 entries it gives the event loop a turn. In the live part, a reader with more than 1 MiB queued is disconnected and reconnects with its last event id.
    participant TCP as TCP capture
    participant F as followLog
    participant H as SseHub.pace
    participant E as EventLoop
    participant Res as ServerResponse

    loop each replayed entry
        F->>Res: write frame (through the route)
        F->>H: pace() (through the route)
        opt res.writableNeedDrain
            H-->>F: promise: 'drain' or 'close'
            Note over F: paused
            TCP->>TCP: speech arrives, appended to the log
            Res-->>H: drain
            F->>F: page again from the cursor
        end
        opt every 256th entry
            F->>E: turn()
            E-->>F: promise: setImmediate(), waited for together with the reader's
        end
        Note over F: no promise: go on
    end
    Note over Res: live: next frame while more than 1 MiB is queued<br/>→ res.destroy(), the client reconnects with Last-Event-ID
```

## Entries dropped during a replay

The buffer keeps dropping its oldest entries while a slow replay runs. `SpeechLog.page` says
`truncated` when entries after the cursor are gone, and the reader gets a `truncated` event at
exactly that point, then the rest.

Details: [Buffer](../../usage/speech-capture.md#buffer).

```mermaid
sequenceDiagram
    accTitle: Entries dropped during a replay
    accDescr: The first page starts after dropped entries, so a truncated event is sent before them. While the stream is paused, more entries are dropped, and the next page is again preceded by a truncated event.
    participant F as followLog
    participant Log as SpeechLog (maxEntries 1000)
    participant R as SSE stream

    F->>Log: page(after 0)
    Log-->>F: truncated (seq 1..99 dropped), seq 100..599
    F-->>R: event: truncated
    F-->>R: entries 100..599
    Note over F: paused (backpressure)
    Note over Log: 700 new entries: seq 600..699 dropped
    F->>Log: page(after 599)
    Log-->>F: truncated, seq 700..
    F-->>R: event: truncated
    F-->>R: entries 700.., then live
```
