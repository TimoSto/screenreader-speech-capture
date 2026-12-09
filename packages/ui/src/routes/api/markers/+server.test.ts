import { describe, expect, it } from 'vitest';
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';
import { bridgeWith, callRoute, refusalOf } from '../../../test/route.js';
import { POST } from './+server.js';

describe('POST /api/markers', () => {
  it('inserts the marker and answers 201 with it', async () => {
    const marker = { seq: 9, kind: 'marker', text: 'step 3' } as SpeechEntryDto;
    const labels: string[] = [];
    const bridge = bridgeWith({
      addMarker: (label) => {
        labels.push(label);
        return Promise.resolve(marker);
      },
    });
    const response = await callRoute(POST, {
      bridge,
      init: { method: 'POST', body: { label: 'step 3' } },
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(marker);
    expect(labels).toEqual(['step 3']);
  });

  it('answers 400 for an empty label or a body that is not JSON', async () => {
    for (const body of [{ label: '' }, {}, '{']) {
      const refusal = await refusalOf(
        callRoute(POST, { bridge: bridgeWith({}), init: { method: 'POST', body } }),
      );
      expect(refusal.status, JSON.stringify(body)).toBe(400);
      expect(refusal.body.message).toMatch(/^Invalid marker/);
    }
  });
});
