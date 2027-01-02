import { httpError } from '../../adapters/out/http/http-error.js';
import { describe, expect, it, vi } from 'vitest';
import { FakeBridgeApi, FakeClock, FakePage } from '../../../test/fakes.js';
import {
  BridgeHttpError,
  IncompatibleBridgeError,
  SpeechTimeoutError,
} from '../../domain/errors.js';
import { FocusError } from '../../domain/errors.js';
import { SpeechCursor } from '../../domain/speech-cursor.js';
import { NativeInputService } from './native-input-service.js';

const geometry = {
  screenX: 100,
  screenY: 50,
  outerWidth: 1000,
  outerHeight: 800,
  innerWidth: 984,
  innerHeight: 700,
  devicePixelRatio: 1,
};

function setup(apiVersion = '1.14') {
  const api = new FakeBridgeApi();
  const clock = new FakeClock();
  api.clock = clock;
  api.apiVersion = apiVersion;
  const cursor = new SpeechCursor();
  return {
    api,
    clock,
    cursor,
    service: new NativeInputService({ api, cursor, random: () => 'abc' }),
  };
}

describe('NativeInputService and the speech cursor', () => {
  it('moves it to the end of what a recording returned', async () => {
    const { api, clock, cursor, service } = setup();
    api.speak('before');
    clock.at(10, () => api.speak('Heading level 1'));
    await service.recordKeys('h');
    // 1: 'before', 2: the input's marker, 3: its speech.
    expect(cursor.seq).toBe(3);
    clock.at(clock.now() + 10, () => api.speak('Button'));
    await service.recordClick({ x: 1, y: 2 });
    expect(cursor.seq).toBe(5);
  });

  it('moves it to the start of a recording in which nothing was said', async () => {
    const { api, cursor, service } = setup();
    api.speak('before');
    await service.recordKeys('h', { firstWithin: 0 });
    // The input's marker.
    expect(cursor.seq).toBe(2);
  });

  it('leaves it when the speech does not pause', async () => {
    const { api, clock, cursor, service } = setup();
    for (let t = 10; t <= 500; t += 10) clock.at(t, () => api.speak('busy'));
    await expect(service.recordKeys('h', { quietFor: 100, timeout: 300 })).rejects.toThrow(
      SpeechTimeoutError,
    );
    expect(cursor.seq).toBe(0);
  });

  it('lets an explicit move made during a recording win', async () => {
    const { api, clock, cursor, service } = setup();
    api.speak('before');
    clock.at(10, () => {
      api.speak('Heading');
      cursor.moveTo(0);
    });
    await service.recordKeys('h');
    expect(cursor.seq).toBe(0);
  });
});

