// Bridge and client each own their model and meet only through the DTOs of packages/shared
// (docs/implementation/decisions.md#the-clients-model-is-data-shaped). This test ties the two
// together: a bridge model value, mapped to its DTO by the bridge and back by the client, must be
// the client model value with the same facts, and the models that describe the same thing must
// have the same fields. A field one side gains without the other fails here: by type for the
// types both declare, by the round trip for the status, which the client reshapes.
import {
  API_VERSION,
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
import { sseFrame } from '../../bridge/src/adapters/in/http/sse/sse-frames.js';
import type { WatchEvent } from '../../bridge/src/application/ports/in/manage-speech.js';
import { toSessionDto } from '../../bridge/src/adapters/in/http/dto/session.js';
import { toSpeechEntryDto } from '../../bridge/src/adapters/in/http/dto/speech.js';
import { toStatusDto } from '../../bridge/src/adapters/in/http/dto/status.js';
import type { Status as BridgeStatus } from '../../bridge/src/application/ports/in/get-status.js';
import type { Availability } from '../../bridge/src/domain/availability.js';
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
import { BridgeTransport } from '../src/adapters/out/http/bridge-transport.js';
import { streamSpeech } from '../src/adapters/out/http/speech-stream.js';
import { SystemClock } from '../src/adapters/out/clock/system-clock.js';
import type { BridgeStatus as ClientStatus, ServiceStatus } from '../src/domain/bridge-status.js';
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

/**
 * The bridge's entry as the client holds it. `receivedTick` is a reading of the bridge's monotonic
 * clock, which means nothing outside the bridge, so it isn't sent.
 */
function clientEntryOf({ receivedTick: _, ...facts }: BridgeSpeechEntry): SpeechEntry {
  return { ...facts, receivedAt: facts.receivedAt.toISOString() };
}

describe('the models of bridge and client describe the same facts', () => {
  it('have the same fields', () => {
    expectTypeOf<SpeechEntry>().toEqualTypeOf<Wire<Omit<BridgeSpeechEntry, 'receivedTick'>>>();
    expectTypeOf<Session>().toEqualTypeOf<Wire<BridgeSession>>();
    expectTypeOf<ServiceStatus>().toEqualTypeOf<Wire<BridgeServiceStatus>>();
    expectTypeOf<ForegroundWindow>().toEqualTypeOf<Wire<BridgeForegroundWindow>>();
    expectTypeOf<FocusedWindow>().toEqualTypeOf<Wire<BridgeFocusedWindow>>();
  });
});

/**
 * The client's status with the facts of the bridge's `model`, built by spreading each part, so a
 * field the bridge's status gains that the client doesn't map fails the round trip.
 */
function clientStatus(model: BridgeStatus, derived: { guardKeys: boolean }): ClientStatus {
  const { bridge, tcp, playwright, session: sessions, input, ...rest } = model;
  const availability = (value: Availability) => ({ backend: null, reason: null, ...value });
  return {
    ...rest,
    // The API version is the HTTP adapter's, not part of the bridge's model.
    bridge: { ...bridge, apiVersion: API_VERSION, startedAt: bridge.startedAt.toISOString() },
    tcp: {
      ...tcp,
      connections: tcp.connections.map((connection) => ({
        ...connection,
        connectedAt: connection.connectedAt.toISOString(),
      })),
      lastSpeechAt: tcp.lastSpeechAt?.toISOString() ?? null,
    },
    playwright: { ...playwright },
    session: {
      ...sessions,
      current: sessions.current && {
        ...sessions.current,
        startedAt: sessions.current.startedAt.toISOString(),
        endedAt: sessions.current.endedAt?.toISOString() ?? null,
      },
    },
    input: {
      native: availability(input.native),
      focus: availability(input.focus),
      guardKeys: derived.guardKeys,
    },
  };
}

describe('a bridge model value reaches the client unchanged', () => {
  const clientEntry = clientEntryOf(entry);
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
      expect(toEntry(dto)).toEqual(clientEntryOf(value));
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
    for (const current of [null, session(), session(AT)]) {
      const model = status(current);
      const dto = received(StatusSchema, toStatusDto(model));
      // Derived by the client, not sent: API 1.4 can't guard keys.
      expect(toStatus(dto)).toEqual(clientStatus(model, { guardKeys: false }));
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

describe('the live feed', () => {
  it('reads every event the bridge can send', async () => {
    // A record, so a new event type of the bridge doesn't compile without a case here.
    const every: { [T in WatchEvent['type']]: Extract<WatchEvent, { type: T }> } = {
      position: { type: 'position', seq: 1 },
      entry: { type: 'entry', entry },
      session: { type: 'session', session: session() },
      clear: { type: 'clear' },
      truncated: { type: 'truncated' },
    };
    const events = Object.values(every);
    const fetch = (() =>
      Promise.resolve(
        new Response(events.map(sseFrame).join(''), {
          headers: { 'content-type': 'text/event-stream' },
        }),
      )) as typeof globalThis.fetch;
    const transport = new BridgeTransport({
      baseUrl: () => Promise.resolve('http://vm:5151'),
      fetch,
    });
    const read: string[] = [];
    const options = { lastEventId: null, signal: new AbortController().signal };
    for await (const event of streamSpeech(transport, new SystemClock(), options)) {
      read.push(event.type);
    }
    expect(read).toEqual(events.map((event) => event.type));
  });
});
