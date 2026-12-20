# TCP capture

How the bridge turns the bytes from the socket voice into speech entries
(`adapters/in/tcp/` → `RecordSpeech`). What the voice sends is in
[Speech capture → Wire format](../usage/speech-capture.md#wire-format).

Flows: [Capture flows](flows/capture.md).

## Listening and connections

- The bridge listens on `tcp.host:tcp.port` (default `127.0.0.1:4449`) and accepts any number of
  connections at the same time. Each one gets an increasing `connectionId`.
- Connections are listed in `GET /api/v1/status` (`tcp.connections`) while they are open, and
  connects and disconnects are logged. A connection that closes is normal: the engine opens a new one
  the next time it speaks.
- If the port can't be used at startup, because it is in use (for example by a second bridge) or the
  system doesn't allow it (`EACCES`, on Windows a port in an
  [excluded port range](../usage/troubleshooting.md#versions-and-services)), the bridge **asks for another port**
  on the console:

  ```text
  [config] WARN  Cannot listen on 127.0.0.1:4449: the port is already in use (is another bridge running?)
  TCP port 4449 can't be used. TCP port for the socket voice (Enter to quit): 4450
  [config] INFO  tcp.port: 4449 → 4450, saved to …\config.json
  [config] WARN  speech capture listens on port 4450 instead of 4449: point the socket voice to it (…)
  ```

  - An answer that is not a valid port (not a number, `0`, out of range, the port of another
    listener of the bridge) or a port that can't be used either is refused, and it asks again.
  - A port it can listen on is used at once and saved as `tcp.port` in the config file, so the next
    start uses it too. `GET /api/v1/config` shows it. If the file can't be written, the bridge still
    uses the port and warns.
  - The voice only sends to the port it is set up with, so
    [point it to the new port](../usage/vm-setup.md#more-voices--other-ports).
  - An empty answer, `q`, Ctrl+C or a shutdown signal gives up: the bridge **exits with an error**
    (exit code `1`).
  - It doesn't ask, and exits with an error that says how to choose a port, if nobody can answer
    (stdin or stdout is not a terminal: a service, a scheduled task, CI) or if `--tcp-port` or
    `SR_SPEECH_TCP_PORT` sets the port (then change it there). Port `0` never asks.
  - The bridge never picks a port by itself
    ([decision](decisions.md#a-tcp-port-that-cant-be-used-is-asked-for-never-picked)).
- `tcp.*` changed through `PUT /api/v1/config` takes effect on the next start of the bridge
  ([Changing settings](../usage/configuration.md#changing-settings)). The engine then reconnects
  on its next `Speak` call.

## Framing and decoding

Per connection, the `text-to-socket` parser:

1. collects the incoming **bytes** in a buffer and cuts it at `\n` (a trailing `\r` is removed).
   Bytes are split *before* decoding, so a multi-byte character (UTF-8 code page) that is split
   across two TCP packets is still decoded correctly,
2. decodes each complete line with `tcp.encoding` (default `windows-1252`),
3. handles the **first line** of a connection specially: if it matches `voice=<id>`, it is taken as
   the voice header and not recorded. Otherwise it is speech, and `voice` stays `null`. The one
   exception is a connection that is not a voice at all: if it starts with a TLS record (bytes
   `0x16 0x03`) or its first line, without a header, is an HTTP request line
   (`^[A-Z]+ \S+ HTTP/\d(\.\d)?$`, which includes `PRI * HTTP/2.0` and WebSocket handshakes; for a
   first line that was cut (step 5), a method and a path, `^[A-Z]+ [/*]`, since its `HTTP/…` never
   arrives), the listener closes it without an answer and records nothing of it. That keeps a web page in the
   VM's browser from sending text to the port
   ([security](../usage/security.md#anyone-on-the-vm-can-fake-speech)). It logs one warning per
   remote address and minute, so a page can't flood the log. A header-less voice whose very first
   spoken line looks exactly like a request line would be dropped too; that is accepted,
4. **skips** lines that are empty or contain only whitespace (SAPI sends these for pauses),
5. cuts lines longer than `tcp.maxLineBytes` ([default 16 KiB](decisions.md#a-speech-line-is-cut-at-16-kib-by-default)) and logs a warning, so a broken
   sender can't use up memory,
6. records a text that is still in the buffer when the connection closes as a final speech entry.

## From line to speech entry

For each line, the TCP listener calls `RecordSpeech` with the text, the connection's voice and its
`connectionId`. `RecordSpeech`:

- assigns the next `seq` and takes `receivedAt` from the clock when the line is complete (the engine sends no timestamps of its own),
  along with the monotonic `receivedTick`, which [captures](decisions.md#captures-of-native-input-run-on-the-bridge) are timed by,
- stores the entry in the buffer, which reports it through `SpeechEvents` (SSE stream, waiting
  `wait` requests, UI).

Entries from different connections are ordered by when the bridge received them. The bridge
doesn't try to merge entries: one `Speak` call is one entry.

