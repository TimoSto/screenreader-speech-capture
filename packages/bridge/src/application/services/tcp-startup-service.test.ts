import { describe, expect, it } from 'vitest';
import { MemoryConfigStore, MemoryLogger } from '../../../test/fakes.js';
import { DEFAULT_CONFIG, mergeConfig, type ConfigPatch } from '../../domain/config/index.js';
import { PortUnavailableError } from '../../domain/errors.js';
import type { PortListener } from '../ports/out/listener.js';
import type { OperatorPrompt } from '../ports/out/operator-prompt.js';
import { ConfigService } from './config-service.js';
import { TcpStartupService } from './tcp-startup-service.js';

/** Listens on any port but the busy and the denied ones. */
class FakeListener implements PortListener {
  readonly tried: number[] = [];
  listening: number | undefined;
  failure: Error | undefined;

  constructor(
    private readonly busy: number[] = [],
    private readonly denied: number[] = [],
  ) {}

  start(port: number): Promise<number> {
    this.tried.push(port);
    if (this.failure) return Promise.reject(this.failure);
    if (this.busy.includes(port)) {
      return Promise.reject(
        new PortUnavailableError(`Cannot listen on :${port}: in use`, port, 'in-use'),
      );
    }
    if (this.denied.includes(port)) {
      return Promise.reject(
        new PortUnavailableError(`Cannot listen on :${port}: denied`, port, 'denied'),
      );
    }
    this.listening = port;
    return Promise.resolve(port);
  }

  stop(): Promise<void> {
    this.listening = undefined;
    return Promise.resolve();
  }
}

/** Answers with `answers` in turn, then cancels. */
class ScriptedPrompt implements OperatorPrompt {
  readonly questions: string[] = [];

  constructor(private readonly answers: (string | undefined)[]) {}

  ask(question: string): Promise<string | undefined> {
    this.questions.push(question);
    return Promise.resolve(this.answers.shift());
  }
}

function setup(
  options: {
    file?: ConfigPatch;
    busy?: number[];
    denied?: number[];
    answers?: (string | undefined)[];
    noPrompt?: boolean;
    pinnedBy?: string;
  } = {},
) {
  const file = options.file ?? {};
  const store = new MemoryConfigStore(file);
  const logger = new MemoryLogger();
  const config = new ConfigService({
    store,
    logger,
    active: mergeConfig(DEFAULT_CONFIG, file),
    file,
  });
  const listener = new FakeListener(options.busy, options.denied);
  const prompt = new ScriptedPrompt(options.answers ?? []);
  const service = new TcpStartupService({
    listener,
    config,
    ...(options.noPrompt === true ? {} : { prompt }),
    ...(options.pinnedBy === undefined ? {} : { pinnedBy: options.pinnedBy }),
    configLocation: store.location,
    logger,
  });
  return { service, listener, prompt, store, config, logger };
}

