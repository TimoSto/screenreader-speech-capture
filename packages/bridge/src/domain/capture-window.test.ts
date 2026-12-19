import { describe, expect, it } from 'vitest';
import { CaptureWindow, SettleWindow } from './capture-window.js';
import type { SpeechEntry } from './speech-entry.js';

const spoken = (at: number): SpeechEntry => ({
  seq: at,
  kind: 'speech',
  text: `at ${at}`,
  // The windows go by the tick alone.
  receivedAt: new Date(0),
  receivedTick: at,
  source: 'tcp',
  voice: null,
  connectionId: 1,
  sessionId: null,
  level: 'info',
});

const timing = { quietForMs: 300, firstWithinMs: 500, timeoutMs: 1000 };

describe('CaptureWindow', () => {
  it('waits firstWithinMs for the first speech, then says no-speech', () => {
    const window = new CaptureWindow(100, timing, 10);
    expect(window.deadline()).toBe(600);
    expect(window.result()).toEqual({ status: 'no-speech', entries: [], omitted: 0 });
  });

  it('is silent quietForMs after the last speech', () => {
    const window = new CaptureWindow(0, timing, 10);
    window.onSpeech(spoken(200));
    expect(window.deadline()).toBe(500);
    window.onSpeech(spoken(450));
    expect(window.deadline()).toBe(750);
    expect(window.result().status).toBe('silent');
  });

  it('counts the silence from the end of the input for speech that came before it', () => {
    const window = new CaptureWindow(1000, timing, 10);
    window.onSpeech(spoken(200));
    expect(window.deadline()).toBe(1300);
    expect(window.result().status).toBe('silent');
    window.onSpeech(spoken(1100));
    expect(window.deadline()).toBe(1400);
  });

  it('times out when the quiet would end after timeoutMs', () => {
    const window = new CaptureWindow(0, timing, 10);
    window.onSpeech(spoken(450));
    window.onSpeech(spoken(701));
    expect(window.deadline()).toBe(1000);
    expect(window.result().status).toBe('timeout');
  });

  it.each([
    ['the speech paused', [200], 500, 'silent'],
    ['no speech came in time', [], 500, 'no-speech'],
    ['timeoutMs', [450, 701], 1000, 'timeout'],
  ])(
    'takes speech up to the deadline, and none after it: %s',
    (_name, before, deadline, status) => {
      const window = new CaptureWindow(0, timing, 10);
      for (const at of before) expect(window.onSpeech(spoken(at))).toBe(true);
      expect(window.deadline()).toBe(deadline);
      expect(window.onSpeech(spoken(deadline + 1))).toBe(false);
      expect(window.deadline()).toBe(deadline);
      expect(window.result()).toMatchObject({ status, omitted: 0 });
      expect(window.result().entries.map((e) => e.seq)).toEqual(before);
      expect(window.onSpeech(spoken(deadline))).toBe(true);
    },
  );

  it('never waits for the first speech longer than timeoutMs', () => {
    expect(new CaptureWindow(0, { ...timing, firstWithinMs: 5000 }, 10).deadline()).toBe(1000);
  });

  it('keeps the first entries and counts the rest', () => {
    const window = new CaptureWindow(0, timing, 2);
    for (const at of [1, 2, 3, 4]) window.onSpeech(spoken(at));
    const { entries, omitted } = window.result();
    expect(entries.map((e) => e.seq)).toEqual([1, 2]);
    expect(omitted).toBe(2);
  });
});

describe('SettleWindow', () => {
  const settle = { settleMs: 300, timeoutMs: 1000 };

  it.each([
    ['nothing was said', undefined],
    ['the last speech is old enough', 700],
  ])('is settled at the start when %s', (_name, last) => {
    expect(new SettleWindow(1000, settle, last).settled).toBe(true);
  });

  it('ends settleMs after the newest speech', () => {
    const window = new SettleWindow(1000, settle, 900);
    expect(window.settled).toBe(false);
    expect(window.deadline()).toBe(1200);
    window.onSpeech(1100);
    expect(window.deadline()).toBe(1400);
  });

  it('ends after timeoutMs when the speech goes on', () => {
    const window = new SettleWindow(1000, settle, 900);
    window.onSpeech(1900);
    expect(window.deadline()).toBe(2000);
  });
});
