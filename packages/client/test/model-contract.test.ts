// Bridge and client each own their model and meet only through the DTOs of packages/shared
// (docs/implementation/decisions.md#the-clients-model-is-data-shaped). This test ties the two
// together: a bridge model value, mapped to its DTO by the bridge and back by the client, must be
// the client model value with the same facts, and the models that describe the same thing must
// have the same fields. A field one side gains without the other fails here.
import {
  checkDto,
  type DtoOf,
  type DtoSchema,
  FocusedWindowSchema,
  InputCaptureSchema,
  InputResultSchema,
  SessionSchema,
  SpeechEntrySchema,
  StatusSchema,
} from '@screenreader-speech-capture/shared';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  toFocusedWindowDto,
  toInputCaptureDto,
  toInputResultDto,
} from '../../bridge/src/adapters/in/http/dto/input.js';
import { toSessionDto } from '../../bridge/src/adapters/in/http/dto/session.js';
import { toSpeechEntryDto } from '../../bridge/src/adapters/in/http/dto/speech.js';
import { toStatusDto } from '../../bridge/src/adapters/in/http/dto/status.js';
import type { InputCaptureResult } from '../../bridge/src/application/ports/in/capture-input.js';
import type { FocusedWindow as BridgeFocusedWindow } from '../../bridge/src/application/ports/in/focus-window.js';
import type { ServiceStatus as BridgeServiceStatus } from '../../bridge/src/domain/child-service.js';
import type { ForegroundWindow as BridgeForegroundWindow } from '../../bridge/src/domain/native-input.js';
import type { SessionSummary as BridgeSession } from '../../bridge/src/domain/session.js';
import type { SpeechEntry as BridgeSpeechEntry } from '../../bridge/src/domain/speech-entry.js';
import { AT, AT_ISO, entry, session, status } from '../../bridge/test/dto-fixtures.js';
import {
  toEntry,
  toFocusedWindow,
  toInputCapture,
  toInputResult,
  toSession,
  toStatus,
} from '../src/adapters/out/http/mappers.js';
import type { ServiceStatus } from '../src/domain/bridge-status.js';
import type { FocusedWindow, ForegroundWindow } from '../src/domain/native-input.js';
import type { Session } from '../src/domain/session.js';
import type { SpeechEntry } from '../src/domain/speech-entry.js';

/** A bridge model type as the client holds it: dates as ISO strings, nothing read-only. */
type Wire<T> = { -readonly [K in keyof T]: WireValue<T[K]> };
type WireValue<V> = V extends Date ? string : V;

/** `dto` as the client reads it off the wire: checked against the contract, unknown keys dropped. */
function received<S extends DtoSchema>(schema: S, dto: unknown): DtoOf<S> {
  const check = checkDto(schema, dto);
  if (!check.ok) throw new Error(`${check.field}: ${check.message}`);
  return check.value;
}

describe('the models of bridge and client describe the same facts', () => {
  it('have the same fields', () => {
    expectTypeOf<SpeechEntry>().toEqualTypeOf<Wire<BridgeSpeechEntry>>();
    expectTypeOf<Session>().toEqualTypeOf<Wire<BridgeSession>>();
    expectTypeOf<ServiceStatus>().toEqualTypeOf<Wire<BridgeServiceStatus>>();
    expectTypeOf<ForegroundWindow>().toEqualTypeOf<Wire<BridgeForegroundWindow>>();
    expectTypeOf<FocusedWindow>().toEqualTypeOf<Wire<BridgeFocusedWindow>>();
  });
});

describe('a bridge model value reaches the client unchanged', () => {
  const clientEntry: SpeechEntry = { ...entry, receivedAt: AT_ISO };
  const clientSession = (endedAt: string | null = null): Session => ({
    ...session(),
    startedAt: AT_ISO,
    endedAt,
  });

  it('speech entries and markers', () => {
    const marker: BridgeSpeechEntry = {
      ...entry,
      kind: 'marker',
      source: 'api',
      voice: null,
      connectionId: null,
    };
    const outside: BridgeSpeechEntry = { ...entry, sessionId: null };
    for (const value of [entry, marker, outside]) {
      const dto = received(SpeechEntrySchema, toSpeechEntryDto(value));
      expect(toEntry(dto)).toEqual({ ...value, receivedAt: AT_ISO });
    }
    expect(toEntry(toSpeechEntryDto(entry))).toEqual(clientEntry);
  });

  it('sessions, current and ended', () => {
    expect(toSession(received(SessionSchema, toSessionDto(session())))).toEqual(clientSession());
    expect(toSession(received(SessionSchema, toSessionDto(session(AT))))).toEqual(
      clientSession(AT_ISO),
    );
  });

  it('the status', () => {
    const service = (state: ServiceStatus['state']): ServiceStatus => ({
      state,
      version: '1.0.0',
      port: 3000,
      restarts: 1,
      exitCode: 2,
      lastError: 'exited with code 2',
    });
    for (const current of [null, session()]) {
      const dto = received(StatusSchema, toStatusDto(status(current)));
      expect(toStatus(dto)).toEqual({
        bridge: { version: '0.1.0', apiVersion: '1.4', state: 'ready', startedAt: AT_ISO },
        tcp: {
          listening: true,
          host: '127.0.0.1',
          port: 4449,
          encoding: 'windows-1252',
          connections: [{ id: 1, voice: 'eloquence', connectedAt: AT_ISO }],
          lastSpeechAt: AT_ISO,
        },
        buffer: { size: 2, maxEntries: 10, firstSeq: 3, lastSeq: 4 },
        playwright: service('running'),
        mcp: service('crashed'),
        session: { current: current && clientSession(), count: 1 },
        input: {
          native: { available: true, backend: 'robotjs', reason: null },
          focus: { available: false, backend: null, reason: 'only on Windows' },
          // Derived by the client: API 1.4 can't guard keys.
          guardKeys: false,
        },
      });
    }
  });

  it('the window input went to: one, none, or unknown', () => {
    const window = { pid: 4242, title: 'Checkout - Chromium' };
    for (const sent of [{ window }, { window: null }, {}]) {
      expect(toInputResult(received(InputResultSchema, toInputResultDto(sent)))).toEqual(sent);
    }
  });

  it('the speech input caused', () => {
    const result: InputCaptureResult = {
      status: 'timeout',
      startSeq: 41,
      entries: [entry],
      omitted: 1,
      truncated: true,
      window: { pid: 4242, title: '' },
    };
    const dto = received(InputCaptureSchema, toInputCaptureDto(result));
    expect(toInputCapture(dto)).toEqual({ ...result, entries: [clientEntry] });
  });

  it('the window brought to the front', () => {
    const window = { title: 'Checkout - Chromium', pid: 4242 };
    expect(toFocusedWindow(received(FocusedWindowSchema, toFocusedWindowDto(window)))).toEqual(
      window,
    );
  });
});
