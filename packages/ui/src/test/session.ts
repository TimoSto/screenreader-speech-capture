import type { SessionDto } from '@screenreader-speech-capture/shared';

const DEFAULTS: SessionDto = {
  id: 1,
  name: 'session',
  run: null,
  client: null,
  startedAt: '2026-11-12T09:00:00.000Z',
  endedAt: null,
  startSeq: 0,
  firstSeq: null,
  lastSeq: null,
  entries: 0,
};

/** A session as the bridge answers it: a live one without entries, with `changes` on top. */
export function sessionWith(changes: Partial<SessionDto> = {}): SessionDto {
  return { ...DEFAULTS, ...changes };
}
