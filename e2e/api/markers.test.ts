import { expect, it } from 'vitest';
import { speak } from '../support/voice.js';
import {
  addMarker,
  endSession,
  getSpeech,
  latestMarker,
  listSessions,
  startSession,
  startTestBridge,
  waitForSpeech,
} from './helpers.js';

it('a marker lies between the speech around it, and its seq reads the step', async () => {
  const bridge = await startTestBridge();
  // Captured before the marker is added, so the order is fixed.
  await speak(bridge.tcpPort, ['before']);
  await waitForSpeech(bridge, 'before');

  const marker = await addMarker(bridge, '  step 1  ');
  await speak(bridge.tcpPort, ['after']);
  const { entries } = await waitForSpeech(bridge, 'after');

  expect(marker).toMatchObject({
    kind: 'marker',
    text: 'step 1',
    source: 'api',
    voice: null,
    connectionId: null,
    sessionId: null,
    level: 'info',
  });
  expect(entries.map((e) => [e.kind, e.text])).toEqual([
    ['speech', 'before'],
    ['marker', 'step 1'],
    ['speech', 'after'],
  ]);
  expect(entries[1]).toEqual(marker);
  expect(await latestMarker(bridge, 'step 1')).toEqual(marker);
  const step = await getSpeech(bridge, `since=${marker.seq}`);
  expect(step.entries.map((e) => e.text)).toEqual(['after']);
});

it('GET /markers/latest finds the newest marker of a label in the session scope', async () => {
  const bridge = await startTestBridge();
  const outside = await addMarker(bridge, 'step');
  const first = await startSession(bridge, 'first');
  await addMarker(bridge, 'step');
  const newest = await addMarker(bridge, 'step');
  // Ends the first session. The second one has no marker with that label.
  const second = await startSession(bridge, 'second');
  await addMarker(bridge, 'other');

  expect(newest.sessionId).toBe(first.id);
  expect(await latestMarker(bridge, 'step')).toEqual(newest);
  expect(await latestMarker(bridge, 'step', first.id)).toEqual(newest);
  expect(await latestMarker(bridge, 'step', 'none')).toEqual(outside);
  expect(await latestMarker(bridge, 'step', second.id)).toBeNull();
  expect(await latestMarker(bridge, 'step', 'current')).toBeNull();
  expect(await latestMarker(bridge, 'step', 'active')).toBeNull();
  // The label is compared exactly.
  expect(await latestMarker(bridge, 'Step')).toBeNull();

  // Without a current session, `active` is every entry.
  await endSession(bridge);
  expect(await latestMarker(bridge, 'step', 'active')).toEqual(newest);
});

it('an error marker keeps its level, and its session counts it', async () => {
  const bridge = await startTestBridge();
  const passed = await startSession(bridge, 'passed');
  await addMarker(bridge, 'step 1');
  const failed = await startSession(bridge, 'failed');
  const marker = await addMarker(bridge, 'Test failed: boom', 'error');

  expect(marker).toMatchObject({ kind: 'marker', level: 'error', sessionId: failed.id });
  expect(await latestMarker(bridge, 'Test failed: boom')).toEqual(marker);
  const { sessions } = await listSessions(bridge);
  expect(sessions.map((s) => [s.id, s.errorMarkers])).toEqual([
    [failed.id, 1],
    [passed.id, 0],
  ]);
});
