import { describe, expect, it } from 'vitest';
import { TextToSocketParser } from './text-to-socket-parser.js';

function setup(encoding = 'utf-8', maxLineBytes = 1024) {
  const out: string[] = [];
  const parser = new TextToSocketParser(encoding, maxLineBytes, {
    header: (voice) => out.push(`header:${voice}`),
    line: (text) => out.push(text),
    lineCut: (max) => out.push(`cut:${max}`),
    rejected: (reason) => out.push(`rejected:${reason}`),
  });
  const push = (...chunks: (string | number[])[]) => {
    for (const chunk of chunks) {
      parser.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Uint8Array.from(chunk));
    }
  };
  return { out, parser, push };
}

describe('TextToSocketParser', () => {
  it('splits CRLF and LF lines', () => {
    const { out, push } = setup();
    push('Submit, button\r\nEdit, Name\nLast\r\n');
    expect(out).toEqual(['Submit, button', 'Edit, Name', 'Last']);
  });

  it('joins lines that arrive in several chunks, also between \\r and \\n', () => {
    const { out, push } = setup();
    push('Sub', 'mit\r', '\nNext\r\n');
    expect(out).toEqual(['Submit', 'Next']);
  });

  it('decodes a UTF-8 character that is split across two chunks', () => {
    const { out, push } = setup('utf-8');
    const bytes = [...Buffer.from('Grüße\r\n', 'utf8')];
    // "ü" is 0xC3 0xBC: cut between its two bytes
    push(bytes.slice(0, 3), bytes.slice(3));
    expect(out).toEqual(['Grüße']);
  });

  it('decodes windows-1252', () => {
    const { out, push } = setup('windows-1252');
    push([0x4d, 0xe4, 0x72, 0x7a, 0x20, 0x80, 0x0d, 0x0a]);
    expect(out).toEqual(['März €']);
  });

  it('takes a voice=<id> first line as the header', () => {
    const { out, push } = setup();
    push('voice=ssc5000\r\nHello\r\n');
    expect(out).toEqual(['header:ssc5000', 'Hello']);
  });

  it('only takes the first line as the header', () => {
    const { out, push } = setup();
    push('Hello\r\nvoice=later\r\n');
    expect(out).toEqual(['Hello', 'voice=later']);
  });

  it('skips empty and whitespace-only lines', () => {
    const { out, push } = setup();
    push('\r\n   \r\nText\r\n\t\r\n');
    expect(out).toEqual(['Text']);
  });

  it('cuts long lines and drops the rest up to the next newline', () => {
    const { out, push } = setup('utf-8', 8);
    push('0123456789abc', 'def\r\nnext\r\n');
    expect(out).toEqual(['cut:8', '01234567', 'next']);
  });

  it('records text left in the buffer when the connection ends', () => {
    const { out, parser, push } = setup();
    push('Done\r\nno newline');
    parser.end();
    expect(out).toEqual(['Done', 'no newline']);
  });

  describe('connections that are not a voice', () => {
    it.each([
      'GET / HTTP/1.1\r\nHost: 127.0.0.1:4449\r\n\r\n',
      'POST / HTTP/1.1\r\nContent-Length: 8\r\n\r\ninjected',
      'GET /ws HTTP/1.1\r\nUpgrade: websocket\r\n\r\n',
      'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n',
      'GET / HTTP/1.0\n',
    ])('rejects an HTTP request and records none of it: %j', (request) => {
      const { out, parser, push } = setup();
      push(request);
      parser.end();
      expect(out).toEqual(['rejected:http']);
    });

    it('rejects a request that arrives in pieces', () => {
      const { out, push } = setup();
      push('PO', 'ST / HT', 'TP/1.1\r', '\nHost: x\r\n\r\nbody\r\n');
      expect(out).toEqual(['rejected:http']);
    });

    it.each(['POST /', 'OPTIONS *'])('rejects a request whose first line is cut: %s…', (start) => {
      const { out, parser, push } = setup('utf-8', 64);
      push(`${start}${'a'.repeat(100)} HTTP/1.1\r\nHost: x\r\n\r\ninjected\r\n`);
      parser.end();
      expect(out).toEqual(['rejected:http']);
    });

    it('records a cut first line that is not a request', () => {
      const { out, push } = setup('utf-8', 8);
      push('OK button, pressed\r\n');
      expect(out).toEqual(['cut:8', 'OK butto']);
    });

    it('rejects a TLS record', () => {
      const { out, parser, push } = setup();
      push([0x16, 0x03, 0x01, 0x02, 0x00, 0x01, 0x00, 0x01, 0xfc, 0x03, 0x03]);
      push('more\n');
      parser.end();
      expect(out).toEqual(['rejected:tls']);
    });

    it('rejects a TLS record whose first byte arrives alone', () => {
      const { out, parser, push } = setup();
      push([0x16]);
      push([0x03, 0x01, 0x02, 0x00, 0x01, 0x00, 0x01, 0xfc, 0x03, 0x03]);
      push('more\n');
      parser.end();
      expect(out).toEqual(['rejected:tls']);
    });

    it('records speech after a voice header even if it looks like a request', () => {
      const { out, push } = setup();
      push('voice=Test\r\nGET / HTTP/1.1\r\n');
      expect(out).toEqual(['header:Test', 'GET / HTTP/1.1']);
    });

    it('only checks the first line of a connection without a header', () => {
      const { out, push } = setup();
      push('Link\r\nGET / HTTP/1.1\r\nsee HTTP/1.1 spec\r\n');
      expect(out).toEqual(['Link', 'GET / HTTP/1.1', 'see HTTP/1.1 spec']);
    });

    it('records ordinary speech that merely mentions HTTP', () => {
      const { out, push } = setup();
      push('GET request over HTTP/1.1, heading level 2\r\n');
      expect(out).toEqual(['GET request over HTTP/1.1, heading level 2']);
    });
  });
});
