import { describe, expect, it } from 'vitest';
import type { SpeechEvent } from '../../domain/speech-event.js';
import { SpeechEvents } from './speech-events.js';

const session: SpeechEvent = { type: 'session', session: {} as never };
const clear: SpeechEvent = { type: 'clear' };

describe('SpeechEvents', () => {
  it('delivers each event to every listener, synchronously', () => {
    const events = new SpeechEvents();
    const a: SpeechEvent[] = [];
    const b: SpeechEvent[] = [];
    events.subscribe((e) => a.push(e));
    events.subscribe((e) => b.push(e));
    events.publish(clear);
    expect(a).toEqual([clear]);
    expect(b).toEqual([clear]);
  });

  it('reports a failing listener and still calls the others', () => {
    const errors: unknown[] = [];
    const events = new SpeechEvents((error) => errors.push(error));
    const seen: SpeechEvent[] = [];
    events.subscribe(() => {
      throw new Error('boom');
    });
    events.subscribe((e) => seen.push(e));
    events.publish(clear);
    expect(seen).toEqual([clear]);
    expect(errors).toEqual([new Error('boom')]);
  });

  it('lets a listener unsubscribe itself while an event is delivered', () => {
    const events = new SpeechEvents();
    const seen: string[] = [];
    const unsubscribe = events.subscribe(() => {
      seen.push('once');
      unsubscribe();
    });
    events.subscribe(() => seen.push('always'));
    events.publish(clear);
    events.publish(clear);
    expect(seen).toEqual(['once', 'always', 'always']);
  });

  it('delivers every event published after the subscription, in publish order', () => {
    const events = new SpeechEvents();
    const seen: string[] = [];
    events.publish(session);
    events.subscribe((event) => seen.push(event.type));
    events.publish(clear);
    events.publish(session);
    events.publish(clear);
    expect(seen).toEqual(['clear', 'session', 'clear']);
  });

  it('delivers nothing after unsubscribe', () => {
    const events = new SpeechEvents();
    const seen: string[] = [];
    const unsubscribe = events.subscribe((event) => seen.push(event.type));
    unsubscribe();
    events.publish(clear);
    expect(seen).toEqual([]);
  });

  it('delivers nothing to a listener another one removed during the same event', () => {
    const events = new SpeechEvents();
    const seen: string[] = [];
    events.subscribe(() => unsubscribe());
    const unsubscribe = events.subscribe((event) => seen.push(event.type));
    events.publish(clear);
    expect(seen).toEqual([]);
  });

  it('delivers only later events to a listener added during an event', () => {
    const events = new SpeechEvents();
    const seen: string[] = [];
    let added = false;
    events.subscribe(() => {
      if (!added) events.subscribe((event) => seen.push(event.type));
      added = true;
    });
    events.publish(session);
    events.publish(clear);
    expect(seen).toEqual(['clear']);
  });
});
