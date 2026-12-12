import { describe, expect, it } from 'vitest';
import type { BridgeStatus } from '../../../domain/bridge-status.js';
import type { Session } from '../../../domain/session.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import {
  sourceLabel,
  formatEntry,
  formatSession,
  formatSessionEvent,
  formatStatus,
  seenText,
} from './format.js';

function entry(seq: number, text: string, kind: SpeechEntry['kind'] = 'speech'): SpeechEntry {
  return {
    seq,
    kind,
    text,
    receivedAt: '2026-01-01T00:00:00.000Z',
    source: 'tcp',
    voice: null,
    connectionId: null,
    sessionId: null,
    level: 'info',
  };
}

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: 2,
    name: 'checkout',
    run: null,
    client: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: null,
    startSeq: 0,
    firstSeq: null,
    lastSeq: null,
    entries: 0,
    errorMarkers: 0,
    ...overrides,
  };
}

function status(overrides: Partial<BridgeStatus> = {}): BridgeStatus {
  return {
    bridge: {
      version: '1.4.0',
      apiVersion: '1.4',
      state: 'ready',
      startedAt: '2026-11-12T09:00:00.000Z',
    },
    tcp: {
      listening: true,
      host: '127.0.0.1',
      port: 4449,
      encoding: 'windows-1252',
      connections: [],
      lastSpeechAt: null,
    },
    buffer: { size: 0, maxEntries: 10000, firstSeq: null, lastSeq: null },
    playwright: {
      state: 'stopped',
      version: '1.65.0',
      port: 3000,
      restarts: 0,
      exitCode: null,
      lastError: null,
    },
    mcp: {
      state: 'stopped',
      version: '0.0.85',
      port: 8931,
      restarts: 0,
      exitCode: null,
      lastError: null,
    },
    session: { current: null, count: 0 },
    input: {
      native: { available: true, backend: 'robotjs', reason: null },
      focus: { available: false, backend: null, reason: 'only on Windows' },
      guardKeys: false,
    },
    ...overrides,
  };
}

describe('formatEntry', () => {
  it('prints seq and text, and flags markers', () => {
    expect(formatEntry(entry(3, 'Submit, button'))).toBe('#3 Submit, button');
    expect(formatEntry(entry(4, 'step-2', 'marker'))).toBe('#4 [marker] step-2');
    expect(formatEntry({ ...entry(5, 'Test failed', 'marker'), level: 'error' })).toBe(
      '#5 [error marker] Test failed',
    );
  });

  it('indents the further lines of a marker', () => {
    expect(formatEntry(entry(6, 'Test failed\r\nExpected: x\nReceived: y', 'marker'))).toBe(
      '#6 [marker] Test failed\n    Expected: x\n    Received: y',
    );
  });
});

describe('formatSession', () => {
  it('prints an empty current session', () => {
    expect(formatSession(session(), true)).toBe('#2 checkout: current, 0 entries');
  });

  it('prints the run, singular entry and the seq range of an ended session', () => {
    expect(
      formatSession(session({ run: 'nightly', entries: 1, firstSeq: 5, lastSeq: 5 }), false),
    ).toBe('#2 checkout (run nightly): ended, 1 entry, seq 5-5');
  });

  it('says that a session with an error marker failed', () => {
    expect(formatSession(session({ entries: 1, errorMarkers: 1, firstSeq: 3 }), false)).toBe(
      '#2 checkout: ended, failed, 1 entry, seq 3-3',
    );
  });

  it('falls back to firstSeq when lastSeq is missing', () => {
    expect(formatSession(session({ entries: 3, firstSeq: 7 }), false)).toBe(
      '#2 checkout: ended, 3 entries, seq 7-7',
    );
  });
});

