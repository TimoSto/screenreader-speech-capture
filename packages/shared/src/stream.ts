import * as v from 'valibot';

/** The names of the events of `GET /speech/stream`. */
export type StreamEventName = 'entry' | 'session' | 'position' | 'clear' | 'truncated';

export const PositionEventSchema = v.pipe(
  v.object({}),
  v.description(
    'The `data` of a `position` event of `GET /speech/stream`: empty, the `seq` is the event ' +
      '`id`. Added in API 1.12.',
  ),
);

/** The `data` of a `position` event. */
export type PositionEventDto = v.InferOutput<typeof PositionEventSchema>;

export const ClearEventSchema = v.pipe(
  v.object({
    sessionId: v.pipe(
      v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1)))),
      v.description(
        'Only the entries of this session are gone (`null`: those outside sessions); omitted ' +
          'when everything was cleared. Added in API 1.17.',
      ),
    ),
  }),
  v.description('The `data` of a `clear` event of `GET /speech/stream`.'),
);

/** The `data` of a `clear` event. */
export type ClearEventDto = v.InferOutput<typeof ClearEventSchema>;
