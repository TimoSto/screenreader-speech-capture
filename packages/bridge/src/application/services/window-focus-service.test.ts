import { beforeEach, describe, expect, it } from 'vitest';
import {
  FakeClock,
  FakeProcessTree,
  FakeWindowSystem,
  MemoryLogger,
  RecordingInputInjector,
  settle,
} from '../../../test/fakes.js';
import { SpeechLog } from '../../domain/speech-log.js';
import { InputQueue } from '../support/input-queue.js';
import { NativeInputService } from './native-input-service.js';
import { TITLE_WAIT, WindowFocusService } from './window-focus-service.js';

const MCP = 100;
const SERVER = 200;

let clock: FakeClock;

function setup(pids: { mcp?: number | null; playwright?: number | null } = {}) {
  const windows = new FakeWindowSystem();
  // MCP → its Chrome (101) → a Chrome child (102); the Playwright server → two browsers.
  const processTree = new FakeProcessTree([
    [101, MCP],
    [102, 101],
    [201, SERVER],
    [202, SERVER],
  ]);
  const logger = new MemoryLogger();
  const injector = new RecordingInputInjector();
  const processes = {
    pid: (name: 'mcp' | 'playwright') => {
      const pid = pids[name];
      return pid === undefined ? (name === 'mcp' ? MCP : SERVER) : pid;
    },
  };
  const { signal: shutdown } = new AbortController();
  const queue = new InputQueue({ shutdown, logger });
  const log = new SpeechLog(100);
  const input = new NativeInputService({
    injector,
    windows,
    processTree,
    processes,
    clock,
    log,
    logger,
    queue,
  });
  const service = new WindowFocusService({
    windows,
    processTree,
    queue,
    processes,
    clock,
    log,
    logger,
  });
  const marked = () => log.page(0).entries.map((e) => e.text);
  return { windows, service, input, injector, logger, marked, pids };
}

beforeEach(() => (clock = new FakeClock()));

