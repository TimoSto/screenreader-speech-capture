import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import type { ServiceStatus } from '../../../domain/child-service.js';
import { DEFAULT_CONFIG, mergeConfig, validatePatch } from '../../../domain/config/index.js';
import { ReadySummary, readySummary } from './ready-summary.js';

const service = (state: ServiceStatus['state'], version: string): ServiceStatus => ({
  state,
  version,
  port: 1,
  restarts: 0,
  exitCode: null,
  lastError: null,
});

const base = {
  routes: {
    playwright: { path: '/playwright', scheme: 'ws' },
    mcp: { path: '/playwright-mcp', scheme: 'http' },
  } as const,
  config: mergeConfig(
    DEFAULT_CONFIG,
    validatePatch({ http: { host: '127.0.0.1' }, tcp: { host: '127.0.0.1' } }),
  ),
  ports: { tcp: 4449, http: 5151 },
  tookMs: 2345,
  webUi: false,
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
      webUi: true,
      services: {
        playwright: service('running', '1.65.0'),
        mcp: service('running', '0.0.85'),
      },
      nativeInput: { available: false, reason: 'not here' },
    });
    expect(text.split('\n')[1]).toMatch(/^ {2}Web UI +http:\/\/127\.0\.0\.1:5151$/);
    expect(text).toMatch(/\n {2}HTTP API +http:\/\/127\.0\.0\.1:5151\n/);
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
  it('logs the summary, with the settings in use when the bridge is ready', () => {
    const logger = new MemoryLogger();
    let webUi = false;
    const { routes, config, ports, tookMs } = base;
    const report = new ReadySummary(logger, () => ({ routes, config, webUi }));
    webUi = true;
    report.ready({
      ports,
      tookMs,
      services: { playwright: service('running', '1'), mcp: service('running', '1') },
      nativeInput: { available: true, backend: 'robotjs' },
    });
    expect(logger.lines).toHaveLength(1);
    expect(logger.lines[0]).toMatch(/^info ready in 2\.3s\n +Web UI /);
  });
});
