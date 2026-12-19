import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import type { ServiceStatus } from '../../../domain/child-service.js';
import { ReadySummary, readySummary } from './ready-summary.js';

const service = (state: ServiceStatus['state'], version: string, enabled = true) => ({
  enabled,
  state,
  version,
  port: 1,
  restarts: 0,
  exitCode: null,
  lastError: null,
});

const base = {
  tcp: { host: '127.0.0.1', port: 4449, encoding: 'utf-8' },
  http: { host: '127.0.0.1', port: 5151 },
  tookMs: 2345,
  webUi: 'off' as const,
};

describe('readySummary', () => {
  it('lists what runs where, one row per component', () => {
    const text = readySummary({
      ...base,
      services: {
        playwright: service('running', '1.65.0'),
        mcp: service('running', '0.0.85'),
      },
      nativeInput: { available: true, backend: 'robotjs' },
    });
    expect(text.split('\n')).toEqual([
      'ready in 2.3s',
      expect.stringMatching(/^ {2}speech capture +127\.0\.0\.1:4449 \(/),
      expect.stringMatching(/^ {2}HTTP API +http:\/\/127\.0\.0\.1:5151$/),
      expect.stringMatching(/ws:\/\/127\.0\.0\.1:5151\/playwright \(1\.65\.0\)$/),
      expect.stringMatching(/http:\/\/127\.0\.0\.1:5151\/playwright-mcp \(0\.0\.85\)$/),
      expect.stringMatching(/^ {2}native input +robotjs$/),
    ]);
  });

  it('names the web UI when it is served', () => {
    const text = readySummary({
      ...base,
      webUi: 'running',
      services: {
        playwright: service('running', '1.65.0'),
        mcp: service('running', '0.0.85'),
      },
      nativeInput: { available: false, reason: 'not here' },
    });
    expect(text.split('\n')[1]).toMatch(/^ {2}Web UI +http:\/\/127\.0\.0\.1:5151$/);
    expect(text).toMatch(/\n {2}HTTP API +http:\/\/127\.0\.0\.1:5151\n/);
  });

  it('shows a web UI that failed to load as failed, without its URL', () => {
    const text = readySummary({
      ...base,
      webUi: 'failed',
      services: {
        playwright: service('running', '1.65.0'),
        mcp: service('running', '0.0.85'),
      },
      nativeInput: { available: false, reason: 'not here' },
    });
    expect(text.split('\n')[1]).toMatch(/^ {2}Web UI +FAILED, see the log above$/);
  });

  it('says so when a service is disabled', () => {
    const text = readySummary({
      ...base,
      services: {
        playwright: service('stopped', '1.65.0', false),
        mcp: service('running', '0.0.85'),
      },
      nativeInput: { available: false, reason: 'not here' },
    });
    expect(text).toMatch(/off \(disabled in the config\)/);
  });

  it('says so when a service failed or native input is off', () => {
    const text = readySummary({
      ...base,
      services: {
        playwright: service('failed', '1.65.0'),
        mcp: service('running', '0.0.85'),
      },
      nativeInput: { available: false, reason: 'not here' },
    });
    expect(text).toMatch(/FAILED, see the log above \(1\.65\.0\)/);
    expect(text).toMatch(/native input +off$/);
  });
});

describe('ReadySummary', () => {
  it('logs the summary', () => {
    const logger = new MemoryLogger();
    new ReadySummary(logger).ready({
      ...base,
      webUi: 'running',
      services: { playwright: service('running', '1'), mcp: service('running', '1') },
      nativeInput: { available: true, backend: 'robotjs' },
    });
    expect(logger.lines).toHaveLength(1);
    expect(logger.lines[0]).toMatch(/^info ready in 2\.3s\n +Web UI /);
  });
});
