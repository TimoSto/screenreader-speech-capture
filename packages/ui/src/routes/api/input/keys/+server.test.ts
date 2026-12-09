import { describe, expect, it } from 'vitest';
import type { InputCaptureDto } from '@screenreader-speech-capture/shared';
import { bridgeWith, callRoute, refusalOf } from '../../../../test/route.js';
import { POST } from './+server.js';

const post = (body: unknown) => ({ method: 'POST', body });

describe('POST /api/input/keys', () => {
  it('presses the keys and answers 204 without capture', async () => {
    const pressed: unknown[] = [];
    const bridge = bridgeWith({
      pressKeys: (keys) => {
        pressed.push(keys);
        return Promise.resolve();
      },
    });
    const response = await callRoute(POST, { bridge, init: post({ keys: ['Tab', 'Tab'] }) });
    expect(response.status).toBe(204);
    expect(pressed).toEqual([['Tab', 'Tab']]);
  });

  it("answers with the capture, and hands on the request's signal", async () => {
    const capture = { status: 'silent', startSeq: 4, entries: [] } as unknown as InputCaptureDto;
    let seen: { keys: unknown; options: unknown; signal: AbortSignal } | undefined;
    const bridge = bridgeWith({
      captureKeys: (keys, options, signal) => {
        seen = { keys, options, signal };
        return Promise.resolve(capture);
      },
    });
    const controller = new AbortController();
    const response = await callRoute(POST, {
      bridge,
      init: {
        ...post({ keys: 'Insert+T', capture: { quietForMs: 500 } }),
        signal: controller.signal,
      },
    });
    expect(await response.json()).toEqual(capture);
    expect(seen).toMatchObject({ keys: 'Insert+T', options: { quietForMs: 500 } });
    controller.abort();
    expect(seen?.signal.aborted).toBe(true);
  });

  it('answers 400 for invalid keys or a body that is not JSON', async () => {
    for (const body of [{ keys: '' }, { keys: 'Tab', extra: 1 }, '{']) {
      const refusal = await refusalOf(
        callRoute(POST, { bridge: bridgeWith({}), init: post(body) }),
      );
      expect(refusal.status, JSON.stringify(body)).toBe(400);
      expect(refusal.body.message).toMatch(/^Invalid keys/);
    }
  });
});
