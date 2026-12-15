import type {
  ConfigDto,
  InputCaptureDto,
  SpeechEntryDto,
  SpeechListDto,
  StartSessionResponseDto,
  StatusDto,
} from '@screenreader-speech-capture/shared';
import type { ConfigState } from './config.js';
import type { SessionsState } from './sessions.js';

/**
 * The JSON the UI's own routes answer with, by method and path (below the base path). A route
 * states that its answer is of its type here (`satisfies`), and the browser's adapter reads it as
 * that type. Routes that answer `204`, and the speech stream, are not listed.
 */
export interface RouteAnswers {
  'GET /api/status': StatusDto;
  'GET /api/config': ConfigState;
  /** The saved config. */
  'PUT /api/config': ConfigDto;
  'GET /api/sessions': SessionsState;
  'POST /api/sessions': StartSessionResponseDto;
  'POST /api/markers': SpeechEntryDto;
  'GET /api/speech': SpeechListDto;
  'POST /api/input/keys': InputCaptureDto;
}
