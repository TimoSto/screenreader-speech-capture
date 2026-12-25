// Native input through the shipped bridge, with the recording fake of robotjs in place of the real
// one (e2e/support/fake-robotjs.mjs).
import { expect, it, vi } from 'vitest';
import { connectVoice } from '../support/voice.js';
import {
  captureKeys,
  click,
  expectError,
  focusRequest,
  getSpeech,
  pressKeys,
  startTestBridge,
} from './helpers.js';

it('POST /input/keys sends the chord and marks it in the speech log', async () => {
  const bridge = await startTestBridge();

  await pressKeys(bridge, { keys: 'Insert+T' });

  expect(await bridge.inputCalls()).toEqual([
    ['keyToggle', 'insert', 'down'],
    ['keyTap', 't'],
    ['keyToggle', 'insert', 'up'],
    // Twice: NVDA can miss the first (docs/implementation/decisions.md#modifiers-are-released-twice).
    ['keyToggle', 'insert', 'up'],
  ]);
  expect((await getSpeech(bridge)).entries).toMatchObject([
    { kind: 'marker', text: 'keys: Insert+T' },
  ]);
});

it('POST /input/keys with capture answers with the speech after the keys', async () => {
  const bridge = await startTestBridge();
  const voice = await connectVoice(bridge.tcpPort);

  const captured = captureKeys(bridge, {
    keys: 'Tab',
    capture: { firstWithinMs: 10_000, quietForMs: 200 },
  });
  // The key is sent, so what is spoken from now on belongs to the capture.
  await vi.waitFor(async () => expect(await bridge.inputCalls()).toEqual([['keyTap', 'tab']]));
  voice.say('Submit button');

  expect(await captured).toMatchObject({
    status: 'silent',
    entries: [{ kind: 'speech', text: 'Submit button' }],
  });
  await voice.close();
});

it('POST /input/click moves the mouse there and clicks', async () => {
  const bridge = await startTestBridge();

  await click(bridge, { x: 640, y: 12 });

  expect(await bridge.inputCalls()).toEqual([
    ['moveMouse', 640, 12],
    ['mouseClick', 'left'],
  ]);
});

it('POST /input/focus refuses while no browser service runs', async () => {
  const bridge = await startTestBridge();

  // The test bridge can't manage windows on any OS (support/native-input-hooks.mjs switches koffi
  // off), and that is checked before the service.
  await expectError(await focusRequest(bridge, { target: 'playwright' }), 409, 'INPUT_DISABLED');
});
