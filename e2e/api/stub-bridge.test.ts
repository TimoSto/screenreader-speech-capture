// The UI's stubbed tests rely on some behaviour of support/stub-bridge.ts. Each case runs against
// the real bridge and the stub, so the stub can't drift from it.
import { API_PREFIX } from '@screenreader-speech-capture/shared';
import { describe, expect, it, onTestFinished } from 'vitest';
import { openSse, type SseStream } from '../support/sse.js';
import { startStubBridge } from '../support/stub-bridge.js';
import { connectVoice } from '../support/voice.js';
import { expectError, startTestBridge } from './helpers.js';

interface Subject {
  url: string;
  /** Speech as from the screen reader. */
  say: (text: string) => void;
}

const subjects: [string, () => Promise<Subject>][] = [
  [
    'the real bridge',
    async () => {
      const bridge = await startTestBridge();
      const voice = await connectVoice(bridge.tcpPort);
      onTestFinished(() => voice.close());
      return { url: bridge.url, say: (text) => voice.say(text) };
    },
  ],
  [
    'the stub',
    async () => {
      const stub = await startStubBridge();
      onTestFinished(() => stub.stop());
      return { url: stub.url, say: (text) => stub.say(text) };
    },
  ],
];

async function follow(url: string, lastEventId: string): Promise<SseStream> {
  const stream = await openSse(`${url}${API_PREFIX}/speech/stream`, { lastEventId });
  onTestFinished(() => stream.close());
  return stream;
}

/** The next `entry` event: its `id`, and its entry's `seq` and `text`. */
async function nextEntry(stream: SseStream) {
  for (;;) {
    const { event, id, data } = await stream.next();
    if (event !== 'entry') continue;
    const { seq, text } = JSON.parse(data) as { seq: number; text: string };
    return { id, seq, text };
  }
}

describe.each(subjects)('%s', (_name, start) => {
  it('replays what was missed after Last-Event-ID, then goes on live', async () => {
    const { url, say } = await start();
    const first = await follow(url, '0');
    say('seen');
    const seen = await nextEntry(first);
    first.close();
    say('missed');

    const stream = await follow(url, seen.id!);

    const missed = await nextEntry(stream);
    say('live');
    const live = await nextEntry(stream);
    expect([seen, missed, live].map((e) => e.text)).toEqual(['seen', 'missed', 'live']);
    for (const entry of [seen, missed, live]) expect(entry.id).toBe(String(entry.seq));
  });

  it('lists the speech outside sessions after since', async () => {
    const { url, say } = await start();
    const stream = await follow(url, '0');
    say('first');
    const first = await nextEntry(stream);
    say('second');
    await nextEntry(stream);

    const response = await fetch(`${url}${API_PREFIX}/speech?session=none&since=${first.seq}`);
    expect(response.status).toBe(200);
    const page = (await response.json()) as { entries: { text: string }[]; hasMore: boolean };
    expect(page.entries.map((entry) => entry.text)).toEqual(['second']);
    expect(page.hasMore).toBe(false);
  });

  it.each([
    ['/status?nope=1', 'nope'],
    ['/speech/stream?since=0', 'since'],
  ])('refuses the unknown query parameter of %s', async (path, field) => {
    const { url } = await start();
    const response = await fetch(`${url}${API_PREFIX}${path}`);
    const error = await expectError(response, 400, 'INVALID_REQUEST');
    expect(error.details).toEqual({ field });
  });
});
