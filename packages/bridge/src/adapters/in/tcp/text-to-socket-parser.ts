import { TextDecoder } from 'node:util';

export interface ParserEvents {
  /** The connection's first line was a `voice=<id>` header. */
  header(voice: string): void;
  /** One complete, decoded, non-blank line. */
  line(text: string): void;
  /** A line was longer than `maxLineBytes` and was cut. */
  lineCut(maxLineBytes: number): void;
  /**
   * The connection is not a speech voice but a browser (or another HTTP/TLS client) talking to the
   * port. The parser records nothing more of it.
   */
  rejected(reason: 'http' | 'tls'): void;
}

const LF = 0x0a;
const CR = 0x0d;
const HEADER = /^voice=(\S.*)$/;
/** The first line of an HTTP request (also `PRI * HTTP/2.0`, a WebSocket handshake's `GET`). */
const HTTP_REQUEST_LINE = /^[A-Z]+ \S+ HTTP\/\d(\.\d)?$/;
/**
 * The same line cut before its `HTTP/…` could arrive: a method and a path (or `*`). A browser
 * sends a URL of any length, so a long one must not get past {@link HTTP_REQUEST_LINE}.
 */
const CUT_HTTP_REQUEST_LINE = /^[A-Z]+ [/*]/;
/** A TLS record: handshake (0x16), then the major version 3. */
const TLS_RECORD = [0x16, 0x03];

/**
 * Parser for the `text-to-socket` wire format
 * (docs/implementation/tcp-capture.md#framing-and-decoding), one instance per connection. Bytes are
 * split at `\n` *before* decoding, so a multi-byte character split across two TCP packets is
 * decoded correctly.
 */
export class TextToSocketParser {
  readonly #decoder: TextDecoder;
  #pending: Uint8Array[] = [];
  #pendingBytes = 0;
  /** After a cut: drop bytes until the next `\n`. */
  #discarding = false;
  #firstLine = true;
  /** All bytes so far match {@link TLS_RECORD}: the connection may still turn out to be TLS. */
  #maybeTls = true;
  /** How many bytes of {@link TLS_RECORD} have arrived; they may come in separate chunks. */
  #tlsBytes = 0;
  #rejected = false;

  readonly #maxLineBytes: number;
  readonly #events: ParserEvents;

  constructor(encoding: string, maxLineBytes: number, events: ParserEvents) {
    this.#maxLineBytes = maxLineBytes;
    this.#events = events;

    this.#decoder = new TextDecoder(encoding);
  }

  push(chunk: Uint8Array): void {
    if (this.#rejected || chunk.length === 0) return;
    if (this.#maybeTls && this.#startsTlsRecord(chunk)) {
      this.#reject('tls');
      return;
    }
    let start = 0;
    while (start < chunk.length && !this.#rejected) {
      const newline = chunk.indexOf(LF, start);
      const end = newline === -1 ? chunk.length : newline;
      this.#append(chunk.subarray(start, end));
      if (newline === -1) return;
      this.#completeLine();
      start = newline + 1;
    }
  }

  /** The connection closed: text still in the buffer becomes a last line. */
  end(): void {
    if (!this.#rejected && !this.#discarding && this.#pendingBytes > 0) this.#emit();
    this.#pending = [];
    this.#pendingBytes = 0;
    this.#discarding = false;
  }

  /** Whether `chunk` completes {@link TLS_RECORD} at the start of the connection. */
  #startsTlsRecord(chunk: Uint8Array): boolean {
    const expected = TLS_RECORD.slice(this.#tlsBytes, this.#tlsBytes + chunk.length);
    this.#maybeTls = expected.every((byte, i) => chunk[i] === byte);
    this.#tlsBytes += expected.length;
    return this.#maybeTls && this.#tlsBytes === TLS_RECORD.length;
  }

  #reject(reason: 'http' | 'tls'): void {
    this.#rejected = true;
    this.#pending = [];
    this.#pendingBytes = 0;
    this.#events.rejected(reason);
  }

  #append(bytes: Uint8Array): void {
    if (this.#discarding || bytes.length === 0) return;
    const room = this.#maxLineBytes - this.#pendingBytes;
    if (bytes.length <= room) {
      this.#pending.push(bytes);
      this.#pendingBytes += bytes.length;
      return;
    }
    this.#pending.push(bytes.subarray(0, room));
    this.#pendingBytes += room;
    this.#emit(true);
    this.#discarding = true;
  }

  #completeLine(): void {
    if (this.#discarding) {
      this.#discarding = false;
      return;
    }
    this.#emit();
  }

  /** `cut`: the line was longer than `maxLineBytes`, and this is its start. */
  #emit(cut = false): void {
    let bytes = Buffer.concat(this.#pending, this.#pendingBytes);
    this.#pending = [];
    this.#pendingBytes = 0;
    if (bytes.at(-1) === CR) bytes = bytes.subarray(0, -1);

    const text = this.#decoder.decode(bytes);
    const isFirst = this.#firstLine;
    this.#firstLine = false;

    const header = isFirst ? HEADER.exec(text) : null;
    if (header) {
      if (cut) this.#events.lineCut(this.#maxLineBytes);
      this.#events.header(header[1]!.trim());
      return;
    }
    if (isFirst && (cut ? CUT_HTTP_REQUEST_LINE : HTTP_REQUEST_LINE).test(text)) {
      this.#reject('http');
      return;
    }
    if (cut) this.#events.lineCut(this.#maxLineBytes);
    if (text.trim() === '') return;
    this.#events.line(text);
  }
}
