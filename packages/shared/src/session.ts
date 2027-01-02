import * as v from 'valibot';
import { API_LIMITS } from './rules/limits.js';
import { isTrimmedLabel } from './rules/labels.js';
import { integer, timestamp } from './schema-helpers.js';

const label = (text: string) =>
  v.pipe(
    v.string(),
    v.check((text) => isTrimmedLabel(text, API_LIMITS.sessionLabelLength)),
    v.description(
      `${text} Trimmed, must not be empty, at most ${API_LIMITS.sessionLabelLength} characters.`,
    ),
  );

const sessionEntries = {
  id: v.pipe(
    integer(1),
    v.description(
      'Increasing, also across restarts (since API 1.29): the first session of a bridge run gets ' +
        "the run's start time in milliseconds, so an id is never given out twice.",
    ),
  ),
  name: v.string(),
  run: v.pipe(v.nullable(v.string()), v.description('Optional label that groups sessions.')),
  client: v.pipe(
    v.nullable(v.string()),
    v.description(
      "Who started it: the `X-SR-Speech-Client` header, `null` if it wasn't sent. Added in API 1.10.",
    ),
  ),
  startedAt: timestamp,
  endedAt: v.pipe(v.nullable(timestamp), v.description('`null` while the session is current.')),
  startSeq: v.pipe(
    integer(0),
    v.description(
      'The last `seq` given out before the session started: `since=startSeq` reads the session ' +
        'from its start. Added in API 1.9.',
    ),
  ),
  firstSeq: v.pipe(
    v.nullable(integer(1)),
    v.description('First entry still in the buffer, `null` if none.'),
  ),
  lastSeq: v.pipe(
    v.nullable(integer(1)),
    v.description('Last entry still in the buffer, `null` if none.'),
  ),
  entries: v.pipe(integer(0), v.description('Entries of this session still in the buffer.')),
  errorMarkers: v.pipe(
    v.optional(integer(0)),
    v.description(
      'Markers with level `error` (for example a failed test) among those entries. Added in API ' +
        '1.37: missing means 0.',
    ),
  ),
};

export const SessionSchema = v.pipe(
  v.object(sessionEntries),
  v.description('A session (docs/usage/speech-capture.md#sessions). Added in API 1.3.'),
  v.examples([
    {
      id: 7,
      name: 'form › submit button is announced',
      run: 'nightly-42',
      client: 'ci-runner pid 4242',
      startedAt: '2026-11-12T09:31:04.120Z',
      endedAt: null,
      startSeq: 339,
      firstSeq: 340,
      lastSeq: 342,
      entries: 3,
      errorMarkers: 0,
    },
  ]),
);

/** A session: the speech of one test or agent task (docs/usage/speech-capture.md#sessions). */
export type SessionDto = v.InferOutput<typeof SessionSchema>;

export const StartSessionRequestSchema = v.strictObject({
  name: v.pipe(label('For example the test title.'), v.examples(['checkout test'])),
  run: v.pipe(
    v.optional(
      v.nullable(label('Optional label that groups sessions, for example one per test run.')),
    ),
    v.examples(['nightly-42']),
  ),
  replace: v.pipe(
    v.optional(v.boolean()),
    v.description(
      'What to do if a session is current. Missing or `true`: end it. `false`: leave it alone and ' +
        'answer `409 SESSION_RUNNING`. Added in API 1.46.',
    ),
  ),
});

/** `POST /api/v1/sessions` */
export type StartSessionRequestDto = v.InferOutput<typeof StartSessionRequestSchema>;

export const StartSessionResponseSchema = v.pipe(
  v.object({
    ...sessionEntries,
    replaced: v.pipe(
      v.nullable(SessionSchema),
      v.description(
        'The session this start ended if another client had started it, `null` otherwise. ' +
          'Added in API 1.10.',
      ),
    ),
  }),
  v.description('`POST /sessions`: the new session, plus `replaced`.'),
);

/** `POST /api/v1/sessions` answer: the new session, plus the session it ended (`replaced`). */
export type StartSessionResponseDto = v.InferOutput<typeof StartSessionResponseSchema>;

export const EndSessionResponseSchema = v.pipe(
  v.object({
    ended: v.pipe(
      v.nullable(SessionSchema),
      v.description(
        'The session that was ended, `null` if the given one was not current: nothing was ended.',
      ),
    ),
  }),
  v.description('`POST /sessions/end?session=<id>` (API 1.27).'),
);

/** `POST /api/v1/sessions/end?session=<id>` answer. */
export type EndSessionResponseDto = v.InferOutput<typeof EndSessionResponseSchema>;

/**
 * Request header naming the client (for example `host pid 1234`), so the bridge can tell when
 * one client ends or replaces another one's session. Optional. API 1.10.
 */
export const CLIENT_HEADER = 'x-sr-speech-client';

export const SessionListSchema = v.pipe(
  v.object({
    sessions: v.array(SessionSchema),
    currentId: v.nullable(integer(1)),
    outsideEntries: v.pipe(
      integer(0),
      v.description(
        'Entries in the buffer that were recorded outside any session (`session=none`). ' +
          'Added in API 1.15.',
      ),
    ),
  }),
  v.description(
    '`GET /sessions`: the current session and the ended ones with entries in the buffer, newest first, ' +
      'and how many entries lie outside any session.',
  ),
);

/** `GET /api/v1/sessions` */
export type SessionListDto = v.InferOutput<typeof SessionListSchema>;