describe('WindowFocusService', () => {
  it('focuses nothing for a client that left while its request was queued', async () => {
    const { windows, service, input } = setup();
    windows.addWindow(101, 'Checkout - Chromium');
    let open!: () => void;
    const opened = new Promise<void>((resolve) => (open = resolve));
    const earlier = input.pressKeys({ keys: 'a' }, { beforeInject: () => opened });
    const client = new AbortController();
    const result = settle(service.focus({ target: 'mcp', signal: client.signal }));
    client.abort(new Error('the client hung up'));
    open();
    await earlier;
    await clock.advance(0);
    expect(result.error).toMatchObject({ message: 'the client hung up' });
    expect(windows.focused).toEqual([]);
  });

  it('looks in the process the service has when its turn comes, after a restart', async () => {
    const { windows, service, input, pids } = setup();
    let open!: () => void;
    const opened = new Promise<void>((resolve) => (open = resolve));
    const earlier = input.pressKeys({ keys: 'a' }, { beforeInject: () => opened });
    const queued = service.focus({ target: 'mcp' });
    // The fake's other tree stands in for the one of the restarted service.
    pids.mcp = SERVER;
    windows.addWindow(201, 'After the restart - Chromium');
    open();
    await earlier;
    await expect(queued).resolves.toMatchObject({ pid: 201 });
  });

  it('says so when the service stopped while the request was queued', async () => {
    const { service, input, pids } = setup();
    let open!: () => void;
    const opened = new Promise<void>((resolve) => (open = resolve));
    const earlier = input.pressKeys({ keys: 'a' }, { beforeInject: () => opened });
    const queued = settle(service.focus({ target: 'mcp' }));
    pids.mcp = null;
    open();
    await earlier;
    await clock.advance(0);
    expect(queued.error).toMatchObject({ message: 'Playwright MCP is not running' });
  });

  it('stops looking for the title when the client leaves, and focuses nothing', async () => {
    const { windows, service } = setup();
    const client = new AbortController();
    const result = settle(service.focus({ target: 'mcp', title: 'marker', signal: client.signal }));
    await clock.advance(TITLE_WAIT.pollMs);
    client.abort(new Error('the client hung up'));
    await clock.advance(0);
    expect(result.error).toBeDefined();
    windows.addWindow(101, 'marker - Chromium');
    await clock.advance(TITLE_WAIT.timeoutMs);
    expect(windows.focused).toEqual([]);
  });

  it('refuses at once where windows can not be managed, whether the service runs or not', async () => {
    const { windows, service } = setup({ playwright: null });
    windows.addWindow(101, 'Checkout - Chromium');
    windows.availability = { available: false, reason: 'only on Windows' };
    await expect(service.focus({ target: 'mcp' })).rejects.toMatchObject({
      kind: 'input-disabled',
      message: "Windows can't be brought to the front: only on Windows",
    });
    await expect(service.focus({ target: 'playwright' })).rejects.toMatchObject({
      kind: 'input-disabled',
    });
    expect(windows.focused).toEqual([]);
  });

  it('marks a focus that worked, without the window title', async () => {
    const { windows, service, marked } = setup();
    windows.addWindow(101, 'marker-1234 - Chromium');
    await service.focus({ target: 'mcp', title: 'marker-1234' });
    expect(marked()).toEqual(['focus: mcp']);
  });

  it('marks nothing when no window is focused', async () => {
    const { windows, service, marked } = setup();
    await expect(service.focus({ target: 'mcp' })).rejects.toMatchObject({ kind: 'not-found' });
    windows.addWindow(101, 'Checkout - Chromium');
    windows.refuse = true;
    await expect(service.focus({ target: 'mcp' })).rejects.toMatchObject({
      kind: 'focus-failed',
    });
    expect(marked()).toEqual([]);
  });

  it("brings the front-most window of the target's tree to the front", async () => {
    const { windows, service, logger } = setup();
    windows.addWindow(999, 'Editor');
    windows.addWindow(201, 'Test page - Chromium');
    const mcp = windows.addWindow(101, 'Checkout - Chromium');
    windows.addWindow(102, 'Older MCP window - Chromium');
    await expect(service.focus({ target: 'mcp' })).resolves.toEqual({
      title: 'Checkout - Chromium',
      pid: 101,
    });
    expect(windows.focused).toEqual([mcp]);
    expect(logger.lines).toContain('debug focus mcp: "Checkout - Chromium" (pid 101)');
  });

  it('ignores windows without a title', async () => {
    const { windows, service } = setup();
    windows.addWindow(101, '');
    windows.addWindow(102, 'Page - Chromium');
    await expect(service.focus({ target: 'mcp' })).resolves.toMatchObject({ pid: 102 });
  });

  it("picks the window with the title marker among the server's browsers", async () => {
    const { windows, service } = setup();
    windows.addWindow(201, 'Other test - Chromium');
    windows.addWindow(202, 'sr-focus-abc - Chromium');
    await expect(service.focus({ target: 'playwright', title: 'sr-focus-abc' })).resolves.toEqual({
      title: 'sr-focus-abc - Chromium',
      pid: 202,
    });
  });

  it('waits for a title the browser sets late', async () => {
    const { windows, service } = setup();
    const window = windows.addWindow(201, 'Loading - Chromium');
    const result = settle(service.focus({ target: 'playwright', title: 'sr-focus-x' }));
    await clock.advance(300);
    expect(result.done).toBe(false);
    windows.windows = [{ ...window, title: 'sr-focus-x - Chromium' }];
    await clock.advance(TITLE_WAIT.pollMs);
    expect(result.value).toEqual({ title: 'sr-focus-x - Chromium', pid: 201 });
  });

  it('answers NOT_FOUND when the marker never shows up', async () => {
    const { windows, service } = setup();
    windows.addWindow(999, 'sr-focus-x - Chromium'); // not the server's
    const result = settle(service.focus({ target: 'playwright', title: 'sr-focus-x' }));
    await clock.advance(TITLE_WAIT.timeoutMs);
    expect(result.error).toMatchObject({ kind: 'not-found', details: { target: 'playwright' } });
    expect(windows.focused).toEqual([]);
  });

  it('answers NOT_FOUND when the service is not running or has no window', async () => {
    await expect(setup({ mcp: null }).service.focus({ target: 'mcp' })).rejects.toMatchObject({
      kind: 'not-found',
      message: 'Playwright MCP is not running',
      details: { target: 'mcp' },
    });
    await expect(setup().service.focus({ target: 'mcp' })).rejects.toMatchObject({
      kind: 'not-found',
      message:
        'Playwright MCP has no browser window yet (it opens its browser on the first browser tool call)',
      details: { target: 'mcp' },
    });
    await expect(setup().service.focus({ target: 'playwright' })).rejects.toMatchObject({
      message:
        'The Playwright server has no browser window yet (it opens one when a test launches a headed browser)',
    });
  });

  it('answers FOCUS_FAILED when Windows refuses', async () => {
    const { windows, service } = setup();
    windows.addWindow(101, 'Page - Chromium');
    windows.refuse = true;
    await expect(service.focus({ target: 'mcp' })).rejects.toMatchObject({
      kind: 'focus-failed',
    });
  });

  it('checks the request', async () => {
    const { service } = setup();
    await expect(service.focus({ target: 'nope' as never })).rejects.toMatchObject({
      kind: 'invalid',
      details: { field: 'target' },
    });
    await expect(service.focus({ target: 'mcp', title: '' })).rejects.toMatchObject({
      details: { field: 'title' },
    });
  });

  it('runs in the input queue, after input already queued', async () => {
    const { windows, service, input, injector } = setup();
    windows.addWindow(101, 'Page - Chromium');
    const order: string[] = [];
    const tap = injector.keyTap.bind(injector);
    injector.keyTap = async (key) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      order.push(`key ${key}`);
      return tap(key);
    };
    const keys = input.pressKeys({ keys: 'h' });
    const focused = service.focus({ target: 'mcp' }).then(() => order.push('focus'));
    await clock.advance(10);
    await Promise.all([keys, focused]);
    expect(order).toEqual(['key h', 'focus']);
  });
});
