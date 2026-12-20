import * as v from 'valibot';
import { API_VERSION } from './api-version.js';
import { SessionSchema } from './session.js';
import { integer, timestamp } from './schema-helpers.js';

export const BRIDGE_STATES = ['starting', 'ready', 'stopping'] as const;
export type BridgeState = (typeof BRIDGE_STATES)[number];

export const ServiceStatusSchema = v.pipe(
  v.object({
    state: v.pipe(
      v.picklist(['stopped', 'starting', 'running', 'crashed', 'failed']),
      v.description(
        '`starting` includes the install. `crashed`: it exited, or could not be installed, and ' +
          'is tried again after a delay. A failing install is retried without end. `failed`: 5 ' +
          "crashes in a row; restart the bridge (or change the service's settings).",
      ),
    ),
    version: v.pipe(
      v.string(),
      v.description('The version that runs (configured or bundled).'),
      v.examples(['1.66.1']),
    ),
    port: integer(0),
    restarts: v.pipe(
      integer(0),
      v.description(
        'Restarts after crashes and failed installs since the service was last started.',
      ),
    ),
    exitCode: v.pipe(
      v.nullable(v.pipe(v.number(), v.integer())),
      v.description(
        'Exit code of the last unexpected exit. `null` if none, or killed by a signal.',
      ),
    ),
    lastError: v.pipe(
      v.nullable(v.string()),
      v.description(
        'Why the last start failed or the service exited unexpectedly, as text for people. It ' +
          'stays after a successful restart. `null` if there was none since the service was last ' +
          'started. Added in API 1.33.',
      ),
      v.examples(['exited with code 1']),
    ),
  }),
  v.description('A child service (docs/usage/operations.md#child-service-crashes).'),
);

export type ServiceStatusDto = v.InferOutput<typeof ServiceStatusSchema>;

const ConnectionSchema = v.object({
  id: integer(1),
  voice: v.nullable(v.string()),
  connectedAt: timestamp,
});

export type ConnectionDto = v.InferOutput<typeof ConnectionSchema>;

export const InputAvailabilitySchema = v.pipe(
  v.object({
    available: v.boolean(),
    backend: v.pipe(
      v.nullable(v.string()),
      v.description('The library that does it. `null` when not available.'),
      v.examples(['robotjs']),
    ),
    reason: v.pipe(
      v.nullable(v.string()),
      v.description(
        'Why it is not available (also the `INPUT_DISABLED` message). `null` when it is.',
      ),
      v.examples(['only on Windows']),
    ),
  }),
  v.description('Whether a native input feature works on this machine. Fixed at the bridge start.'),
);

export type InputAvailabilityDto = v.InferOutput<typeof InputAvailabilitySchema>;

export const StatusSchema = v.pipe(
  v.object({
    bridge: v.object({
      version: v.pipe(
        v.string(),
        v.description('Package version of the bridge.'),
        v.examples(['0.3.0']),
      ),
      apiVersion: v.pipe(
        v.string(),
        v.description('`<major>.<minor>` of this API.'),
        v.examples([API_VERSION]),
      ),
      state: v.pipe(
        v.picklist(BRIDGE_STATES),
        v.description(
          '`ready`: startup finished, each enabled child service is running, has failed or keeps ' +
            "failing to install (`crashed`). It doesn't say that anything works: check the " +
            "services' `state` and, for the screen reader, `tcp`.",
        ),
      ),
      startedAt: v.pipe(
        timestamp,
        v.description('When this bridge run started. Added in API 1.4.'),
      ),
    }),
    tcp: v.object({
      listening: v.boolean(),
      host: v.string(),
      port: integer(0),
      encoding: v.pipe(v.string(), v.description('Code page used to decode the socket voice.')),
      connections: v.pipe(
        v.array(ConnectionSchema),
        v.description(
          'Open connections, oldest first. The socket voice connects with its first words, so ' +
            'an empty list only means something after the screen reader has spoken.',
        ),
      ),
      lastSpeechAt: v.pipe(
        v.nullable(timestamp),
        v.description(
          "When the newest speech of this bridge run arrived (markers don't count), also if it " +
            'was cleared or dropped since. `null` before the first. Added in API 1.33.',
        ),
      ),
    }),
    buffer: v.object({
      size: integer(0),
      maxEntries: integer(1),
      firstSeq: v.nullable(integer(1)),
      lastSeq: v.nullable(integer(1)),
    }),
    playwright: ServiceStatusSchema,
    mcp: ServiceStatusSchema,
    session: v.pipe(
      v.object({
        current: v.nullable(SessionSchema),
        count: v.pipe(integer(0), v.description('Number of sessions `GET /sessions` lists.')),
      }),
      v.description('Added in API 1.3.'),
    ),
    input: v.pipe(
      v.object({
        native: v.pipe(
          InputAvailabilitySchema,
          v.description('`POST /input/keys` and `POST /input/click` (robotjs).'),
        ),
        focus: v.pipe(
          InputAvailabilitySchema,
          v.description('`POST /input/focus` (koffi, Windows only).'),
        ),
      }),
      v.description(
        'Native input (docs/usage/native-input.md). When a feature is not available, its ' +
          'endpoints answer `409 INPUT_DISABLED`. Added in API 1.24.',
      ),
    ),
  }),
  v.description(
    '`GET /status`. `playwright` since API 1.1, `mcp` since 1.2, `session` since 1.3, `input` since ' +
      '1.24, `tcp.lastSpeechAt` and the services’ `lastError` since 1.33.',
  ),
);

/** `GET /api/v1/status` */
export type StatusDto = v.InferOutput<typeof StatusSchema>;
