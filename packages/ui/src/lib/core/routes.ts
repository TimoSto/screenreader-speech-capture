import type {
  ConfigDto,
  InputCaptureDto,
  SpeechEntryDto,
  SpeechListDto,
  StartSessionResponseDto,
  StatusDto,
} from '@screenreader-speech-capture/shared';
import type { ConfigState } from './config.js';

/**
 * The JSON the UI's own routes answer with, by method and path (below the base path). A route
 * states that its answer is of its type here (`satisfies`), and the browser's adapter reads it as
 * that type. Routes that answer `204`, and the speech stream, are not listed. The sessions list is
 * a remote query, which carries its type itself.
 */
export interface RouteAnswers {
  'GET /api/status': StatusDto;
  'GET /api/config': ConfigState;
  /** The saved config. */
  'PUT /api/config': ConfigDto;
  'POST /api/sessions': StartSessionResponseDto;
  'POST /api/markers': SpeechEntryDto;
  'GET /api/speech': SpeechListDto;
  /** With `capture`; without it the route answers `204`. */
  'POST /api/input/keys': InputCaptureDto;
}
