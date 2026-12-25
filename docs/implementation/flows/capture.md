# Capture flows

Sequence diagrams of how speech gets from the socket voice into the bridge's speech log and out to
the readers. The rules are in [TCP capture](../tcp-capture.md) and
[Speech capture → Wire format](../../usage/speech-capture.md#wire-format).

**Contents**

1. [The socket voice connects and speaks](#the-socket-voice-connects-and-speaks)
2. [Framing and decoding](#framing-and-decoding)
3. [From line to readers](#from-line-to-readers)

## The socket voice connects and speaks

The engine is the TCP client and connects lazily, on the first text it has to speak. Each speaking
process opens its own connection. A `tcpHeader` arrives as the first line; nothing marks it as a
header except the `voice=<id>` form the parser looks for.

Details: [Listening and connections](../tcp-capture.md#listening-and-connections).

```mermaid
sequenceDiagram
    accTitle: The socket voice connects and speaks
    accDescr: The screen reader's first phrase makes the voice open a TCP connection to the bridge. It sends an optional voice header, then each phrase as a line on the same connection. After a disconnect it reconnects with the next phrase. If the bridge isn't listening, it retries once and then drops the text silently.
    participant SR as NVDA / JAWS
    participant E as text-to-socket-engine<br/>(SAPI 5 voice)
    participant L as TcpListener<br/>(adapters/in/tcp)

    SR->>E: Speak("Submit, button")
    E->>L: TCP connect 127.0.0.1:4449
    L->>L: connectionId 3, logged, listed in status
    E->>L: "voice=ssc5000\r\n" (only if a tcpHeader is set)
    E->>L: "Submit, button\r\n" (fragments joined with a space, ANSI code page)
    SR->>E: Speak("Name, edit")
    E->>L: "Name, edit\r\n" (same connection)
    Note over E,L: the connection closes: normal,<br/>the engine reconnects on its next Speak
    alt the bridge isn't listening
        E--xL: send fails, one reconnect + retry, then the text is dropped silently
    end
```

## Framing and decoding

Per connection, `text-to-socket-parser` cuts the bytes at `\n` before decoding, so a multi-byte
character split across TCP packets still decodes correctly.

Details: [Framing and decoding](../tcp-capture.md#framing-and-decoding).

```mermaid
sequenceDiagram
    accTitle: Framing and decoding
    accDescr: The parser of a connection buffers bytes until a line feed, then decodes the line and records it. Empty lines are skipped, a line over the size limit is cut with a warning, and text left when the connection closes becomes a final entry. A TLS or HTTP connection is closed and records nothing.
    participant S as TCP socket
    participant P as Parser (per connection)
    participant R as RecordSpeech

    S->>P: bytes "Subm"
    Note over P: no \n yet, kept in the byte buffer
    S->>P: bytes "it, button\r\n\r\nName"
    P->>P: cut at \n, drop trailing \r, decode with tcp.encoding
    P->>R: "Submit, button" (voice, connectionId)
    P->>P: empty line skipped (SAPI pause)
    Note over P: "Name" waits for its \n
    S->>P: more than tcp.maxLineBytes without \n
    P->>P: line cut, warning logged
    S->>P: connection closed
    P->>R: "Name…" (text left in the buffer is a final entry)
    Note over S,P: a connection whose first bytes are a TLS record or an HTTP request line<br/>is closed and records nothing
```

## From line to readers

`RecordSpeech` gives the line its `seq` and `receivedAt` (from the `Clock` port), the `SpeechLog`
stores it (dropping the oldest entry when full) and reports it to `SpeechEvents`, which hands it to
every reader.

Details: [From line to speech entry](../tcp-capture.md#from-line-to-speech-entry).

```mermaid
sequenceDiagram
    accTitle: From line to readers
    accDescr: The parser hands a phrase to the speech service, which appends it to the speech log with a sequence number, time and session. The log publishes the entry through the speech events to the SSE streams, the pending waits and the transcript service.
    participant P as Parser
    participant S as SpeechService<br/>(RecordSpeech)
    participant Log as SpeechLog (domain)
    participant Bus as SpeechEvents
    participant SSE as SSE streams
    participant W as Waits (follow-log)
    participant T as TranscriptService

    P->>S: record(text, voice, connectionId, source)
    S->>Log: append (next seq, clock.now(), current sessionId)
    Log->>Bus: publish entry (wired in composition/speech.ts)
    Log-->>S: entry (oldest entry dropped if the buffer was full)
    Bus-->>SSE: event: entry
    Bus-->>W: check the match
    Bus-->>T: at debug: the line to the log file<br/>(console only with --console-speech)
```
