import { describe, expect, it } from 'vitest';
import { FakeClock } from '../../test/fakes.js';
import { NodeEventLoop } from '../adapters/out/clock/node-event-loop.js';
import { BridgeLog } from '../adapters/out/log/bridge-log.js';
import { REPLAY_BATCH } from '../application/support/follow-log.js';
import { DEFAULT_CONFIG } from '../domain/config/index.js';
import { buildSpeech } from './speech.js';

/** The speech core as the bridge wires it, with `count` entries recorded. */
function recorded(count: number) {
  const { speech } = buildSpeech({
    config: DEFAULT_CONFIG,
    clock: new FakeClock(),
    eventLoop: new NodeEventLoop(),
    // The first `seq` is 1, so a watch from 0 replays everything.
    startedAt: new Date(1),
    log: new BridgeLog('error', []),
    shutdown: new AbortController().signal,
    onListenerError: (error) => {
      throw error;
    },
  });
  for (let i = 0; i < count; i++) {
    speech.record({ text: `line ${i}`, voice: null, connectionId: 1, source: 'tcp' });
  }
  return speech;
}

describe('buildSpeech', () => {
  it('lets other work run during a long replay of a watch that sets no pace', async () => {
    const speech = recorded(2 * REPLAY_BATCH + 1);
    let entries = 0;
    const stop = speech.watch(0, (event) => {
      if (event.type === 'entry') entries++;
    });
    expect(entries).toBe(REPLAY_BATCH);
    const seenByOtherWork = await new Promise<number>((resolve) => {
      setImmediate(() => resolve(entries));
    });
    expect(seenByOtherWork).toBeLessThanOrEqual(2 * REPLAY_BATCH);
    await expect.poll(() => entries).toBe(2 * REPLAY_BATCH + 1);
    stop();
  });
});
