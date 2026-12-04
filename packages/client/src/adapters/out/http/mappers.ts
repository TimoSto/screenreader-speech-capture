// DTO ↔ domain, both ways.
import type {
  CaptureOptionsDto,
  ClickRequestDto,
  FocusedWindowDto,
  InputAvailabilityDto,
  InputCaptureDto,
  InputResultDto,
  KeysRequestDto,
  ServiceStatusDto,
  SessionDto,
  SpeechEntryDto,
  StatusDto,
} from '@screenreader-speech-capture/shared';
import type {
  CaptureRequest,
  ClickInput,
  InputCapture,
  KeyPress,
} from '../../../application/ports/out/bridge-api.js';
import type {
  BridgeStatus,
  InputAvailability,
  ServiceStatus,
} from '../../../domain/bridge-status.js';
import type { FocusedWindow, InputResult } from '../../../domain/native-input.js';
import type { Session } from '../../../domain/session.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import { canGuardKeys } from './api-features.js';

export function clickBody(request: ClickInput): ClickRequestDto {
  return {
    x: request.x,
    y: request.y,
    ...(request.button === undefined ? {} : { button: request.button }),
    ...markField(request),
  };
}

export function keysBody(request: KeyPress): KeysRequestDto {
  const { expectedTarget } = request;
  return {
    keys: typeof request.keys === 'string' ? request.keys : [...request.keys],
    ...(request.delayMs === undefined ? {} : { delayMs: request.delayMs }),
    ...(expectedTarget === undefined ? {} : { expectedTarget }),
    ...markField(request),
  };
}

/** `true` is the bridge's default, so only `false` is sent. */
const markField = ({ mark }: { mark?: boolean | undefined }) => (mark === false ? { mark } : {});

export function captureBody(capture: CaptureRequest): CaptureOptionsDto {
  const body: CaptureOptionsDto = {};
  for (const key of ['quietForMs', 'firstWithinMs', 'timeoutMs', 'settleMs'] as const) {
    const value = capture[key];
    if (value !== undefined) body[key] = value;
  }
  return body;
}

export const toFocusedWindow = (dto: FocusedWindowDto): FocusedWindow => ({
  title: dto.title,
  pid: dto.pid,
});

/** Without `window` when the answer has none: missing and `null` mean different things. */
export const toInputResult = ({ window }: InputResultDto): InputResult =>
  window === undefined ? {} : { window: window && { title: window.title, pid: window.pid } };

export const toInputCapture = (dto: InputCaptureDto): InputCapture => ({
  ...toInputResult(dto),
  status: dto.status,
  startSeq: dto.startSeq,
  entries: dto.entries.map(toEntry),
  omitted: dto.omitted,
  truncated: dto.truncated,
});

export const toEntry = (dto: SpeechEntryDto): SpeechEntry => ({
  seq: dto.seq,
  kind: dto.kind,
  text: dto.text,
  receivedAt: dto.receivedAt,
  source: dto.source,
  voice: dto.voice,
  connectionId: dto.connectionId,
  sessionId: dto.sessionId ?? null,
});

// Field by field, so a field the domain model gains without a DTO source is a compile error.
export const toSession = (dto: SessionDto): Session => ({
  id: dto.id,
  name: dto.name,
  run: dto.run,
  client: dto.client,
  startedAt: dto.startedAt,
  endedAt: dto.endedAt,
  startSeq: dto.startSeq,
  firstSeq: dto.firstSeq,
  lastSeq: dto.lastSeq,
  entries: dto.entries,
});

const toServiceStatus = (dto: ServiceStatusDto): ServiceStatus => ({
  state: dto.state,
  version: dto.version,
  port: dto.port,
  restarts: dto.restarts,
  exitCode: dto.exitCode,
  lastError: dto.lastError ?? null,
});

const toInputAvailability = (dto: InputAvailabilityDto): InputAvailability => ({
  available: dto.available,
  backend: dto.backend,
  reason: dto.reason,
});

export const toStatus = ({
  bridge,
  tcp,
  buffer,
  playwright,
  mcp,
  session,
  input,
}: StatusDto): BridgeStatus => ({
  bridge: {
    version: bridge.version,
    apiVersion: bridge.apiVersion,
    state: bridge.state,
    startedAt: bridge.startedAt,
  },
  tcp: {
    listening: tcp.listening,
    host: tcp.host,
    port: tcp.port,
    encoding: tcp.encoding,
    connections: tcp.connections.map(({ id, voice, connectedAt }) => ({ id, voice, connectedAt })),
    lastSpeechAt: tcp.lastSpeechAt,
  },
  buffer: {
    size: buffer.size,
    maxEntries: buffer.maxEntries,
    firstSeq: buffer.firstSeq,
    lastSeq: buffer.lastSeq,
  },
  playwright: toServiceStatus(playwright),
  mcp: toServiceStatus(mcp),
  session: {
    current: session.current === null ? null : toSession(session.current),
    count: session.count,
  },
  input: {
    native: toInputAvailability(input.native),
    focus: toInputAvailability(input.focus),
    guardKeys: canGuardKeys(bridge.apiVersion, input.focus.available),
  },
});
