import type { ClearEventDto, PositionEventDto } from '@screenreader-speech-capture/shared';

export function toPositionEventDto(): PositionEventDto {
  return {};
}

/** `sessionId` is left out when everything was cleared. */
export function toClearEventDto(sessionId: number | null | undefined): ClearEventDto {
  return sessionId === undefined ? {} : { sessionId };
}
