import { describe, expect, it, vi } from 'vitest';
import { FakeBridgeApi, FakeClock } from '../../../test/fakes.js';
import { SpeechCaptureService } from './speech-capture-service.js';
import { SpeechCursor } from '../../domain/speech-cursor.js';
import { TestSessionService } from './test-session-service.js';

describe('TestSessionService.drainFocus', () => {
  function bridge() {
    const api = new FakeBridgeApi();
    const clock = new FakeClock();
    api.clock = clock;
    const speech = new SpeechCaptureService({
      api,
      clock,
      cursor: new SpeechCursor(),
      warn: () => undefined,
    });
    const warn = vi.fn<(message: string) => void>();
    const sessions = new TestSessionService({ speech, clock, warn });
    return { api, clock, speech, warn, sessions };
  }

  it('moves the cursor past the speech of the focus, also what comes late', async () => {
    const { api, clock, speech, warn, sessions } = bridge();
    await sessions.drainFocus(() => {
      clock.at(300, () => api.speak('sr-focus-abc window'));
      clock.at(600, () => api.speak('about:blank'));
      return Promise.resolve();
    });
    expect(speech.cursor()).toBe(2);
    expect(await speech.getSpeech()).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('moves the cursor past earlier speech when the focus says nothing', async () => {
    const { api, speech, sessions } = bridge();
    api.speak('new window');
    await sessions.drainFocus(() => Promise.resolve());
    expect(speech.cursor()).toBe(1);
  });

  it('only warns when the speech does not pause, and moves past what was said', async () => {
    const { api, clock, speech, warn, sessions } = bridge();
    for (let t = 100; t <= 12_000; t += 100) clock.at(t, () => api.speak(`tick ${t}`));
    await sessions.drainFocus(() => Promise.resolve());
    expect(speech.cursor()).toBeGreaterThanOrEqual(99);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('did not pause'));
  });

  it('fails when the focus fails', async () => {
    const { sessions } = bridge();
    const broken = () => Promise.reject(new Error('no input'));
    await expect(sessions.drainFocus(broken)).rejects.toThrow('no input');
  });
});
