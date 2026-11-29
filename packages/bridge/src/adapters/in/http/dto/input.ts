import type {
  FocusedWindowDto,
  InputCaptureDto,
  InputResultDto,
} from '@screenreader-speech-capture/shared';
import type { InputCaptureResult } from '../../../../application/ports/in/capture-input.js';
import type { FocusedWindow } from '../../../../application/ports/in/focus-window.js';
import type { SentInput } from '../../../../application/ports/in/send-native-input.js';
import { toSpeechEntryDto } from './speech.js';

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

export function toFocusedWindowDto(window: FocusedWindow): FocusedWindowDto {
  return { title: window.title, pid: window.pid };
}
