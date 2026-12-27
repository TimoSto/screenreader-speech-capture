import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { consoleSink, wantsColour } from './console-sink.js';

describe('wantsColour', () => {
  it('uses colours on a terminal only', () => {
    expect(wantsColour(true, {})).toBe(true);
    expect(wantsColour(false, {})).toBe(false);
    expect(wantsColour(undefined, {})).toBe(false);
  });

  it('honours NO_COLOR and FORCE_COLOR', () => {
    expect(wantsColour(true, { NO_COLOR: '1' })).toBe(false);
    expect(wantsColour(false, { FORCE_COLOR: '1' })).toBe(true);
    expect(wantsColour(false, { FORCE_COLOR: '0' })).toBe(false);
    expect(wantsColour(false, { FORCE_COLOR: '1', NO_COLOR: '1' })).toBe(false);
  });
});

describe('consoleSink', () => {
  it('writes each line with a newline to `write`', () => {
    const lines: string[] = [];
    const sink = consoleSink({ write: (text) => lines.push(text), env: {} });
    sink.write('hello');
    expect(lines).toEqual(['hello\n']);
  });

  it('stops writing once the stream fails', async () => {
    let writes = 0;
    // Like stdout on a closed pipe: it fails every write and stays open.
    const stream = new Writable({
      autoDestroy: false,
      write(_chunk, _encoding, done) {
        writes++;
        done(new Error('write EPIPE'));
      },
    });
    const sink = consoleSink({ stream: stream as unknown as NodeJS.WriteStream, env: {} });

    for (const line of ['one', 'two', 'three']) {
      sink.write(line);
      await new Promise((resolve) => setImmediate(resolve));
    }

    expect(writes).toBe(1);
  });
});