describe('formatSessionEvent', () => {
  it('says started or ended and quotes the name', () => {
    expect(formatSessionEvent(session({ name: 'a "b"' }))).toBe(
      '--- session #2 "a \\"b\\"" started ---',
    );
    expect(formatSessionEvent(session({ endedAt: '2026-01-01T00:01:00.000Z' }))).toBe(
      '--- session #2 "checkout" ended ---',
    );
  });
});

describe('seenText', () => {
  it('says when nothing arrived', () => {
    expect(seenText([])).toBe(' No speech arrived.');
  });

  it('lists the entries, indented', () => {
    expect(seenText([entry(1, 'one'), entry(2, 'm', 'marker')])).toBe(
      ' Speech seen:\n  #1 one\n  #2 [marker] m',
    );
  });
});

describe('formatStatus', () => {
  it('prints an empty bridge', () => {
    expect(formatStatus(status())).toBe(
      [
        'bridge     1.4.0 (API 1.4), ready',
        'tcp        127.0.0.1:4449 listening, 0 voice connections, windows-1252, no speech yet',
        'buffer     0 of 10000 entries (empty)',
        'session    none current, 0 in the buffer',
        'playwright 1.65.0 stopped, port 3000',
        'mcp        0.0.85 stopped, port 8931',
        'input      keys/clicks on (robotjs), focus off (only on Windows)',
      ].join('\n'),
    );
  });

  it("prints a service's restarts and last error, on one line", () => {
    const text = formatStatus(
      status({
        mcp: {
          state: 'failed',
          version: '0.0.85',
          port: 8931,
          restarts: 4,
          exitCode: null,
          lastError: 'could not be prepared: npm failed\n  more',
        },
        playwright: {
          state: 'running',
          version: '1.65.0',
          port: 3000,
          restarts: 1,
          exitCode: 1,
          lastError: 'exited with code 1',
        },
      }),
    );
    expect(text.split('\n')).toContain(
      'mcp        0.0.85 failed, port 8931, 4 restarts, last error: could not be prepared: npm failed more',
    );
    expect(text.split('\n')).toContain(
      'playwright 1.65.0 running, port 3000, 1 restart, last error: exited with code 1',
    );
  });

  it.each([
    [null, 'windows-1252, no speech yet'],
    ['2026-11-12T09:00:01.000Z', 'windows-1252, last speech 2026-11-12T09:00:01.000Z'],
  ])('says when speech last arrived (%s)', (lastSpeechAt, expected) => {
    const { tcp } = status();
    expect(formatStatus(status({ tcp: { ...tcp, lastSpeechAt } }))).toContain(expected);
  });

  it('prints connections, the buffer range and the current session', () => {
    const text = formatStatus(
      status({
        tcp: {
          listening: false,
          host: '0.0.0.0',
          port: 4450,
          encoding: 'utf-8',
          lastSpeechAt: null,
          connections: [{ id: 1, voice: null, connectedAt: '2026-01-01T00:00:00.000Z' }],
        },
        buffer: { size: 3, maxEntries: 10, firstSeq: 4, lastSeq: 6 },
        session: { current: session(), count: 2 },
      }),
    );
    expect(text).toContain('tcp        0.0.0.0:4450 not listening, 1 voice connection, utf-8');
    expect(text).toContain('buffer     3 of 10 entries (seq 4-6)');
    expect(text).toContain('session    #2 checkout, 2 in the buffer');
  });

  it('says when no session is current', () => {
    expect(formatStatus(status({ session: { current: null, count: 0 } }))).toContain(
      'session    none current, 0 in the buffer',
    );
  });
});

it('labels every config value source, with the flag and env variable of the key', () => {
  const sources = ['explicit', 'env', 'config', 'default'] as const;
  expect(sources.map((s) => sourceLabel('url', s))).toEqual([
    '--url',
    'SR_SPEECH_URL',
    'config file',
    'default',
  ]);
  expect(sources.map((s) => sourceLabel('output', s))).toEqual([
    '--json',
    'SR_SPEECH_OUTPUT',
    'config file',
    'default',
  ]);
});
