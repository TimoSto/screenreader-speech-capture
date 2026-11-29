import { describe } from 'vitest';
import { FakeWindowSystem, RecordingInputInjector } from '../../bridge/test/fakes.js';
import { eventually, send, start } from '../../bridge/test/helpers.js';
import { FetchBridgeApi } from '../src/adapters/out/http/fetch-bridge-api.js';
import { bridgeApiContract, type Subject, type SubjectOptions } from './bridge-api-contract.js';
import { FakeBridgeApi, FakeClock } from './fakes.js';

/** The HTTP adapter against a bridge that records input instead of sending it. */
async function realBridge({ maxEntries }: SubjectOptions = {}): Promise<Subject> {
  const input = new RecordingInputInjector();
  const bridge = await start(maxEntries === undefined ? {} : { buffer: { maxEntries } }, {
    inputInjector: input,
    windowSystem: new FakeWindowSystem(),
  });
  const api = (clientName = 'tester') =>
    new FetchBridgeApi({
      baseUrl: () => Promise.resolve(`http://127.0.0.1:${bridge.httpPort}`),
      clientName,
    });
  const speak = async (...lines: string[]) => {
    await send(bridge.tcpPort, lines.map((line) => `${line}\r\n`).join(''));
    const last = () => api().listSpeech({ since: 0, limit: 1000 });
    await eventually(last, (page) => page.entries.some((e) => e.text === lines.at(-1)));
  };
  return {
    api,
    speak,
    sayAfterInput: (text) => {
      const sent = input.calls.length;
      void eventually(
        () => input.calls.length,
        (calls) => calls > sent,
      ).then(() => speak(text));
    },
  };
}

function fakeBridge({ maxEntries = Infinity }: SubjectOptions = {}): Promise<Subject> {
  const fake = new FakeBridgeApi();
  const clock = new FakeClock();
  fake.clock = clock;
  fake.maxEntries = maxEntries;
  return Promise.resolve({
    api: (clientName = 'tester') => {
      fake.clientName = clientName;
      return fake;
    },
    speak: (...lines) => Promise.resolve(fake.speak(...lines)),
    sayAfterInput: (text) => clock.at(clock.now() + 10, () => fake.speak(text)),
  });
}

describe('BridgeApi contract: FetchBridgeApi on a real bridge', () => {
  bridgeApiContract(realBridge);
});

describe('BridgeApi contract: the fake of the tests', () => {
  bridgeApiContract(fakeBridge);
});
