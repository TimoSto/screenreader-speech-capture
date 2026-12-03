import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { FakeBridgeApi, FakeClock } from '../../../../test/fakes.js';
import { SpeechCaptureService } from '../../../application/services/speech-capture-service.js';
import { SpeechCursor } from '../../../domain/speech-cursor.js';
import { focusAndDrain } from './focus.js';

describe('focusAndDrain', () => {
  function bridge() {
    const api = new FakeBridgeApi();
    const clock = new FakeClock();
    api.clock = clock;
    const speech = new SpeechCaptureService({ api, clock, cursor: new SpeechCursor() });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());
    return { api, clock, speech, warn };
  }

  it('moves the cursor past the speech of the focus, also what comes late', async () => {
    const { api, clock, speech, warn } = bridge();
    await focusAndDrain(speech, () => {
      clock.at(300, () => api.speak('sr-focus-abc window'));
      clock.at(600, () => api.speak('about:blank'));
      return Promise.resolve();
    });
    expect(speech.cursor()).toBe(2);
    expect(await speech.getSpeech()).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('moves the cursor past earlier speech when the focus says nothing', async () => {
    const { api, speech } = bridge();
    api.speak('new window');
    await focusAndDrain(speech, () => Promise.resolve());
    expect(speech.cursor()).toBe(1);
  });

  it('only warns when the speech does not pause, and moves past what was said', async () => {
    const { api, clock, speech, warn } = bridge();
    for (let t = 100; t <= 12_000; t += 100) clock.at(t, () => api.speak(`tick ${t}`));
    await focusAndDrain(speech, () => Promise.resolve());
    expect(speech.cursor()).toBeGreaterThanOrEqual(99);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('did not pause'));
  });

  it('fails when the focus fails', async () => {
    const { speech } = bridge();
    const broken = () => Promise.reject(new Error('no input'));
    await expect(focusAndDrain(speech, broken)).rejects.toThrow('no input');
  });
});
