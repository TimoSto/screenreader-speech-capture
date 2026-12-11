import * as v from 'valibot';
import { API_LIMITS } from './rules/limits.js';
import { isTrimmedLabel } from './rules/labels.js';
import { MARKER_LEVELS } from './rules/vocabulary.js';
import { integer, timestamp } from './schema-helpers.js';

export const SpeechEntrySchema = v.pipe(
  v.object({
    seq: v.pipe(
      integer(1),
      v.description(
        'Increasing sequence number. Survives clear and keeps rising across restarts: the first ' +
          "entry of a bridge run gets the run's start time in milliseconds.",
      ),
    ),
    kind: v.picklist(['speech', 'marker']),
    text: v.string(),
    receivedAt: v.pipe(timestamp, v.description('When the bridge received the line (UTC).')),
    source: v.pipe(
      v.picklist(['tcp', 'api']),
      v.description('`tcp` for speech, `api` for markers.'),
    ),
    voice: v.pipe(
      v.nullable(v.string()),
      v.description(
        'Header (`voice=<id>`) of the sending voice, `null` if not set or for markers.',
      ),
    ),
    connectionId: v.pipe(
      v.nullable(integer(1)),
      v.description('TCP connection that delivered it, `null` for markers.'),
    ),
    sessionId: v.pipe(
      v.optional(v.nullable(integer(1))),
      v.description('The session that was current, `null` outside any session. Added in API 1.3.'),
    ),
    level: v.pipe(
      v.optional(v.picklist(MARKER_LEVELS)),
      v.description(
        '`error` for a marker that reports a failure (for example a failed test), `info` for ' +
          'every other entry, speech included. Added in API 1.37: missing means `info`.',
      ),
    ),
  }),
  v.description('One recorded speech line or a marker.'),
  v.examples([
    {
      seq: 42,
      kind: 'speech',
      text: 'Submit, button',
      receivedAt: '2026-11-07T14:03:12.345Z',
      source: 'tcp',
      voice: 'ssc5000',
      connectionId: 3,
      sessionId: 7,
      level: 'info',
    },
  ]),
);

/** One recorded speech entry or marker, as returned by the API. */
export type SpeechEntryDto = v.InferOutput<typeof SpeechEntrySchema>;

export const SpeechListSchema = v.pipe(
  v.object({
    entries: v.array(SpeechEntrySchema),
    truncated: v.pipe(
      v.boolean(),
      v.description(
        '`true` when entries after `since` are missing: dropped because the buffer was full, or ' +
          '`since` is from another bridge run (since API 1.29).',
      ),
    ),
    hasMore: v.pipe(
      v.boolean(),
      v.description(
        "`true` when more entries follow: ask again with the last entry's `seq` as `since`.",
      ),
    ),
  }),
  v.description('`GET /speech`: a page of entries after `since`, oldest first.'),
);

/** `GET /api/v1/speech` */
export type SpeechListDto = v.InferOutput<typeof SpeechListSchema>;

export const WaitResultSchema = v.pipe(
  v.variant('matched', [
    v.object({ matched: v.literal(true), entry: SpeechEntrySchema }),
    v.object({
      matched: v.literal(false),
      entries: v.pipe(
        v.array(SpeechEntrySchema),
        v.maxLength(API_LIMITS.wait.seen),
        v.description(
          `The last ${API_LIMITS.wait.seen} entries seen after \`since\`, oldest first.`,
        ),
      ),
      omitted: v.pipe(
        integer(0),
        v.description('How many entries seen before those were left out. Added in API 1.11.'),
      ),
    }),
  ]),
  v.description('The answer of `GET /speech/wait`. `matched` tells a match from a timeout.'),
);

/**
 * `GET /api/v1/speech/wait`, always `200`: the first matching entry, or, when none matched in
 * time, the last entries seen after `since` and how many earlier ones were left out.
 */
export type WaitResultDto = v.InferOutput<typeof WaitResultSchema>;

export const LatestMarkerSchema = v.pipe(
  v.object({
    marker: v.pipe(
      v.nullable(SpeechEntrySchema),
      v.description('The newest marker with that label in the scope, `null` if there is none.'),
    ),
  }),
  v.description('The answer of `GET /markers/latest`. Added in API 1.20.'),
);

/** `GET /api/v1/markers/latest` */
export type LatestMarkerDto = v.InferOutput<typeof LatestMarkerSchema>;

export const MarkerRequestSchema = v.strictObject({
  label: v.pipe(
    v.string(),
    v.check((label) => isTrimmedLabel(label, API_LIMITS.markerLength)),
    v.description(
      `Marker text. Trimmed, must not be empty, at most ${API_LIMITS.markerLength} characters.`,
    ),
    v.examples(['step 3']),
  ),
  level: v.pipe(
    v.optional(v.picklist(MARKER_LEVELS)),
    v.description(
      '`error` for a marker that reports a failure: the UI shows it as an error, and the ' +
        'session counts it (`errorMarkers`). Default `info`. Added in API 1.37: older bridges ' +
        'refuse the field.',
    ),
  ),
});

/** `POST /api/v1/markers` */
export type MarkerRequestDto = v.InferOutput<typeof MarkerRequestSchema>;
