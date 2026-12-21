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
    second.advance(7);
    first.advance(3);
    expect(cursor.seq).toBe(7);
  });

  it('lets an explicit move win over an operation already running', () => {
    const cursor = new SpeechCursor();
    const running = cursor.track();
    cursor.moveTo(2);
    running.advance(9);
    expect(cursor.seq).toBe(2);
    cursor.track().advance(9);
    expect(cursor.seq).toBe(9);
  });

  it('starts over when the bridge never handed out the cursor', () => {
    const cursor = new SpeechCursor();
    cursor.moveTo(500);
    const update = cursor.track();
    update.rewind(500);
    expect(cursor.seq).toBe(0);
    update.advance(3);
    expect(cursor.seq).toBe(3);
  });

  it('keeps a cursor below a since from another run, or moved meanwhile', () => {
    const cursor = new SpeechCursor();
    cursor.moveTo(5);
    cursor.track().rewind(500);
    expect(cursor.seq).toBe(5);
    const running = cursor.track();
    cursor.moveTo(600);
    running.rewind(500);
    expect(cursor.seq).toBe(600);
  });

  it('starts over when the cursor was above the head', () => {
    const cursor = new SpeechCursor();
    cursor.moveTo(500);
    const update = cursor.track();
    update.headWas(500);
    expect(cursor.seq).toBe(500);
    update.headWas(3);
    update.advance(3);
    expect(cursor.seq).toBe(3);
  });

  it('doubts a cursor only above what was consumed, and only while it is there', () => {
    const cursor = new SpeechCursor();
    cursor.moveTo(500);
    const update = cursor.track();
    expect(update.doubtful(500)).toBeUndefined();
    expect(update.doubtful(3)).toBe(500);
    update.rewind(500);
    expect(update.doubtful(3)).toBeUndefined();
  });
});
