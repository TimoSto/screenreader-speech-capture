import { describe } from 'vitest';
import {
  FakeProcessTree,
  FakeWindowSystem,
  RecordingInputInjector,
} from '../../bridge/test/fakes.js';
import { eventually, freePort, send, start } from '../../bridge/test/helpers.js';
import { fakeLaunch } from '../../bridge/test/processes.js';
import { SystemClock } from '../src/adapters/out/clock/system-clock.js';
import { FetchBridgeApi } from '../src/adapters/out/http/fetch-bridge-api.js';
import { bridgeApiContract, type Subject, type SubjectOptions } from './bridge-api-contract.js';
import { FakeBridgeApi, FakeClock, readAll } from './fakes.js';

// Above every pid of Linux and macOS, so neither is the fake server's.
const BROWSER_PID = 2 ** 30;
const OTHER_PID = BROWSER_PID + 1;

/** The HTTP adapter against a bridge that records input instead of sending it. */
async function realBridge({ maxEntries, browserForChords }: SubjectOptions = {}): Promise<Subject> {
  const input = new RecordingInputInjector();
  const windowSystem = new FakeWindowSystem();
  const processTree = new FakeProcessTree();
  const withBrowser = browserForChords !== undefined;
  const bridge = await start(
    {
      ...(maxEntries === undefined ? {} : { buffer: { maxEntries } }),
      ...(withBrowser ? { playwright: { enabled: true, port: await freePort() } } : {}),
    },
    { inputInjector: input, windowSystem, processTree, playwrightLaunch: fakeLaunch() },
  );
  // The live feed's requests can be cut, as a network would cut them.
  let network = new AbortController();
  const cuttable: typeof fetch = (url, init) =>
    fetch(
      url,
      typeof url === 'string' && url.includes('/speech/stream') && init?.signal
        ? { ...init, signal: AbortSignal.any([init.signal, network.signal]) }
        : init,
    );
  const api = (clientName = 'tester') =>
    new FetchBridgeApi({
      clock: new SystemClock(),
      fetch: cuttable,
      baseUrl: () => Promise.resolve(`http://127.0.0.1:${bridge.httpPort}`),
      clientName,
    });
  if (withBrowser) {
    await eventually(
      () => api().status(),
      (status) => status.playwright.state === 'running',
    );
    const browser = windowSystem.addWindow(BROWSER_PID, 'Checkout - Chromium');
    const other = windowSystem.addWindow(OTHER_PID, 'Editor');
    // The browser belongs to the server, whatever pid the server's process has.
    processTree.treeOf = (root) => Promise.resolve(new Set([root, BROWSER_PID]));
    const loseFocus = () => {
      if (input.calls.length >= browserForChords) windowSystem.windows = [other, browser];
    };
    loseFocus();
    const tap = input.keyTap.bind(input);
    input.keyTap = async (key) => {
      await tap(key);
      loseFocus();
    };
  }
  const speak = async (...lines: string[]) => {
    await send(bridge.tcpPort, lines.map((line) => `${line}\r\n`).join(''));
    const last = () => readAll(api().readSpeech({ since: 0 }));
    await eventually(last, (page) => page.entries.some((e) => e.text === lines.at(-1)));
  };
  const afterInput = (action: () => unknown) => {
    const sent = input.calls.length;
    void eventually(
      () => input.calls.length,
      (calls) => calls > sent,
    ).then(action);
  };
  return {
    api,
    speak,
    afterInput,
    dropFeeds: () => {
      network.abort(new Error('the network dropped'));
      network = new AbortController();
    },
    sayAfterInput: (text) => afterInput(() => speak(text)),
  };
}

function fakeBridge({
  maxEntries = Infinity,
  browserForChords = 0,
}: SubjectOptions = {}): Promise<Subject> {
  const fake = new FakeBridgeApi();
  const clock = new FakeClock();
  fake.clock = clock;
  fake.maxEntries = maxEntries;
  fake.browserForChords = browserForChords;
  return Promise.resolve({
    api: (clientName = 'tester') => {
      fake.clientName = clientName;
      return fake;
    },
    speak: (...lines) => Promise.resolve(fake.speak(...lines)),
    dropFeeds: () => fake.dropStreams(new Error('the network dropped')),
    afterInput: (action) => clock.at(clock.now() + 10, action),
    sayAfterInput: (text) => clock.at(clock.now() + 10, () => fake.speak(text)),
  });
}

describe('BridgeApi contract: FetchBridgeApi on a real bridge', () => {
  bridgeApiContract(realBridge);
});

describe('BridgeApi contract: the fake of the tests', () => {
  bridgeApiContract(fakeBridge);
});