describe('NativeInputService', () => {
  it('sends the click and the keys, one request each', async () => {
    const { api, service } = setup();
    await service.click({ x: 1, y: 2 });
    await service.click({ x: 3, y: 4 }, { button: 'right' });
    await service.pressKeys(['h', 'h'], { delay: 10 });
    expect(api.calls).toEqual(['click left 1,2', 'click right 3,4', 'keys h h delay=10']);
  });

  it('hands on the expected target of keys, and none for `any`', async () => {
    const { api, service } = setup();
    await service.pressKeys('a', { expectedTarget: 'playwright' });
    await service.recordKeys('b', { expectedTarget: 'playwright', firstWithin: 0 });
    await service.pressKeys('c', { expectedTarget: 'any' });
    expect(api.calls).toEqual(['keys a expect=playwright', 'keys b expect=playwright', 'keys c']);
  });

  it('hands on the window the bridge names for input', async () => {
    const { api, service } = setup();
    const window = { title: 'Shop - Chromium', pid: 9 };
    api.inFront = window;
    await expect(service.click({ x: 1, y: 2 })).resolves.toEqual({ window });
    await expect(service.pressKeys('a')).resolves.toEqual({ window });
    await expect(service.recordKeys('a', { firstWithin: 0 })).resolves.toMatchObject({ window });
    await expect(service.recordClick({ x: 1, y: 2 }, { firstWithin: 0 })).resolves.toMatchObject({
      window,
    });
  });

  it('keeps the window on the timeout error of a recording', async () => {
    const { api, clock, service } = setup();
    api.inFront = null;
    for (let t = 10; t <= 500; t += 10) clock.at(t, () => api.speak('busy'));
    await expect(service.recordKeys('h', { quietFor: 100, timeout: 300 })).rejects.toMatchObject({
      name: 'SpeechTimeoutError',
      window: null,
    });
  });

  it('refuses an incompatible bridge', async () => {
    const { api, service } = setup('2.0');
    await expect(service.pressKeys('a')).rejects.toBeInstanceOf(IncompatibleBridgeError);
    expect(api.calls).toEqual(['keys a']);
  });

  it("setFocus lets the bridge bring a test browser's window to the front by a title marker", async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    api.windows = [{ target: 'playwright', pid: 7, titleOf: () => `${page.title} - Chromium` }];
    await service.setFocus(page);
    expect(api.calls).toEqual(['focus playwright "sr-focus-abc"']);
    // The marker was in the title while the bridge looked, then the title came back.
    expect(page.titles).toEqual(['sr-focus-abc', 'Checkout']);
    // First the page's tab, then the keyboard focus from the browser's toolbar into the page.
    expect(page.focused).toBe(2);
  });

  it('setFocus makes the page the active tab before the bridge looks for its title', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    // A window shows the title of its active tab.
    api.windows = [
      { target: 'playwright', pid: 7, titleOf: () => (page.focused > 0 ? page.title : 'Other') },
    ];
    await service.setFocus(page);
    expect(api.calls).toEqual(['focus playwright "sr-focus-abc"']);
  });

  it('setFocus keeps a title the page set in the meantime', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    const titleOf = () => {
      const shown = page.title;
      page.title = 'Orders (3)';
      return shown;
    };
    api.windows = [{ target: 'playwright', pid: 7, titleOf }];
    await service.setFocus(page);
    expect(page.title).toBe('Orders (3)');
  });

  it('setFocus leaves no title of its own in a page whose head is still loading', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry, { title: null });
    let parsed = false;
    const titleOf = () => {
      if (!parsed) page.parseTitle('Terms of use');
      parsed = true;
      return page.title;
    };
    api.windows = [{ target: 'playwright', pid: 7, titleOf }];
    await service.setFocus(page);
    expect(page.title).toBe('Terms of use');
  });

  it('setFocus marks the title once more when the page replaced the marker too early', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    let looks = 0;
    const titleOf = () => {
      if (++looks === 1) page.title = 'Orders (3)';
      return page.title;
    };
    api.windows = [{ target: 'playwright', pid: 7, titleOf }];
    await service.setFocus(page);
    expect(api.calls).toEqual([
      'focus playwright "sr-focus-abc"',
      'focus playwright "sr-focus-abc"',
    ]);
    expect(page.title).toBe('Orders (3)');
  });

  it('setFocus clicks after the second try for a page that always replaces the marker', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    const titleOf = () => (page.title = 'Ticker');
    api.windows = [{ target: 'playwright', pid: 7, titleOf }];
    await service.setFocus(page);
    expect(api.calls.filter((call) => call.startsWith('focus'))).toHaveLength(2);
    expect(api.calls.at(-1)).toBe('click left 600,62');
  });

  it('setFocus works with a page without bringToFront', async () => {
    const { api, service } = setup();
    const fake = new FakePage(geometry);
    api.windows = [{ target: 'playwright', pid: 7, titleOf: () => `${fake.title} - Chromium` }];
    await service.setFocus({ evaluate: (expression) => fake.evaluate(expression) });
    expect(api.calls).toEqual(['focus playwright "sr-focus-abc"']);
  });

  it('setFocus clicks instead where the bridge cannot send input to focus', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    await service.focusBrowser('playwright').catch(() => undefined); // passes the version check
    api.failures = [httpError(409, 'INPUT_DISABLED', 'not on Windows')];
    await service.setFocus(page);
    expect(api.calls.at(-1)).toBe('click left 600,62');
    expect(page.title).toBe('Checkout');
  });

  it('keeps the result or the error when the page title cannot be restored', async () => {
    const { api, service } = setup();
    let title = '';
    // A page that closed meanwhile: it takes the marker, then nothing else.
    const page = {
      evaluate: (expression: string) => {
        if (title !== '') return Promise.reject(new Error(`page closed: ${expression}`));
        title = 'marked';
        return Promise.resolve({ title: 'Shop', created: false });
      },
    };
    api.windows = [{ target: 'playwright', pid: 7, titleOf: () => 'sr-focus-abc - Chromium' }];
    await expect(service.setFocus(page)).resolves.toBeUndefined();
    title = '';
    api.failures = [httpError(409, 'FOCUS_FAILED', 'refused')];
    await expect(service.setFocus(page)).rejects.toMatchObject({ code: 'FOCUS_FAILED' });
  });

  it('setFocus does not click when Windows refused: FOCUS_FAILED propagates', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    await service.focusBrowser('playwright').catch(() => undefined); // passes the version check
    api.failures = [httpError(409, 'FOCUS_FAILED', 'refused')];
    await expect(service.setFocus(page)).rejects.toMatchObject({ code: 'FOCUS_FAILED' });
    expect(api.calls.filter((call) => call.startsWith('click'))).toEqual([]);
    expect(page.title).toBe('Checkout');
  });

  it("focusBrowser brings the Playwright server's browser to the front", async () => {
    const { api, service } = setup();
    api.windows = [{ target: 'playwright', pid: 10, titleOf: () => 'Shop - Chromium' }];
    await expect(service.focusBrowser('playwright')).resolves.toMatchObject({ pid: 10 });
    expect(api.calls).toEqual(['focus playwright']);
  });

  it('setFocus clicks the title bar from the page geometry', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    await service.setFocus(page);
    // The bridge has no window for it (a browser it didn't start): the click is the fallback.
    expect(api.calls).toEqual(['focus playwright "sr-focus-abc"', 'click left 600,62']);
    // Before, and after the click, which may have hit another tab.
    expect(page.focused).toBe(2);
  });

  it('setFocus clicks the centre of the target', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    const target = {
      boundingBox: () => {
        expect(page.focused).toBe(1); // the click would hit the active tab
        return Promise.resolve({ x: 10, y: 20, width: 100, height: 40 });
      },
    };
    await service.setFocus(page, { target });
    expect(api.calls).toContain('click left 168,182');
  });

  it('setFocus fails clearly for a hidden target or an odd page', async () => {
    const { api, service } = setup();
    const target = { boundingBox: () => Promise.resolve(null) };
    await expect(
      service.setFocus({ evaluate: () => Promise.resolve(geometry) }, { target }),
    ).rejects.toBeInstanceOf(FocusError);
    await expect(
      service.setFocus({ evaluate: () => Promise.resolve({ screenX: 'x' }) }),
    ).rejects.toBeInstanceOf(FocusError);
    expect(api.calls.filter((call) => call.startsWith('click'))).toEqual([]);
  });

  it('recordKeys sends the keys with a capture and returns the speech after them', async () => {
    const { api, service } = setup();
    api.speak('earlier');
    const pressKeys = api.pressKeys.bind(api);
    api.pressKeys = (request) =>
      pressKeys(request).then((sent) => {
        api.speak('Heading level 1');
        return sent;
      });
    const recording = await service.recordKeys('h', {
      delay: 0,
      quietFor: 100,
      firstWithin: 300,
      timeout: 2000,
      settle: 50,
    });
    expect(recording).toMatchObject({ startSeq: 2, truncated: false });
    expect(recording.entries.map((e) => e.text)).toEqual(['Heading level 1']);
    expect(recording.text).toBe('Heading level 1');
    expect(recording.utterances).toEqual(['Heading level 1']);
    expect(api.calls).toEqual(['keys h delay=0']);
    expect(api.captures).toEqual([
      { quietForMs: 100, firstWithinMs: 300, timeoutMs: 2000, settleMs: 50 },
    ]);
  });

  it('puts the start of the recording on its timeout error', async () => {
    const { api, clock, service } = setup();
    api.speak('earlier');
    for (let t = 10; t <= 500; t += 10) clock.at(t, () => api.speak('busy'));
    await expect(service.recordKeys('h', { quietFor: 100, timeout: 300 })).rejects.toMatchObject({
      name: 'SpeechTimeoutError',
      startSeq: 2,
    });
  });

  it('recordClick returns an empty recording when nothing is said', async () => {
    const { api, service } = setup();
    const recording = await service.recordClick({ x: 1, y: 2 }, { firstWithin: 100 });
    expect(recording).toEqual({
      status: 'no-speech',
      entries: [],
      utterances: [],
      text: '',
      truncated: false,
      startSeq: 1,
    });
    expect(api.calls).toEqual(['click left 1,2']);
  });

  it('rejects with SpeechTimeoutError and the speech when it does not pause', async () => {
    const { api, clock, service } = setup();
    for (let t = 0; t < 2000; t += 50) clock.at(t, () => api.speak(`tick ${t}`));
    const error = await service
      .recordKeys('h', { quietFor: 100, timeout: 500 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechTimeoutError);
    expect((error as SpeechTimeoutError).reason).toBe(
      'Speech did not pause for 100 ms within 500 ms',
    );
    expect((error as SpeechTimeoutError).entries.length).toBeGreaterThan(5);
  });
});

