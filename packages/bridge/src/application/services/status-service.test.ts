import { describe, expect, it } from 'vitest';
import { SERVICE_NAMES } from '../../domain/child-service.js';
import { DEFAULT_CONFIG } from '../../domain/config/index.js';
import type { CaptureStatus } from '../../domain/capture-state.js';
import { SpeechLog } from '../../domain/speech-log.js';
import type { BridgeState } from '../../domain/lifecycle-state.js';
import { StatusService } from './status-service.js';

const STARTED_AT = new Date('2026-11-07T13:00:00.000Z');

function setup(capture: CaptureStatus) {
  const log = new SpeechLog(10);
  const bridge = { state: 'starting' as BridgeState };
  const status = new StatusService({
    state: { current: () => bridge.state },
    capture: { captureStatus: () => capture },
    log,
    supervisors: {
      playwright: {
        status: () => ({
          state: 'running',
          version: '1.65.0',
          port: 3000,
          restarts: 1,
          exitCode: 1,
          lastError: null,
        }),
      },
      mcp: {
        status: () => ({
          state: 'failed',
          version: '0.0.85',
          port: 8931,
          restarts: 4,
          exitCode: 2,
          lastError: 'exited with code 2',
        }),
      },
    },
    config: () => DEFAULT_CONFIG,
    version: '1.2.3',
    apiVersion: '1.0',
    startedAt: STARTED_AT,
    injector: { availability: { available: true, backend: 'robotjs' } },
    windows: { availability: { available: false, reason: 'only on Windows' } },
  });
  return { status, log, bridge };
}

describe('StatusService', () => {
  it('reports whether native input and focus are available', () => {
    const { status } = setup({ listener: null, connections: [] });
    expect(status.status().input).toEqual({
      native: { available: true, backend: 'robotjs' },
      focus: { available: false, reason: 'only on Windows' },
    });
  });

  it('reports every child service, by name', () => {
    const { status } = setup({ listener: null, connections: [] });
    expect(Object.keys(status.status().services)).toEqual([...SERVICE_NAMES]);
  });

  it('reports the listener, connections, buffer and versions', () => {
    const connectedAt = new Date('2026-11-07T14:00:00.000Z');
    const { status, log, bridge } = setup({
      listener: { listening: true, host: '127.0.0.1', port: 5000, encoding: 'utf-8' },
      connections: [{ id: 2, voice: 'dev', connectedAt }],
    });
    log.append({
      kind: 'marker',
      text: 'm',
      receivedAt: connectedAt,
      source: 'api',
      voice: null,
      connectionId: null,
    });
    bridge.state = 'ready';

    expect(status.status()).toEqual({
      bridge: {
        version: '1.2.3',
        apiVersion: '1.0',
        state: 'ready',
        startedAt: STARTED_AT,
      },
      tcp: {
        listening: true,
        host: '127.0.0.1',
        port: 5000,
        encoding: 'utf-8',
        connections: [{ id: 2, voice: 'dev', connectedAt }],
        lastSpeechAt: null,
      },
      buffer: { size: 1, maxEntries: 10, firstSeq: 1, lastSeq: 1 },
      services: {
        playwright: {
          state: 'running',
          version: '1.65.0',
          port: 3000,
          restarts: 1,
          exitCode: 1,
          lastError: null,
        },
        mcp: {
          state: 'failed',
          version: '0.0.85',
          port: 8931,
          restarts: 4,
          exitCode: 2,
          lastError: 'exited with code 2',
        },
      },
      session: { current: null, count: 0 },
      input: {
        native: { available: true, backend: 'robotjs' },
        focus: { available: false, reason: 'only on Windows' },
      },
    });
  });

  it('starts in "starting" and falls back to the configured listener', () => {
    const { status } = setup({ listener: null, connections: [] });
    expect(status.status().bridge.state).toBe('starting');
    expect(status.status().tcp).toEqual({
      listening: false,
      host: DEFAULT_CONFIG.tcp.host,
      port: DEFAULT_CONFIG.tcp.port,
      encoding: DEFAULT_CONFIG.tcp.encoding,
      connections: [],
      lastSpeechAt: null,
    });
  });

  it('reports when speech last arrived, markers not counted, also after a clear', () => {
    const { status, log } = setup({ listener: null, connections: [] });
    const spokenAt = new Date('2026-11-12T09:00:00.000Z');
    const entry = { text: 't', voice: null, connectionId: null };
    log.append({ ...entry, kind: 'speech', source: 'tcp', receivedAt: spokenAt });
    log.append({
      ...entry,
      kind: 'marker',
      source: 'api',
      receivedAt: new Date('2026-11-12T10:00:00.000Z'),
    });
    expect(status.status().tcp.lastSpeechAt).toEqual(spokenAt);

    log.clear();
    expect(status.status().tcp.lastSpeechAt).toEqual(spokenAt);
  });

  it('reports the current session and how many are listed', () => {
    const { status, log } = setup({ listener: null, connections: [] });
    const startedAt = new Date('2026-11-12T09:00:00.000Z');
    log.startSession({ name: 'a', run: null, client: null, startedAt });
    log.append({
      kind: 'marker',
      text: 'm',
      receivedAt: startedAt,
      source: 'api',
      voice: null,
      connectionId: null,
    });
    log.startSession({ name: 'b', run: 'r', client: null, startedAt });
    expect(status.status().session).toEqual({
      current: {
        id: 2,
        name: 'b',
        run: 'r',
        client: null,
        startedAt,
        endedAt: null,
        startSeq: 1,
        firstSeq: null,
        lastSeq: null,
        entries: 0,
      },
      count: 2,
    });
  });
});
