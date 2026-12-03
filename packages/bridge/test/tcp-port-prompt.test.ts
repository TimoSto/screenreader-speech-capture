import net from 'node:net';
import type { ConfigDto, StatusDto } from '@screenreader-speech-capture/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { OperatorPrompt } from '../src/application/ports/out/operator-prompt.js';
import { PortUnavailableError } from '../src/domain/errors.js';
import type { Bridge } from '../src/main.js';
import { MemoryConfigStore } from './fakes.js';
import { eventually, freePort, send, start } from './helpers.js';

const blockers: net.Server[] = [];
afterEach(async () => {
  await Promise.all(
    blockers.splice(0).map((s) => new Promise((resolve) => s.close(() => resolve(undefined)))),
  );
});

/** A loopback port something else listens on. */
async function busyPort(): Promise<number> {
  const blocker = net.createServer();
  blockers.push(blocker);
  await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  return (blocker.address() as net.AddressInfo).port;
}

/** Answers with `answers` in turn, then cancels. */
function scripted(answers: (string | undefined)[]): OperatorPrompt & { questions: string[] } {
  const questions: string[] = [];
  return {
    questions,
    ask: (question) => {
      questions.push(question);
      return Promise.resolve(answers.shift());
    },
  };
}

async function get<T>(bridge: Bridge, path: string): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${bridge.httpPort}/api/v1${path}`);
  return (await response.json()) as T;
}

describe('a TCP port that is in use at startup', () => {
  it('is replaced by the port the person enters, which is used now and saved', async () => {
    const taken = await busyPort();
    const alsoTaken = await busyPort();
    const free = await freePort();
    const store = new MemoryConfigStore({ tcp: { port: taken } });
    const prompt = scripted(['abc', String(alsoTaken), String(free)]);

    const bridge = await start({}, { store, prompt, tcpPortFromStore: true });

    expect(bridge.tcpPort).toBe(free);
    expect(prompt.questions).toHaveLength(3);
    expect(store.saved).toEqual({ tcp: { port: free } });
    await send(free, 'hello\r\n');
    const entries = await eventually(
      () => bridge.speech.list({ since: 0, limit: 10 }).entries,
      (list) => list.length === 1,
    );
    expect(entries.map((entry) => entry.text)).toEqual(['hello']);
    expect((await get<StatusDto>(bridge, '/status')).tcp.port).toBe(free);
    expect((await get<ConfigDto>(bridge, '/config')).tcp.port).toBe(free);
    expect((await get<ConfigDto>(bridge, '/config?view=saved')).tcp.port).toBe(free);
  });

  it('fails the start as before when the person quits, and saves nothing', async () => {
    const taken = await busyPort();
    const store = new MemoryConfigStore({ tcp: { port: taken } });

    const error = await start({}, { store, prompt: scripted(['']), tcpPortFromStore: true }).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(PortUnavailableError);
    expect((error as Error).message).toContain(`Cannot listen on 127.0.0.1:${taken}`);
    expect(store.saved).toBeUndefined();
  });

  it('is not asked for when a flag sets it', async () => {
    const taken = await busyPort();
    const prompt = scripted([String(await freePort())]);

    await expect(start({ tcp: { port: taken } }, { prompt })).rejects.toThrow(
      'a flag or environment variable sets this port',
    );
    expect(prompt.questions).toEqual([]);
  });
});