describe('the times of native input', () => {
  const invalid = [-1, NaN, Infinity];
  const captureTimes = ['quietFor', 'firstWithin', 'timeout', 'settle'] as const;
  const delays = ['delay'] as const;

  async function refused(
    option: string,
    send: (service: NativeInputService) => Promise<unknown>,
  ): Promise<void> {
    const { api, cursor, service } = setup();
    api.speak('before');
    const call = send(service);
    await expect(call).rejects.toThrow(RangeError);
    await expect(call).rejects.toThrow(new RegExp(`^${option} `));
    expect(api.calls).toEqual([]);
    expect(cursor.seq).toBe(0);
  }

  describe.each(invalid)('of %s', (ms) => {
    it.each([...captureTimes, ...delays])('recordKeys refuses it as %s', async (option) => {
      await refused(option, (service) => service.recordKeys('h', { [option]: ms }));
    });

    it.each(captureTimes)('recordClick refuses it as %s', async (option) => {
      await refused(option, (service) => service.recordClick({ x: 1, y: 2 }, { [option]: ms }));
    });

    it.each(delays)('pressKeys refuses it as %s', async (option) => {
      await refused(option, (service) => service.pressKeys('h', { [option]: ms }));
    });
  });
});

describe('cancelling setFocus', () => {
  const reason = new Error('the caller gave up');

  it('leaves the page alone for a signal that has aborted', async () => {
    const { api, service } = setup('1.21');
    const page = new FakePage(geometry);
    const evaluate = vi.spyOn(page, 'evaluate');
    await expect(service.setFocus(page, { signal: AbortSignal.abort(reason) })).rejects.toBe(
      reason,
    );
    expect(evaluate).not.toHaveBeenCalled();
    expect(page.focused).toBe(0);
    expect(api.calls).toEqual([]);
  });

  it('does not click if aborted while the page was asked', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    const controller = new AbortController();
    const target = {
      boundingBox: () => {
        controller.abort(reason);
        return Promise.resolve({ x: 1, y: 1, width: 2, height: 2 });
      },
    };
    await expect(service.setFocus(page, { target, signal: controller.signal })).rejects.toBe(
      reason,
    );
    expect(api.calls).toEqual([]);
  });
});

