import type { StreamEventName } from '@screenreader-speech-capture/shared';
import type { WatchEvent } from '../../../../application/ports/in/manage-speech.js';
import { toSessionDto } from '../dto/session.js';
import { toSpeechEntryDto } from '../dto/speech.js';
import { toClearEventDto, toPositionEventDto } from '../dto/stream.js';

/** The `event:` line of a frame. */
const named = (name: StreamEventName) => `event: ${name}\n`;

/**
 * Frames already built, by the entry or session they show. Every open stream gets the same
 * object from the speech log, so each is serialized once however many streams are open, and the
 * frame goes away with the entry.
 */
const frames = new WeakMap<object, string>();

function cached(key: object, build: () => string): string {
  let frame = frames.get(key);
  if (frame === undefined) {
    frame = build();
    frames.set(key, frame);
  }
  return frame;
}

/** The SSE frame for one event (docs/usage/http-api.md, `GET /speech/stream`). */
export function sseFrame(event: WatchEvent): string {
  switch (event.type) {
    case 'entry':
      return cached(event.entry, () => {
        const data = JSON.stringify(toSpeechEntryDto(event.entry));
        return `id: ${event.entry.seq}\n${named('entry')}data: ${data}\n\n`;
      });
    // The stream's starting cursor: `Last-Event-ID` is set before any entry came.
    case 'position':
      return `id: ${event.seq}\n${named('position')}data: ${JSON.stringify(toPositionEventDto())}\n\n`;
    // No `id:`, so `Last-Event-ID` stays the seq of the last entry.
    case 'session':
      return cached(
        event.session,
        () => `${named('session')}data: ${JSON.stringify(toSessionDto(event.session))}\n\n`,
      );
    case 'clear':
      return `${named('clear')}data: ${JSON.stringify(toClearEventDto(event.sessionId))}\n\n`;
    default:
      return `${named(event.type)}data: {}\n\n`;
  }
}
