import { describe, expect, it } from 'vitest';
import { SpeechCursor } from './speech-cursor.js';

describe('SpeechCursor', () => {
  it('starts at 0 and moves anywhere explicitly', () => {
    const cursor = new SpeechCursor();
    expect(cursor.seq).toBe(0);
    cursor.moveTo(5);
    cursor.moveTo(2);
    expect(cursor.seq).toBe(2);
  });

  it('only moves forward for tracked operations', () => {
    const cursor = new SpeechCursor();
    const first = cursor.track();
    const second = cursor.track();
    second(7);
    first(3);
    expect(cursor.seq).toBe(7);
  });

  it('lets an explicit move win over an operation already running', () => {
    const cursor = new SpeechCursor();
    const running = cursor.track();
    cursor.moveTo(2);
    running(9);
    expect(cursor.seq).toBe(2);
    cursor.track()(9);
    expect(cursor.seq).toBe(9);
  });
});
