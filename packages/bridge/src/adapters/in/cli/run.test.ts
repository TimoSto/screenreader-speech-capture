import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { ConfigError } from '../../../application/ports/in/prepare-config.js';
import { invalidField } from '../../../domain/errors.js';
import type { LifecycleProcess } from './lifecycle.js';
import { type BridgeCliDeps, runBridgeCli, type SaveOptions, type StartOptions } from './run.js';

class FakeProcess extends EventEmitter implements LifecycleProcess {
  readonly platform = 'linux';
  exit(): void {}
}

function setup(overrides: Partial<BridgeCliDeps> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const started: StartOptions[] = [];
  const saved: SaveOptions[] = [];
  const deps: BridgeCliDeps = {
    version: '1.2.3',
    env: {},
    proc: new FakeProcess(),
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
    start: (options) => {
      started.push(options);
      return Promise.resolve({ log: new MemoryLogger(), stop: () => Promise.resolve() });
    },
    save: (options) => {
      saved.push(options);
      return Promise.resolve('/home/me/config.json');
    },
    flush: () => Promise.resolve(),
    killChildProcessesNow: () => undefined,
    ...overrides,
  };
  return { deps, out, err, started, saved };
}

describe('runBridgeCli', () => {
  it('shows the help and the version, and exits with 0', async () => {
    const { deps, out } = setup();
    expect(await runBridgeCli(['--help'], deps)).toBe(0);
    expect(out.join('')).toContain('--tcp-port <n>');
    expect(await runBridgeCli(['--version'], deps)).toBe(0);
    expect(out.at(-1)).toBe('1.2.3\n');
  });

  it('refuses an unknown flag with exit code 2', async () => {
    const { deps, err, started } = setup();
    expect(await runBridgeCli(['--nope'], deps)).toBe(2);
    expect(err.join('')).toMatch(/^screenreader-speech-capture-bridge: .*--nope/);
    expect(err.join('')).toContain('Run with --help');
    expect(started).toEqual([]);
  });

  it('starts the bridge with the flags, variables and config file, and keeps running', async () => {
    const { deps, started } = setup({ env: { SR_SPEECH_HTTP_PORT: '5200' } });
    expect(await runBridgeCli(['--tcp-port', '4450', '--config', 'c.json'], deps)).toBeUndefined();
    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({
      version: '1.2.3',
      overrides: { tcp: { port: 4450 }, http: { port: 5200 } },
      configFile: 'c.json',
    });
    expect([...started[0]!.overrideSources.values()]).toEqual([
      '--tcp-port',
      'SR_SPEECH_HTTP_PORT',
    ]);
  });

  it('says why the bridge did not start: 2 for a setting, 1 for anything else', async () => {
    const invalid = setup({ start: () => Promise.reject(new ConfigError('tcp.port: too big')) });
    expect(await runBridgeCli([], invalid.deps)).toBe(2);
    expect(invalid.err).toEqual(['screenreader-speech-capture-bridge: tcp.port: too big\n']);

    const broken = setup({ start: () => Promise.reject(new Error('port in use')) });
    expect(await runBridgeCli([], broken.deps)).toBe(1);
    expect(broken.err).toEqual([
      'screenreader-speech-capture-bridge: failed to start: port in use\n',
    ]);
  });

  it('saves only the flags, names the variables that win, and exits with 0', async () => {
    const { deps, out, saved, started } = setup({ env: { SR_SPEECH_TCP_PORT: '4451' } });
    expect(await runBridgeCli(['--save-config', '--tcp-port', '4450'], deps)).toBe(0);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.settings).toEqual({ tcp: { port: 4450 } });
    expect(saved[0]!.environment).toEqual({
      settings: { tcp: { port: 4451 } },
      sources: new Map([['tcp.port', 'SR_SPEECH_TCP_PORT']]),
    });
    expect(out).toEqual(['Saved tcp.port = 4450 to /home/me/config.json\n']);
    expect(started).toEqual([]);
  });

  it('fails to save with 2 for an invalid setting, 1 for anything else', async () => {
    const invalid = setup({ save: () => Promise.reject(invalidField('tcp.port', 'too big')) });
    expect(await runBridgeCli(['--save-config', '--tcp-port', '1'], invalid.deps)).toBe(2);
    expect(invalid.err.join('')).toContain('too big');

    const broken = setup({ save: () => Promise.reject(new Error('EACCES')) });
    expect(await runBridgeCli(['--save-config', '--tcp-port', '1'], broken.deps)).toBe(1);
    expect(broken.err).toEqual(['screenreader-speech-capture-bridge: EACCES\n']);
  });
});
