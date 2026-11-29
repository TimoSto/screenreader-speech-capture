import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { FakeBridgeApi, FakeClock } from '../../../../test/fakes.js';
import { SpeechCaptureService } from '../../../application/services/speech-capture-service.js';
import { SpeechCursor } from '../../../domain/speech-cursor.js';
import { focusAndDrain, focusPage } from './focus.js';

const geometry = {
  screenX: 100,
  screenY: 50,
  outerWidth: 1000,
  outerHeight: 800,
  innerWidth: 984,
  innerHeight: 700,
  devicePixelRatio: 1,
};

function setup(evaluated: unknown = geometry, bridgeFocuses = false) {
  const calls: string[] = [];
  const input = {
    click: (point: { x: number; y: number }) => {
      calls.push(`click ${point.x},${point.y}`);
      return Promise.resolve({});
    },
    bringToFront: () => {
      calls.push('bringToFront');
      return Promise.resolve(bridgeFocuses ? { title: 'Checkout - Chromium', pid: 7 } : null);
    },
  };
  const page = {
    evaluate: () => Promise.resolve(evaluated),
    reload: () => {
      calls.push('reload');
      return Promise.resolve();
    },
    bringToFront: () => {
      calls.push('page.bringToFront');
      return Promise.resolve();
    },
  };
  return { calls, input, page };
}

describe('focusPage', () => {
  it('lets the bridge bring the window to the front, then focuses the page: no click, no reload', async () => {
    const { calls, input, page } = setup(geometry, true);
    await focusPage(input, page);
    expect(calls).toEqual(['bringToFront', 'page.bringToFront']);
  });

  it('otherwise clicks the top-left corner of the content, then reloads', async () => {
    const { calls, input, page } = setup();
    await focusPage(input, page);
    expect(calls).toEqual(['bringToFront', 'click 109,143', 'reload']);
  });

  it('neither clicks nor reloads when the geometry is unreadable', async () => {
    const { calls, input, page } = setup({ screenX: 'x' });
    await expect(focusPage(input, page)).rejects.toThrow();
    expect(calls).toEqual(['bringToFront']);
  });
});

describe('focusAndDrain', () => {
  function bridge() {
    const api = new FakeBridgeApi();
    const clock = new FakeClock();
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
