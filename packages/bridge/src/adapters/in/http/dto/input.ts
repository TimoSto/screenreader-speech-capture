import type {
  CaptureOptionsDto,
  ClickRequestDto,
  FocusedWindowDto,
  FocusRequestDto,
  InputCaptureDto,
  InputResultDto,
  KeysRequestDto,
  WrongWindowDetailsDto,
} from '@screenreader-speech-capture/shared';
import type {
  CaptureOptions,
  InputCaptureResult,
} from '../../../../application/ports/in/capture-input.js';
import type { FocusedWindow, FocusRequest } from '../../../../application/ports/in/focus-window.js';
import type {
  ClickRequest,
  PressKeysRequest,
  SentInput,
} from '../../../../application/ports/in/send-native-input.js';
import type { WrongWindowError } from '../../../../domain/native-input.js';
import { toSpeechEntryDto } from './speech.js';

export function toFocusRequest({ target, title }: FocusRequestDto): FocusRequest {
  return { target, title };
}

export function toClickRequest({ x, y, button, mark }: ClickRequestDto): ClickRequest {
  return { x, y, button, mark };
}

export function toPressKeysRequest(dto: KeysRequestDto): PressKeysRequest {
  const { keys, delayMs, expectedTarget, mark } = dto;
  return { keys, delayMs, expectedTarget, mark };
}

export function toCaptureOptions(dto: CaptureOptionsDto): CaptureOptions {
  const { quietForMs, firstWithinMs, timeoutMs, settleMs } = dto;
  return { quietForMs, firstWithinMs, timeoutMs, settleMs };
}

export function toInputResultDto({ window }: SentInput): InputResultDto {
  if (window === undefined) return {};
  return { window: window && { title: window.title, pid: window.pid } };
}

export function toInputCaptureDto(result: InputCaptureResult): InputCaptureDto {
  return {
    status: result.status,
    startSeq: result.startSeq,
    entries: result.entries.map(toSpeechEntryDto),
    omitted: result.omitted,
    truncated: result.truncated,
    ...toInputResultDto(result),
  };
}

/** The `error.details` of `WRONG_WINDOW` (docs/usage/native-input.md#requiring-a-target-window). */
export function toWrongWindowDetails(error: WrongWindowError): WrongWindowDetailsDto {
  const { expectedTarget, sentChords, totalChords } = error;
  return { expectedTarget, sentChords, totalChords, ...toInputResultDto(error) };
}

export function toFocusedWindowDto(window: FocusedWindow): FocusedWindowDto {
  return { title: window.title, pid: window.pid };
}