describe('setFocus with reload', () => {
  it('lets the bridge bring the window to the front: no click, no reload', async () => {
    const { api, service } = setup('1.21');
    const page = new FakePage(geometry);
    api.windows = [{ target: 'playwright', pid: 7, titleOf: () => page.title }];
    await service.setFocus(page, { reload: true });
    expect(api.calls.filter((call) => call.startsWith('click'))).toEqual([]);
    expect(page.focused).toBe(2);
    expect(page.reloads).toBe(0);
  });

  it('otherwise clicks the top-left corner of the content, then reloads', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    const reload = vi.spyOn(page, 'reload').mockImplementation(() => {
      api.calls.push('reload');
      return Promise.resolve();
    });
    await service.setFocus(page, { reload: true });
    expect(api.calls.filter((call) => !call.startsWith('focus'))).toEqual([
      'click left 109,143',
      'reload',
    ]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('neither clicks nor reloads when the geometry is unreadable', async () => {
    const { api, service } = setup();
    const page = new FakePage({ screenX: 'x' });
    await expect(service.setFocus(page, { reload: true })).rejects.toThrow(FocusError);
    expect(api.calls.filter((call) => call.startsWith('click'))).toEqual([]);
    expect(page.reloads).toBe(0);
  });

  it('does not reload if the click fails', async () => {
    const { api, service } = setup();
    const page = new FakePage(geometry);
    api.click = () => Promise.reject(httpError(409, 'INPUT_DISABLED', 'off'));
    await expect(service.setFocus(page, { reload: true })).rejects.toThrow(BridgeHttpError);
    expect(page.reloads).toBe(0);
  });

  it.each([
    ['a target', new FakePage(geometry), { boundingBox: () => Promise.resolve(null) }],
    ['a page without reload()', { evaluate: () => Promise.resolve(geometry) }, undefined],
  ])('refuses %s before anything happens', async (_what, page, target) => {
    const { api, service } = setup();
    await expect(service.setFocus(page, { reload: true, target })).rejects.toThrow(TypeError);
    expect(api.calls).toEqual([]);
  });
});

describe('the status of a recording', () => {
  it('is silent after speech, no-speech without', async () => {
    const { api, clock, service } = setup();
    clock.at(10, () => api.speak('Heading'));
    expect((await service.recordKeys('h')).status).toBe('silent');
    expect((await service.recordClick({ x: 1, y: 1 })).status).toBe('no-speech');
  });

  it("is the bridge's, also when none of the speech is left", async () => {
    const { api, service } = setup();
    api.captureKeys = () =>
      Promise.resolve({
        status: 'silent',
        startSeq: 0,
        entries: [],
        omitted: 0,
        truncated: true,
      });
    expect(await service.recordKeys('h')).toMatchObject({ status: 'silent', entries: [] });
  });
});
