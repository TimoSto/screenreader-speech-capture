import { SpeechEvents } from '../support/speech-events.js';
import { getEventListeners } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FakeClock,
  FakeProcessTree,
  FakeWindowSystem,
  MemoryLogger,
  RecordingInputInjector,
  speechLog,
  settle,
  FakeEventLoop,
  windowId,
} from '../../../test/fakes.js';
import type { AppError } from '../../domain/errors.js';
import type { Clock } from '../ports/out/clock.js';
import type { InputCaptureResult } from '../ports/in/capture-input.js';
import { shuttingDown } from '../../domain/errors.js';
import { InputCaptureService } from './input-capture-service.js';
import { InputQueue } from '../support/input-queue.js';
import { NativeInputService } from './native-input-service.js';
import { SpeechService } from './speech-service.js';

/** An injector that runs `onTap` when a key is tapped, as if the screen reader spoke at once. */
class SpeakingInjector extends RecordingInputInjector {
  onTap: ((key: string) => void) | undefined;
  /** How long a tap takes. */
  tapMs = 0;

  readonly #clock: Clock;

  constructor(clock: Clock) {
    super();
    this.#clock = clock;
  }

  override async keyTap(key: string): Promise<void> {
    this.onTap?.(key);
    if (this.tapMs > 0) await this.#clock.sleep(this.tapMs);
    return super.keyTap(key);
  }
}

let clock: FakeClock;

function setup(maxEntries = 100) {
  const events = new SpeechEvents();
  const log = speechLog(events, maxEntries, 1, () => clock.monotonic());
  const speech = new SpeechService({ log, events, clock, eventLoop: new FakeEventLoop() });
  const injector = new SpeakingInjector(clock);
  const windows = new FakeWindowSystem();
  const logger = new MemoryLogger();
  const processes = { pid: () => 100 };
  const shutdown = new AbortController();
  const input = new NativeInputService({
    injector,
    windows,
    processTree: new FakeProcessTree(),
    processes,
    clock,
    log,
    logger,
    queue: new InputQueue({ shutdown: shutdown.signal, logger }),
  });
  const captures = new InputCaptureService({
    input,
    log,
    events,
    clock,
    eventLoop: new FakeEventLoop(),
    shutdown: shutdown.signal,
  });
  const say = (text: string) =>
    speech.record({ text, voice: null, connectionId: 1, source: 'tcp' });
  return { captures, events, input, injector, windows, say, speech, shutdown, logger };
}

const texts = (result: InputCaptureResult | undefined) => result?.entries.map((e) => e.text);

beforeEach(() => (clock = new FakeClock()));

