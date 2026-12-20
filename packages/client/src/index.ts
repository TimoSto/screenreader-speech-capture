// Public API of @screenreader-speech-capture/client.
export {
  clientConfigFile,
  CONFIG_PATH_ENV,
  createClientConfig,
  SpeechCaptureClient,
  type SpeechCaptureClientOptions,
} from './main.js';
export type {
  ConfigValue,
  ExplicitValues,
  ManageClientConfig,
  SetResult,
} from './application/ports/in/manage-client-config.js';
export type { PlaywrightServer } from './application/ports/in/playwright-server.js';
export type {
  BridgeHealth,
  ClearOptions,
  FindMarkerOptions,
  GetSpeechOptions,
  MarkOptions,
  GetTextOptions,
  OnSpeechOptions,
  ReadyOptions,
  Recording,
  RecordOptions,
  SilenceOptions,
  SilenceResult,
  SpeechCapture,
  SpeechCursorControl,
  SpeechMarkers,
  SpeechSessions,
  SpeechTranscript,
  SpeechWaits,
  StartSessionOptions,
  EndSessionOptions,
  WaitOptions,
} from './application/ports/in/speech-capture.js';
export type {
  ClickOptions,
  FocusablePage,
  FocusTarget,
  InputRecording,
  InputRecordOptions,
  NativeInput,
  PressKeysOptions,
  SetFocusOptions,
  WindowFocusClick,
  WindowFocusRecording,
} from './application/ports/in/native-input.js';
export {
  type ElementBox,
  type BrowserTarget,
  type ExpectedTarget,
  type FocusedWindow,
  type ForegroundWindow,
  type InputResult,
  type MouseButton,
  READ_GEOMETRY_SCRIPT,
  type ScreenPoint,
} from './domain/native-input.js';
export { DEFAULT_BRIDGE_URL, normalizeBridgeUrl, URL_ENV } from './domain/bridge-url.js';
export type { CallOptions } from './domain/call-options.js';
export type { ValueSource } from './domain/config-value.js';
export type { ClientConfig, ConfigKey } from './domain/client-config.js';
export {
  BridgeHttpError,
  BridgeNotReadyError,
  BridgeUnreachableError,
  ClientConfigError,
  FocusError,
  IncompatibleBridgeError,
  PlaywrightVersionError,
  SpeechTimeoutError,
  SpeechTruncatedError,
  type BridgeErrorKind,
  type BridgeHttpErrorDetails,
  type SpeechTimeoutDetails,
} from './domain/errors.js';
export type {
  BridgeState,
  BridgeStatus,
  InputAvailability,
  ServiceStatus,
} from './domain/bridge-status.js';
export type { OutputFormat } from './domain/output-format.js';
export type { Session, SessionList, SessionRef, StartedSession } from './domain/session.js';
export type { SpeechEntry } from './domain/speech-entry.js';
// From `shared/rules`, not the root entry: re-exporting the root makes the declaration build emit
// every valibot schema of the contract, which more than doubles its memory (near Node's heap limit).
export { normalizeText } from '@screenreader-speech-capture/shared/rules';
export type { SpeechMatch } from './domain/text-match.js';
