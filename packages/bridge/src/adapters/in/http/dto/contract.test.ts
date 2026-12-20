// Every answer the bridge builds matches the API contract (the valibot schemas in
// packages/shared), which the client checks every answer against.
import {
  checkDto,
  ClearEventSchema,
  PositionEventSchema,
  ConfigOverridesSchema,
  ConfigSchema,
  type DtoSchema,
  FocusedWindowSchema,
  InputCaptureSchema,
  InputResultSchema,
  LatestMarkerSchema,
  SessionListSchema,
  SessionSchema,
  SpeechEntrySchema,
  SpeechListSchema,
  EndSessionResponseSchema,
  StartSessionResponseSchema,
  StatusSchema,
  WaitResultSchema,
  WrongWindowDetailsSchema,
} from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import { entry, session, status } from '../../../../../test/dto-fixtures.js';
import { DEFAULT_CONFIG } from '../../../../domain/config/index.js';
import { WrongWindowError } from '../../../../domain/native-input.js';
import { toConfigDto, toConfigOverridesDto } from './config.js';
import {
  toFocusedWindowDto,
  toInputCaptureDto,
  toInputResultDto,
  toWrongWindowDetails,
} from './input.js';
import {
  toEndSessionResponseDto,
  toSessionDto,
  toSessionListDto,
  toStartSessionResponseDto,
} from './session.js';
import { toLatestMarkerDto, toSpeechEntryDto, toSpeechListDto, toWaitResultDto } from './speech.js';
import { toStatusDto } from './status.js';
import { toClearEventDto, toPositionEventDto } from './stream.js';

const cases: [string, DtoSchema, unknown][] = [
  ['speech entry', SpeechEntrySchema, toSpeechEntryDto(entry)],
  [
    'marker',
    SpeechEntrySchema,
    toSpeechEntryDto({ ...entry, kind: 'marker', source: 'api', voice: null, connectionId: null }),
  ],
  [
    'speech list',
    SpeechListSchema,
    toSpeechListDto({ entries: [entry], truncated: true, hasMore: false }),
  ],
  ['position event', PositionEventSchema, toPositionEventDto()],
  ['clear event', ClearEventSchema, toClearEventDto(undefined)],
  ['clear event of a session', ClearEventSchema, toClearEventDto(3)],
  ['clear event outside sessions', ClearEventSchema, toClearEventDto(null)],
  ['latest marker', LatestMarkerSchema, toLatestMarkerDto({ ...entry, kind: 'marker' })],
  ['no latest marker', LatestMarkerSchema, toLatestMarkerDto(null)],
  ['wait match', WaitResultSchema, toWaitResultDto({ status: 'matched', entry })],
  [
    'wait timeout',
    WaitResultSchema,
    toWaitResultDto({ status: 'timeout', seen: [entry], omitted: 2 }),
  ],
  [
    'input capture',
    InputCaptureSchema,
    toInputCaptureDto({
      status: 'timeout',
      startSeq: 41,
      entries: [entry],
      omitted: 1,
      truncated: true,
      window: { pid: 4242, title: 'Checkout - Chromium' },
    }),
  ],
  ['input result', InputResultSchema, toInputResultDto({ window: { pid: 4242, title: '' } })],
  ['input result without a front window', InputResultSchema, toInputResultDto({ window: null })],
  ['input result of a bridge that cannot tell', InputResultSchema, toInputResultDto({})],
  [
    'focused window',
    FocusedWindowSchema,
    toFocusedWindowDto({ title: 'Checkout - Chromium', pid: 4242 }),
  ],
  ['ended session', SessionSchema, toSessionDto(session(new Date('2026-11-12T10:00:00Z')))],
  [
    'started session',
    StartSessionResponseSchema,
    toStartSessionResponseDto({ session: session(), replaced: session(new Date()) }),
  ],
  ['ended session', EndSessionResponseSchema, toEndSessionResponseDto(session(new Date()))],
  ['no ended session', EndSessionResponseSchema, toEndSessionResponseDto(null)],
  [
    'session list',
    SessionListSchema,
    toSessionListDto({ sessions: [session()], currentId: 1, outsideEntries: 3 }),
  ],
  ['status', StatusSchema, toStatusDto(status(session()))],
  ['status without a session', StatusSchema, toStatusDto(status(null))],
  ['config', ConfigSchema, toConfigDto(DEFAULT_CONFIG)],
  ['config overrides', ConfigOverridesSchema, toConfigOverridesDto({ 'tcp.port': '--tcp-port' })],
];

const stopped = { expectedTarget: 'playwright', sentChords: 1, totalChords: 2 } as const;
const other = { title: 'Windows PowerShell', pid: 812 };

describe('HTTP answers match the API contract', () => {
  it.each([
    ['another window in front', other],
    ['no window in front', null],
    ['a window that could not be told', undefined],
  ])('details of WRONG_WINDOW with %s', (_, window) => {
    const dto = toWrongWindowDetails(new WrongWindowError('stopped', { ...stopped, window }));
    // The check drops fields the schema doesn't name, so a renamed one would be missing here.
    expect(checkDto(WrongWindowDetailsSchema, dto)).toStrictEqual({ ok: true, value: dto });
    // The whole object: the check would not notice a field renamed in the mapper.
    expect(dto).toStrictEqual(window === undefined ? stopped : { ...stopped, window });
  });

  it.each(cases)('%s', (_, schema, dto) => {
    expect(checkDto(schema, dto)).toMatchObject({ ok: true });
  });
});