describe('InputCaptureService', () => {
  it.each([
    [
      'the client leaves',
      (client: AbortController, _shutdown: AbortController) =>
        client.abort(new Error('the client hung up')),
    ],
    [
      'the bridge shuts down',
      (_client: AbortController, shutdown: AbortController) => shutdown.abort(shuttingDown()),
    ],
  ])('sends no further chord when %s mid-sequence', async (_name, stop) => {
    const { captures, injector, shutdown } = setup();
    const client = new AbortController();
    const result = settle(
      captures.pressKeys({
        keys: ['a', 'b', 'c'],
        delayMs: 1000,
        capture: {},
        signal: client.signal,
      }),
    );
    await clock.advance(100);
    stop(client, shutdown);
    await clock.advance(5000);
    expect(result.error).toBeDefined();
    expect(injector.calls).toEqual(['tap a']);
  });

  it('does not wait for the speech to settle when input is off', async () => {
    const { captures, injector, say } = setup();
    say('still talking');
    injector.availability = { available: false, reason: 'no robotjs' };
    const result = settle(captures.pressKeys({ keys: 'a', capture: { settleMs: 5000 } }));
    await clock.advance(0);
    expect(result.error).toMatchObject({ kind: 'input-disabled' });
  });

  it('records the speech after the input until it pauses', async () => {
    const { captures, say } = setup();
    say('before');
    const result = settle(captures.pressKeys({ keys: 'h', capture: { quietForMs: 500 } }));
    await clock.advance(100);
    say('Heading level 1');
    await clock.advance(300);
    say('Welcome');
    await clock.advance(499);
    expect(result.done).toBe(false);
    await clock.advance(1);
    // The input's marker: after the earlier speech, and not part of the capture.
    expect(result.value).toMatchObject({ status: 'silent', startSeq: 2, omitted: 0 });
    expect(texts(result.value)).toEqual(['Heading level 1', 'Welcome']);
  });

  it('reads the start right before the input, in the input queue', async () => {
    const { captures, input, injector, say } = setup();
    // Another request holds the queue; speech while it runs is not this capture's.
    injector.onTap = (key) => {
      if (key === 'a') say('from a');
      if (key === 'h') say('from h');
    };
    void input.pressKeys({ keys: 'a' });
    const result = settle(captures.pressKeys({ keys: 'h', capture: {} }));
    await clock.advance(500);
    // After the marker of 'a' (1), its speech (2) and the marker of 'h' (3).
    expect(result.value).toMatchObject({ status: 'silent', startSeq: 3 });
    expect(texts(result.value)).toEqual(['from h']);
  });

  it('names the window the input went to, read after settling', async () => {
    const { captures, windows, say } = setup();
    windows.addWindow(1, 'Before');
    say('trailing');
    const result = settle(
      captures.pressKeys({ keys: 'h', capture: { settleMs: 500, firstWithinMs: 100 } }),
    );
    await clock.advance(100);
    windows.windows.unshift({ id: windowId(2), pid: 2, title: 'Dialog' });
    await clock.advance(500);
    expect(result.value).toMatchObject({
      status: 'no-speech',
      window: { pid: 2, title: 'Dialog' },
    });
  });

  it('counts speech spoken while the input is sent as the first speech', async () => {
    const { captures, injector, say } = setup();
    injector.onTap = () => say('at once');
    const result = settle(captures.pressKeys({ keys: 'h', capture: { quietForMs: 200 } }));
    await clock.advance(200);
    expect(result.value).toMatchObject({ status: 'silent' });
    expect(texts(result.value)).toEqual(['at once']);
  });

  it('answers no-speech when nothing is said within firstWithinMs', async () => {
    const { captures, say } = setup();
    const result = settle(
      captures.click({ x: 1, y: 2, capture: { firstWithinMs: 1000, quietForMs: 100 } }),
    );
    await clock.advance(999);
    expect(result.done).toBe(false);
    await clock.advance(1);
    expect(result.value).toMatchObject({ status: 'no-speech', entries: [] });
    say('too late');
  });

  it('answers timeout with the speech when it does not pause', async () => {
    const { captures, say } = setup();
    const result = settle(
      captures.pressKeys({ keys: 'h', capture: { quietForMs: 300, timeoutMs: 1000 } }),
    );
    await clock.advance(0);
    for (let i = 0; i < 6; i++) {
      say(`line ${i}`);
      await clock.advance(200);
    }
    expect(result.value).toMatchObject({ status: 'timeout' });
    expect(texts(result.value)).toEqual(['line 0', 'line 1', 'line 2', 'line 3', 'line 4']);
  });

  it('waits for the speech of the last key when the keys are far apart', async () => {
    const { captures, injector, say } = setup();
    injector.onTap = (key) =>
      void clock.sleep(100).then(() => {
        say(`from ${key}`);
      });
    const result = settle(
      captures.pressKeys({ keys: ['a', 'b', 'c'], delayMs: 1000, capture: { quietForMs: 500 } }),
    );
    await clock.advance(2599);
    expect(result.done).toBe(false);
    await clock.advance(1);
    expect(result.value).toMatchObject({ status: 'silent' });
    expect(texts(result.value)).toEqual(['from a', 'from b', 'from c']);
  });

  it('counts the silence from the end of the input when the speech came before it', async () => {
    const { captures, injector, say } = setup();
    injector.onTap = () => say('early');
    injector.tapMs = 400;
    const result = settle(captures.pressKeys({ keys: 'h', capture: { quietForMs: 500 } }));
    await clock.advance(899);
    expect(result.done).toBe(false);
    await clock.advance(1);
    expect(result.value).toMatchObject({ status: 'silent' });
  });

  it('starts at the head of the log with mark: false', async () => {
    const { captures, say } = setup();
    say('before');
    const result = settle(
      captures.pressKeys({ keys: 'h', mark: false, capture: { firstWithinMs: 100 } }),
    );
    await clock.advance(100);
    expect(result.value).toMatchObject({ status: 'no-speech', startSeq: 1 });
  });

  it('leaves markers out', async () => {
    const { captures, speech, say } = setup();
    const result = settle(captures.pressKeys({ keys: 'h', capture: { quietForMs: 100 } }));
    await clock.advance(0);
    speech.addMarker('step');
    say('spoken');
    await clock.advance(100);
    expect(texts(result.value)).toEqual(['spoken']);
  });

  it('waits for settleMs of silence before the input', async () => {
    const { captures, injector, say } = setup();
    say('trailing');
    const result = settle(
      captures.pressKeys({ keys: 'h', capture: { settleMs: 300, quietForMs: 100 } }),
    );
    await clock.advance(200);
    say('still trailing');
    await clock.advance(299);
    expect(injector.calls).toEqual([]);
    await clock.advance(1);
    expect(injector.calls).toEqual(['tap h']);
    say('after h');
    await clock.advance(100);
    expect(result.value).toMatchObject({ status: 'silent', startSeq: 3 });
    expect(texts(result.value)).toEqual(['after h']);
  });

  it.each<[string, (speech: SpeechService) => void]>([
    ['a marker followed it', (speech) => void speech.addMarker('step 2')],
    ['the buffer was cleared', (speech) => speech.clear()],
    ['its scope was cleared', (speech) => speech.clear('none')],
    [
      'a full buffer dropped it',
      (speech) => {
        speech.addMarker('one');
        speech.addMarker('two');
      },
    ],
  ])('waits for trailing speech to settle although %s', async (_name, after) => {
    const { captures, injector, say, speech } = setup(2);
    say('trailing');
    after(speech);
    void captures.pressKeys({ keys: 'h', capture: { settleMs: 300 } });
    await clock.advance(299);
    expect(injector.calls).toEqual([]);
    await clock.advance(1);
    expect(injector.calls).toEqual(['tap h']);
  });

  it.each([
    ['nothing was said', false],
    ['the last speech is old', true],
  ])('does not settle on a marker when %s', async (_name, spoken) => {
    const { captures, injector, say, speech } = setup();
    if (spoken) say('long ago');
    await clock.advance(1000);
    speech.addMarker('step 2');
    void captures.pressKeys({ keys: 'h', capture: { settleMs: 300 } });
    await clock.advance(0);
    expect(injector.calls).toEqual(['tap h']);
  });

  it('sends the input after timeoutMs when the speech does not settle', async () => {
    const { captures, injector, say } = setup();
    say('busy');
    void captures.pressKeys({ keys: 'h', capture: { settleMs: 300, timeoutMs: 1000 } });
    for (let i = 0; i < 5; i++) {
      await clock.advance(200);
      say('busy');
    }
    expect(injector.calls).toEqual(['tap h']);
  });

  it('does not hold back other input while the speech of a chatty page settles', async () => {
    const { captures, input, injector, say } = setup();
    say('busy');
    void captures.pressKeys({ keys: 'h', capture: { settleMs: 300, timeoutMs: 300_000 } });
    for (let i = 0; i < 5; i++) {
      await clock.advance(200);
      say('busy');
    }
    const other = settle(input.pressKeys({ keys: 'x' }));
    await clock.advance(0);
    expect(other.done).toBe(true);
    expect(injector.calls).toEqual(['tap x']);
    await clock.advance(300);
    expect(injector.calls).toEqual(['tap x', 'tap h']);
  });

  it.each<[string, (client: AbortController, shutdown: AbortController) => void, string]>([
    ['the client leaves', (client) => client.abort(new Error('client gone')), 'client gone'],
    [
      'the bridge shuts down',
      (_client, shutdown) => shutdown.abort(shuttingDown()),
      'shutting down',
    ],
  ])(
    'sends nothing when %s while the speech settles, and logs that',
    async (_name, abort, reason) => {
      const { captures, injector, say, shutdown, logger } = setup();
      const client = new AbortController();
      say('busy');
      const result = settle(
        captures.pressKeys({ keys: 'h', capture: { settleMs: 300 }, signal: client.signal }),
      );
      await clock.advance(200);
      say('busy');
      abort(client, shutdown);
      await clock.advance(0);
      expect(result.done).toBe(true);
      expect(injector.calls).toEqual([]);
      expect(logger.lines.join('\n')).toContain('keys h: 0 of 1 chords sent');
      expect(logger.lines.join('\n')).toContain(reason);
    },
  );

  describe('when speech comes while the capture waits in the input queue', () => {
    /**
     * A capture queued behind a press of `x`: it settles at once, `say('meanwhile')` comes at 1000
     * ms, and at 1100 ms `x`'s `beforeInject` lets it be sent, so the capture gets its turn.
     */
    async function queuedBehindX(capture: { settleMs: number; timeoutMs?: number }) {
      const { captures, input, injector, say } = setup();
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      void input.pressKeys({ keys: 'x' }, { beforeInject: () => held });
      const result = settle(captures.pressKeys({ keys: 'h', capture }));
      await clock.advance(1000);
      say('meanwhile');
      await clock.advance(100);
      release();
      await clock.advance(0);
      return { injector, say, input, result };
    }

    it('waits in the queue for that speech to settle', async () => {
      const { injector } = await queuedBehindX({ settleMs: 300 });
      await clock.advance(199);
      expect(injector.calls).toEqual(['tap x']);
      await clock.advance(1);
      expect(injector.calls).toEqual(['tap x', 'tap h']);
    });

    it('holds the queue for settleHoldMs at most, then sends the input', async () => {
      const { injector, say, input } = await queuedBehindX({ settleMs: 300 });
      const later = settle(input.pressKeys({ keys: 'y' }));
      for (let i = 0; i < 9; i++) {
        await clock.advance(100);
        say('busy');
      }
      await clock.advance(99);
      expect(injector.calls).toEqual(['tap x']);
      await clock.advance(1);
      expect(injector.calls).toEqual(['tap x', 'tap h', 'tap y']);
      expect(later.done).toBe(true);
    });

    it('waits no longer than timeoutMs after the request in all', async () => {
      const { injector } = await queuedBehindX({ settleMs: 300, timeoutMs: 1200 });
      await clock.advance(99);
      expect(injector.calls).toEqual(['tap x']);
      await clock.advance(1);
      expect(injector.calls).toEqual(['tap x', 'tap h']);
    });
  });

  it('does not wait to settle when the last speech is old enough', async () => {
    const { captures, injector, say } = setup();
    say('long ago');
    await clock.advance(1000);
    void captures.pressKeys({ keys: 'h', capture: { settleMs: 300 } });
    await clock.advance(0);
    expect(injector.calls).toEqual(['tap h']);
  });

  describe.each([
    ['forward', 3_600_000],
    ['back', -3_600_000],
  ])('when the system time is set %s', (_name, jump) => {
    it('still ends quietForMs after the last speech', async () => {
      const { captures, say } = setup();
      const result = settle(captures.pressKeys({ keys: 'h', capture: { quietForMs: 300 } }));
      await clock.advance(100);
      say('one');
      await clock.advance(100);
      clock.jump(jump);
      say('two');
      await clock.advance(299);
      expect(result.done).toBe(false);
      await clock.advance(1);
      expect(result.value).toMatchObject({ status: 'silent' });
      expect(texts(result.value)).toEqual(['one', 'two']);
    });

    it('still takes the first speech, and times out on time', async () => {
      const { captures, say } = setup();
      const result = settle(
        captures.pressKeys({ keys: 'h', capture: { quietForMs: 300, timeoutMs: 500 } }),
      );
      await clock.advance(100);
      clock.jump(jump);
      await clock.advance(200);
      say('late');
      await clock.advance(199);
      expect(result.done).toBe(false);
      await clock.advance(1);
      expect(result.value).toMatchObject({ status: 'timeout' });
      expect(texts(result.value)).toEqual(['late']);
    });

    it('still waits settleMs before the input', async () => {
      const { captures, injector, say } = setup();
      say('trailing');
      clock.jump(jump);
      void captures.pressKeys({ keys: 'h', capture: { settleMs: 300 } });
      await clock.advance(299);
      expect(injector.calls).toEqual([]);
      await clock.advance(1);
      expect(injector.calls).toEqual(['tap h']);
    });
  });

  it('keeps the first entries and counts the rest', async () => {
    const { captures, injector, say } = setup(20_000);
    injector.onTap = () => {
      for (let i = 0; i < 10_002; i++) say(`line ${i}`);
    };
    const result = settle(captures.pressKeys({ keys: 'h', capture: { quietForMs: 10 } }));
    await clock.advance(10);
    await vi.waitFor(() => expect(result.done).toBe(true));
    expect(result.value?.entries).toHaveLength(10_000);
    expect(result.value?.entries[0]?.text).toBe('line 0');
    expect(result.value?.omitted).toBe(2);
  });

  describe('when the log changes while the keys are still sent', () => {
    /** Captures `a` and `b`, 1000 ms apart, `between` them, with speech after each. */
    async function twoKeys(between: (speech: SpeechService) => void, maxEntries = 100) {
      const { captures, injector, say, speech } = setup(maxEntries);
      injector.onTap = (key) => say(`from ${key}`);
      const result = settle(
        captures.pressKeys({ keys: ['a', 'b'], delayMs: 1000, capture: { quietForMs: 300 } }),
      );
      await clock.advance(500);
      between(speech);
      await clock.advance(799);
      expect(result.done).toBe(false);
      await clock.advance(1);
      return result.value;
    }

    it.each<[string, (speech: SpeechService) => void]>([
      ['the speech is cleared', (speech) => speech.clear()],
      ['its scope is cleared', (speech) => speech.clear('none')],
      ['the speech is cleared twice', (speech) => (speech.clear(), speech.clear())],
      ['a full buffer drops it', (speech) => [1, 2, 3].forEach((n) => speech.addMarker(`${n}`))],
    ])('keeps what was spoken when %s', async (_name, between) => {
      const capture = await twoKeys(between, 3);
      expect(capture).toMatchObject({ status: 'silent', truncated: false, omitted: 0 });
      expect(texts(capture)).toEqual(['from a', 'from b']);
    });

    it('says no-speech, not truncated, after a clear when nothing was said', async () => {
      const { captures, say, speech } = setup();
      say('before');
      const result = settle(
        captures.pressKeys({
          keys: ['a', 'b'],
          delayMs: 1000,
          capture: { firstWithinMs: 300 },
        }),
      );
      await clock.advance(500);
      speech.clear();
      await clock.advance(800);
      expect(result.value).toMatchObject({ status: 'no-speech', entries: [], truncated: false });
    });
  });

  it('rejects bad options before sending anything', async () => {
    const { captures, injector } = setup();
    await expect(
      captures.pressKeys({ keys: 'h', capture: { quietForMs: 0 } }),
    ).rejects.toMatchObject({ kind: 'invalid', details: { field: 'capture.quietForMs' } });
    await expect(
      captures.pressKeys({ keys: 'h', capture: { timeoutMs: 300_001 } }),
    ).rejects.toMatchObject({ kind: 'invalid' });
    await expect(captures.pressKeys({ keys: 'Nope', capture: {} })).rejects.toMatchObject({
      kind: 'invalid',
    });
    expect(injector.calls).toEqual([]);
  });

  it('stops when the signal aborts', async () => {
    const { captures } = setup();
    const controller = new AbortController();
    const result = settle(
      captures.pressKeys({ keys: 'h', capture: {}, signal: controller.signal }),
    );
    await clock.advance(100);
    controller.abort(new Error('client gone'));
    await clock.advance(0);
    expect((result.error as Error).message).toBe('client gone');
  });

  it('does not send the input when aborted while settling', async () => {
    const { captures, injector, say } = setup();
    say('trailing');
    const controller = new AbortController();
    const result = settle(
      captures.pressKeys({
        keys: 'h',
        capture: { settleMs: 1000 },
        signal: controller.signal,
      }),
    );
    await clock.advance(100);
    controller.abort(new Error('client gone'));
    await clock.advance(1000);
    expect(result.done).toBe(true);
    expect(injector.calls).toEqual([]);
  });

  it('answers SERVICE_UNAVAILABLE on shutdown, also for later captures', async () => {
    const { captures, shutdown } = setup();
    const result = settle(captures.pressKeys({ keys: 'h', capture: {} }));
    await clock.advance(100);
    shutdown.abort(shuttingDown());
    await clock.advance(0);
    expect((result.error as AppError).kind).toBe('unavailable');
    await expect(captures.click({ x: 1, y: 1, capture: {} })).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });

  it.each<[string, (client: AbortController) => void]>([
    ['the client leaves', (client) => client.abort(new Error('client gone'))],
    ['a key fails', () => undefined],
  ])('stops following the speech when %s while the keys are sent', async (_name, interrupt) => {
    const { captures, events, injector } = setup();
    const stopped: ReturnType<typeof vi.fn>[] = [];
    const subscribe = events.subscribe.bind(events);
    vi.spyOn(events, 'subscribe').mockImplementation((listener) => {
      const stop = vi.fn(subscribe(listener));
      stopped.push(stop);
      return stop;
    });
    injector.onTap = (key) => {
      if (key === 'b') throw new Error('key failed');
    };
    const client = new AbortController();
    const result = settle(
      captures.pressKeys({
        keys: ['a', 'b'],
        delayMs: 1000,
        capture: {},
        signal: client.signal,
      }),
    );
    await clock.advance(500);
    interrupt(client);
    await clock.advance(1000);
    expect(result.error).toBeDefined();
    expect(stopped).toHaveLength(1);
    expect(stopped[0]).toHaveBeenCalled();
  });

  it('takes its listeners off the shutdown signal once a capture ends', async () => {
    const { captures, shutdown } = setup();
    const client = new AbortController();
    const done = settle(captures.pressKeys({ keys: 'h', capture: { firstWithinMs: 100 } }));
    await clock.advance(100);
    const failed = settle(captures.pressKeys({ keys: 'Nope', capture: {} }));
    const cancelled = settle(captures.pressKeys({ keys: 'h', capture: {}, signal: client.signal }));
    await clock.advance(100);
    client.abort(new Error('client gone'));
    await clock.advance(0);
    expect([done.done, failed.done, cancelled.done]).toEqual([true, true, true]);
    expect(getEventListeners(shutdown.signal, 'abort')).toHaveLength(0);
  });
});