describe('TcpStartupService', () => {
  it('listens on tcp.port and asks nothing when it is free', async () => {
    const { service, listener, prompt, store } = setup({ file: { tcp: { port: 5000 } } });
    await expect(service.start()).resolves.toBe(5000);
    expect(listener.listening).toBe(5000);
    expect(prompt.questions).toEqual([]);
    expect(store.saved).toBeUndefined();

    await service.stop();
    expect(listener.listening).toBeUndefined();
  });

  it('passes on any failure that is not about the port', async () => {
    const { service, listener, prompt } = setup();
    listener.failure = new Error('no such address');
    await expect(service.start()).rejects.toThrow('no such address');
    expect(prompt.questions).toEqual([]);
  });

  it('asks nothing for port 0', async () => {
    const { service, prompt } = setup({ file: { tcp: { port: 0 } }, busy: [0] });
    await expect(service.start()).rejects.toBeInstanceOf(PortUnavailableError);
    expect(prompt.questions).toEqual([]);
  });

  it('asks nothing when a flag sets the port, and says where to change it', async () => {
    const { service, prompt } = setup({ busy: [4449], pinnedBy: '--tcp-port' });
    const error = await service.start().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PortUnavailableError);
    expect((error as Error).message).toBe(
      'Cannot listen on :4449: in use. --tcp-port sets this port: choose a free one there',
    );
    expect(prompt.questions).toEqual([]);
  });

  it('says how to choose a port when nobody can answer', async () => {
    const { service } = setup({ busy: [4449], noPrompt: true });
    const error = await service.start().catch((e: unknown) => e);
    expect(error).toMatchObject({ port: 4449, reason: 'in-use' });
    expect((error as Error).message).toBe(
      'Cannot listen on :4449: in use. Start with --tcp-port <port>, or set tcp.port in memory:config.json',
    );
  });

  it('asks again until a port is valid and free, then listens on it and saves it', async () => {
    const { service, listener, prompt, store, config, logger } = setup({
      file: { log: { level: 'debug' } },
      busy: [4449, 6000],
      denied: [6001],
      answers: ['abc', '0', '70000', '5151', '6000', '6001', ' 6002 '],
    });

    await expect(service.start()).resolves.toBe(6002);

    expect(listener.listening).toBe(6002);
    expect(listener.tried).toEqual([4449, 6000, 6001, 6002]);
    expect(prompt.questions).toHaveLength(7);
    expect(prompt.questions[0]).toBe(
      "TCP port 4449 can't be used. TCP port for the socket voice (Enter to quit): ",
    );
    expect(store.saved).toEqual({ log: { level: 'debug' }, tcp: { port: 6002 } });
    expect(config.get().tcp.port).toBe(6002);
    expect(config.getSaved().tcp.port).toBe(6002);
    expect(logger.lines).toEqual([
      'warn Cannot listen on :4449: in use',
      'warn "abc" is not a port number',
      'warn port 0 picks another port on every start, but the voice needs a fixed one',
      expect.stringMatching(/^warn tcp\.port: /),
      'warn tcp.port: port 5151 is already used by http.port',
      'warn Cannot listen on :6000: in use',
      'warn Cannot listen on :6001: denied',
      'info tcp.port: 4449 → 6002, saved to memory:config.json',
      'warn speech capture listens on port 6002 instead of 4449: point the socket voice to it (docs/usage/vm-setup.md#more-voices--other-ports)',
    ]);
  });

  it('refuses a port an enabled child service uses', async () => {
    const { service, logger } = setup({ busy: [4449], answers: ['3000', '6002'] });
    await expect(service.start()).resolves.toBe(6002);
    expect(logger.lines).toContain('warn tcp.port: port 3000 is already used by playwright.port');
  });

  it.each([[''], ['q'], ['QUIT'], [undefined]])(
    'gives up at %j and saves nothing',
    async (answer) => {
      const { service, listener, store } = setup({ busy: [4449], answers: ['abc', answer] });
      const error = await service.start().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PortUnavailableError);
      expect((error as Error).message).toContain('Start with --tcp-port <port>');
      expect(listener.listening).toBeUndefined();
      expect(store.saved).toBeUndefined();
    },
  );

  it('keeps the chosen port when it cannot be saved, and says how to use it next time', async () => {
    const { service, store, logger } = setup({ busy: [4449], answers: ['6002'] });
    store.failSave = true;
    await expect(service.start()).resolves.toBe(6002);
    expect(logger.lines).toContain(
      'warn tcp.port 6002 could not be saved to memory:config.json (disk full): start with --tcp-port 6002 next time',
    );
  });

  it('passes on a failure that is not about the port while asking', async () => {
    const { service, listener } = setup({ busy: [4449], answers: ['6002'] });
    const start = service.start();
    listener.failure = new Error('out of file handles');
    await expect(start).rejects.toThrow('out of file handles');
  });
});
