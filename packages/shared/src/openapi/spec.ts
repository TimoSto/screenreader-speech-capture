// The hand-written parts of docs/usage/openapi.yaml; `generate.ts` adds the schemas generated from
// the valibot schemas and writes the file (`pnpm openapi`). Edit the API's endpoints and prose here.
// `$ref`s point at `#/components/...`; a test checks that each one resolves.

import { API_VERSION } from '../api-version.js';
import { API_LIMITS } from '../rules/limits.js';

export const OPENAPI_VERSION = '3.1.0';

export const INFO = {
  title: 'screenreader-speech-capture bridge API',
  version: API_VERSION,
  summary: 'Capture what a screen reader says and read it over HTTP.',
  description: `REST + Server-Sent Events API of the bridge. \`info.version\` is the API version that
\`GET /status\` reports as \`bridge.apiVersion\` (\`<major>.<minor>\`; minor versions only add things,
with the exceptions named below).
Every answer under \`/api/v1\`, errors and streams included, also carries it in the
\`X-SR-Speech-Api-Version\` response header (since 1.22), so a client checks it on each answer
instead of asking \`GET /status\` first.
The prose reference is \`docs/usage/http-api.md\`. The types match \`packages/shared\`.

This file describes the endpoints the bridge serves today.

Changes: 1.1 added \`playwright\` to \`GET /status\`, 1.2 added \`mcp\`, 1.3 added sessions
(\`/sessions\`, \`sessionId\` on entries, the \`session\` filter and SSE event, \`session\` in the
status), 1.4 added the bridge run (\`instanceId\` and \`startedAt\` in the status, \`instanceId\`
in \`SpeechList\`, the SSE \`bridge\` event), 1.5 added \`http.allowedHosts\` to the config, the
\`FORBIDDEN\` error and \`session=none\`, 1.6 added \`restartRequired\` to the \`/config\` answers. 1.7 removed the bridge run
(\`instanceId\` and the SSE \`bridge\` event) again: \`seq\` now keeps rising across restarts. 1.8
removed settings and fields of features that don't exist yet: \`tcp.format\` (one possible
value), \`input\` in the config and the status, and the \`INPUT_DISABLED\` error code. 1.9 added \`startSeq\` to \`Session\`. 1.10 added
\`client\` to \`Session\`, the \`X-SR-Speech-Client\` request header and \`replaced\` in the
\`POST /sessions\` answer. 1.11 added \`omitted\` to the timeout answer of \`GET /speech/wait\`,
which now holds the last 1000 entries seen instead of all of them. 1.12 added the \`position\`
event of \`GET /speech/stream\` and the replay of a \`Last-Event-ID\` above every \`seq\`. 1.13
removed \`restartRequired\` again (an exception to "minor versions only add", since no client
existed): \`PUT /config\` now only saves, a setting takes effect on the next start, and \`GET\`
shows the settings in use. 1.14 added native input (\`POST /input/click\`, \`POST /input/keys\`) and
the \`INPUT_DISABLED\` error code again. 1.15 added \`outsideEntries\` to \`GET /sessions\`. 1.16 added \`DELETE /sessions\`. 1.17 added the \`session\` parameter of \`DELETE /speech\` and the
\`sessionId\` in the \`data\` of a scoped \`clear\` event. 1.18 added the \`view\` parameter of \`GET /config\`
and \`GET /config/overrides\`. 1.19 added \`capture\` to \`POST /input/click\` and \`POST /input/keys\`
(the bridge records the speech the input causes and answers \`200\` with \`InputCapture\`). 1.20
added \`GET /markers/latest\` (the newest marker with a label, for a \`since\`). 1.21 added
\`POST /input/focus\` and the \`FOCUS_FAILED\` error code. 1.22 added the \`X-SR-Speech-Api-Version\`
response header. 1.23 added \`session=active\`. 1.24 added \`input\` to \`GET /status\`. 1.25 made
requests strict (an exception to "minor versions only add", since no released client sends anything
that is now refused).

1.26 stopped input nobody waits for (an exception too): when the client of \`POST /input/click\`,
\`/input/keys\` or \`/input/focus\` closes the connection before the answer, what isn't sent yet is
cancelled, and a shutdown stops a running sequence with \`503\`. 1.27 added the \`session\`
parameter of \`POST /sessions/end\`. 1.28 added \`details.endpoint\` to the \`404\` of an
unknown endpoint. 1.29 gave session ids the start of the run as their first value, like \`seq\`,
so an id of an earlier run is a \`404\`, and marks a \`since\` of an earlier run as \`truncated\`.
1.30 added the numeric keypad to the key names of \`POST /input/keys\`. 1.31 added \`window\`,
the foreground window the input went to, to the answers of \`POST /input/click\` and
\`POST /input/keys\`: without \`capture\` they answer \`200\` with \`InputResult\` instead of \`204\`
(an exception). 1.32 added \`expectedTarget\` to \`POST /input/keys\` and the \`WRONG_WINDOW\` error
code. 1.33 added \`tcp.lastSpeechAt\` and the services' \`lastError\` to \`GET /status\`. 1.34 made
\`/input/click\`, \`/input/keys\` and \`/input/focus\` put a marker into the speech log, added \`mark\` to the first two, and moved the \`startSeq\` of their captures to that
marker. 1.35 made every \`404\` name what it didn't find in \`details\`: it added \`endpoint\` for
an unknown WebSocket path, \`target\` for a window, and \`session: "current"\` when none is current. 1.36 answers \`415\` to a body that isn't declared as JSON and \`413\`
to one over 1 MiB, instead of \`400\` (an exception). 1.37 added \`level\` to markers and
\`errorMarkers\` to sessions. 1.38 answers \`503\` instead of \`500\` to a \`PUT /config\` that
can't read or use the config file (an exception), and 1.39 also if it can't write it. 1.40
removed Playwright MCP: \`mcp\` is gone from the status, the config and the targets of
\`/input/focus\` and \`/input/keys\` (an exception: a client up to 0.16 refuses such a status). 1.41 added the
\`CONFIG_FILE_UNUSABLE\` error code: \`PUT /config\` answers \`409\` with it instead of \`503\` when the
config file can't be used or written (an exception). 1.42 reads a \`since\` above every \`seq\` from
the start in \`GET /speech\` and \`GET /speech/wait\`, as the stream does (an exception).
1.43 added \`buffer.headSeq\` to \`GET /status\` so a client can start after cleared speech.
1.44 compares \`contains\` in Unicode NFC in \`GET /speech/wait\` and applies NFC to the input
of a regular expression with \`normalize=1\`.
1.45 keeps the speech of a \`capture\` when the log is cleared or its buffer is full meanwhile, so
its \`truncated\` is always \`false\`.
1.46 added \`replace\` to \`POST /sessions\` and the \`SESSION_RUNNING\` error code for it.

Bridge and clients are released separately. Within a major version, an enum in an answer never gets
another value (error codes may: handle an unknown one by its HTTP status), and a field added to an
answer is missing from older bridges.

Nothing in a request is ignored (since 1.25): a query parameter or body field the endpoint doesn't
know, a query parameter without a value or given twice, and a body on an endpoint that takes none
answer \`400 INVALID_REQUEST\`, and nothing is done.

Every error has the same body (\`ErrorBody\`). Clients must handle unknown error codes as errors
of their HTTP status.

Every endpoint answers \`403 FORBIDDEN\` (\`Forbidden\`) when the \`Host\` header names a host the
bridge doesn't answer to, a \`POST\` / \`PUT\` / \`DELETE\` carries a foreign \`Origin\`, or a
browser sent the request for another site's page (\`Sec-Fetch-Site\` \`cross-site\` or
\`same-site\`) (\`docs/usage/security.md#host-and-origin\`).
`,
  license: {
    name: 'MIT',
  },
};

export const SERVERS = [
  {
    url: 'http://localhost:5151/api/v1',
    description: 'Bridge on this machine (default HTTP port 5151)',
  },
  {
    url: 'http://{vm}:{port}/api/v1',
    description: 'Bridge on a test VM',
    variables: {
      vm: {
        default: 'my-test-vm',
      },
      port: {
        default: '5151',
      },
    },
  },
];

export const TAGS = [
  {
    name: 'speech',
    description: 'Recorded speech and markers',
  },
  {
    name: 'sessions',
    description: 'Sessions group the speech of one test or agent task',
  },
  {
    name: 'input',
    description: 'Native mouse and keyboard input on the VM',
  },
  {
    name: 'bridge',
    description: 'Status and configuration',
  },
];

export const PATHS = {
  '/speech': {
    get: {
      tags: ['speech'],
      operationId: 'listSpeech',
      summary: 'List speech entries and markers',
      description: `Entries with \`seq > since\`, oldest first. Page through the buffer by asking again with
the last entry's \`seq\` as \`since\` while \`hasMore\` is \`true\`.

A \`since\` that isn't from this bridge run is \`truncated\` (since API 1.29): what that run
recorded is gone. That is a \`since\` before the one preceding the run's first entry, or above
every \`seq\` handed out (after the clock went back). \`0\` reads from the start and isn't.
`,
      parameters: [
        {
          $ref: '#/components/parameters/Since',
        },
        {
          name: 'limit',
          in: 'query',
          description: 'Maximum number of entries in the response.',
          schema: {
            type: 'integer',
            minimum: 1,
            maximum: API_LIMITS.list.max,
            default: API_LIMITS.list.default,
          },
        },
        {
          $ref: '#/components/parameters/Session',
        },
      ],
      responses: {
        '200': {
          description: `One page of entries. With \`session\`, \`truncated\` is only \`true\` when entries of that
session were dropped. For an ended session with no entries left in the buffer it can also be
\`true\` when only later sessions lost entries.
`,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/SpeechList',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '404': {
          $ref: '#/components/responses/SessionNotFound',
        },
      },
    },
    delete: {
      tags: ['speech'],
      operationId: 'clearSpeech',
      summary: 'Wipe the buffer, or clear one scope',
      description: `Without \`session\`, removes all entries and all ended sessions. The current session stays
current, empty. \`seq\` keeps counting. Meant for manual use: tests and agents start a session
instead.

With \`session\` (since API 1.17), removes only the entries and markers of the current session
(its \`id\` or \`current\`) or of \`none\` (the entries outside any session, also while a session is
current). The session stays current and keeps running, now with no entries. An ended session
cannot be cleared (\`INVALID_REQUEST\`): delete it with \`DELETE /sessions\`. The \`clear\` event
of \`GET /speech/stream\` then names the scope.
`,
      parameters: [
        {
          name: 'session',
          in: 'query',
          required: false,
          description:
            'Only clear this scope: the id of the current session, `current`, `active` (the current session, or everything when none is current; since 1.23) or `none`. Without it everything is wiped.',
          schema: {
            oneOf: [
              { type: 'integer', minimum: 1 },
              { type: 'string', enum: ['current', 'active', 'none'] },
            ],
          },
        },
      ],
      responses: {
        '204': {
          description: 'Cleared.',
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '404': {
          $ref: '#/components/responses/SessionNotFound',
        },
      },
    },
  },
  '/speech/wait': {
    get: {
      tags: ['speech'],
      operationId: 'waitForSpeech',
      summary: 'Wait for a matching speech entry (long-poll)',
      description: `Waits for the first speech entry with \`seq > since\` that matches, including one that is
already in the buffer. Exactly one of \`contains\` and \`regex\` is required. Markers never
match. Closing the request stops the wait. A \`since\` of another bridge run (an earlier one, or
above every \`seq\`, since API 1.42) searches this run from its start: the answer doesn't say
that speech is gone.

Answers \`200\` both on a match and on timeout; \`matched\` tells them apart. A timeout is an
expected answer, not an error (a \`408\` would make browsers and proxies repeat the
request).
`,
      parameters: [
        {
          name: 'contains',
          in: 'query',
          description:
            'Substring to look for. Both texts are compared in Unicode NFC (since API 1.44).',
          schema: {
            type: 'string',
            minLength: 1,
          },
          example: 'Submit, button',
        },
        {
          name: 'regex',
          in: 'query',
          description: `Regular expression (JavaScript syntax, \`u\` flag) to look for, instead of \`contains\`. At most ${API_LIMITS.wait.regexLength} characters. It runs on every new entry, so a pattern that backtracks badly (\`(a+)+$\`) is slow and holds up the capture while it runs.`,
          schema: {
            type: 'string',
            minLength: 1,
            maxLength: API_LIMITS.wait.regexLength,
          },
          example: '^Submit',
        },
        {
          name: 'normalize',
          in: 'query',
          description:
            'Ignore case and extra whitespace. Regular expressions then run on lowercased text in Unicode NFC (since API 1.44) with whitespace collapsed and trimmed. The pattern and the returned entry are unchanged.',
          schema: {
            type: 'string',
            enum: ['1', 'true', '0', 'false'],
          },
        },
        {
          $ref: '#/components/parameters/Since',
        },
        {
          name: 'timeoutMs',
          in: 'query',
          description:
            'How long to wait, counted from when the speech already buffered has been looked through, so even `0` finds a match there.',
          schema: {
            type: 'integer',
            minimum: 0,
            maximum: API_LIMITS.wait.timeoutMs.max,
            default: API_LIMITS.wait.timeoutMs.default,
          },
        },
        {
          $ref: '#/components/parameters/Session',
        },
      ],
      responses: {
        '200': {
          description: `The matching entry, or on timeout the last ${API_LIMITS.wait.seen} entries seen after \`since\` and how many earlier ones were left out.`,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/WaitResult',
              },
              examples: {
                matched: {
                  summary: 'A match',
                  value: {
                    matched: true,
                    entry: {
                      seq: 42,
                      kind: 'speech',
                      text: 'Submit, button',
                      receivedAt: '2026-11-07T14:03:13.012Z',
                      source: 'tcp',
                      voice: 'ssc5000',
                      connectionId: 3,
                    },
                  },
                },
                timeout: {
                  summary: 'No match in time',
                  value: {
                    matched: false,
                    entries: [
                      {
                        seq: 41,
                        kind: 'speech',
                        text: 'Name, edit',
                        receivedAt: '2026-11-07T14:03:12.345Z',
                        source: 'tcp',
                        voice: 'ssc5000',
                        connectionId: 3,
                      },
                    ],
                    omitted: 0,
                  },
                },
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '404': {
          $ref: '#/components/responses/SessionNotFound',
        },
        '503': {
          $ref: '#/components/responses/ServiceUnavailable',
        },
      },
    },
  },
  '/speech/stream': {
    get: {
      tags: ['speech'],
      operationId: 'streamSpeech',
      summary: 'Stream new entries (Server-Sent Events)',
      description: `One \`entry\` event per new entry, with the event \`id\` set to its \`seq\` and the entry as
JSON \`data\`. After a clear, a \`clear\` event with \`data: {}\`; after a clear of one scope (\`DELETE /speech?session=\`, since API 1.17) its \`data\` is
\`{"sessionId": 3}\` (\`null\` for the entries outside sessions), and only the entries of that scope are gone. When a session starts or
ends, a \`session\` event with the \`Session\` as \`data\` and no \`id\`. With \`session\`, only
that session's \`entry\` events are sent; \`session\` events always are, and \`clear\` events unless they only cleared another scope. A
\`: ping\` comment every 15 s keeps the connection open.

A stream opened without \`Last-Event-ID\` starts with a \`position\` event (\`data: {}\`, since
API 1.12), whose \`id\` is the highest \`seq\` handed out so far (the one before the first entry's, if
there is none yet; it counts entries dropped or cleared). A client that
remembers it reconnects with it as \`Last-Event-ID\`, so what was said before its first
entry is replayed too. Every entry that follows has a higher \`seq\`. Clients that don't
know the event ignore it.

A reconnect with \`Last-Event-ID\` first gets the buffered entries after that \`seq\`, then
the live ones, with no entry missed or repeated in between (a \`clear\` sent while
disconnected is not repeated). If some of the missed entries
were already dropped because the buffer was full, a \`truncated\` event with \`data: {}\`
comes before them. \`seq\` keeps rising across bridge restarts, so a reconnect goes on into the
new run, also with a \`truncated\` event first (since API 1.29): what the old run still recorded
is gone. A \`Last-Event-ID\` above every \`seq\` the bridge has handed out (after the clock went
back) gets \`truncated\`, then the whole buffer (since API 1.12). Until an entry of the new run
arrives, every reconnect says \`truncated\` again. The replay follows the client's reading speed. If entries are dropped
while it runs, another \`truncated\` event comes at that point, and a \`clear\` or \`session\`
event that happens meanwhile comes between the replayed entries.

A client that stops reading live events is disconnected once more than 1 MiB is waiting for
it. It reconnects with \`Last-Event-ID\`.

\`\`\`
id: 41
event: position
data: {}

id: 42
event: entry
data: {"seq":42,"kind":"speech","text":"Submit, button",...}

event: clear
data: {}

event: truncated
data: {}

event: session
data: {"id":7,"name":"checkout test","run":null,...}
\`\`\`
`,
      parameters: [
        {
          $ref: '#/components/parameters/Session',
        },
        {
          name: 'Last-Event-ID',
          in: 'header',
          description: '`seq` of the last entry received before a reconnect.',
          schema: {
            type: 'integer',
            minimum: 0,
          },
        },
      ],
      responses: {
        '200': {
          description: 'The event stream. It stays open until the client or the bridge closes it.',
          content: {
            'text/event-stream': {
              schema: {
                type: 'string',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '404': {
          $ref: '#/components/responses/SessionNotFound',
        },
        '503': {
          $ref: '#/components/responses/ServiceUnavailable',
        },
      },
    },
  },
  '/markers': {
    post: {
      tags: ['speech'],
      operationId: 'addMarker',
      summary: 'Insert a marker into the timeline',
      description: `The body must be sent as \`application/json\` (\`400\` with \`field: content-type\` otherwise),
so a web page can't add markers cross-origin without a CORS preflight. At most 1 MiB.
`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/MarkerRequest',
            },
          },
        },
      },
      responses: {
        '201': {
          description: 'The new marker entry.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/SpeechEntry',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
      },
    },
  },
  '/markers/latest': {
    get: {
      tags: ['speech'],
      operationId: 'latestMarker',
      summary: 'Find the newest marker with a label',
      description: `The newest marker whose text is \`label\` (since API 1.20), so a caller that only knows the label it
marked a step with can read from there: pass the marker's \`seq\` as \`since\`. The label is
trimmed and compared exactly. \`null\` when the scope has no such marker, also when it was
dropped from the full buffer or cleared.
`,
      parameters: [
        {
          name: 'label',
          in: 'query',
          required: true,
          description: `The marker text to look for: not empty, at most ${API_LIMITS.markerLength} characters (trimmed).`,
          schema: {
            type: 'string',
            minLength: 1,
            maxLength: API_LIMITS.markerLength,
          },
        },
        {
          $ref: '#/components/parameters/Session',
        },
      ],
      responses: {
        '200': {
          description: 'The marker, or `null`.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/LatestMarker',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '404': {
          $ref: '#/components/responses/SessionNotFound',
        },
      },
    },
  },
  '/input/click': {
    post: {
      tags: ['input'],
      operationId: 'click',
      summary: 'Click at a screen point',
      description: `Sends a native mouse click, to give a window the focus (\`docs/usage/native-input.md\`). The answer names the window that was in front before the click (since 1.31, \`docs/usage/native-input.md#which-window-received-the-input\`). Since 1.26, a click still queued when the client closes the connection isn't sent. With \`capture\` (since 1.19), also records the speech the click causes (\`docs/usage/native-input.md#capturing-the-speech-an-input-causes\`). Since 1.34, puts a marker into the speech log before the click unless \`mark\` is \`false\` (\`docs/usage/native-input.md#markers-in-the-speech-log\`). The body must be sent as \`application/json\`.
`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/ClickRequest',
            },
          },
        },
      },
      responses: {
        '200': {
          description:
            'The input was sent. With `capture`: `InputCapture`, with the speech it caused; ' +
            'without: `InputResult`.',
          content: {
            'application/json': {
              schema: {
                anyOf: [
                  {
                    $ref: '#/components/schemas/InputCapture',
                  },
                  {
                    $ref: '#/components/schemas/InputResult',
                  },
                ],
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '409': {
          $ref: '#/components/responses/InputDisabled',
        },
        '503': {
          $ref: '#/components/responses/ServiceUnavailable',
        },
      },
    },
  },
  '/input/keys': {
    post: {
      tags: ['input'],
      operationId: 'sendKeys',
      summary: 'Send key presses',
      description: `Presses one chord or a sequence of chords in the focused window (\`docs/usage/native-input.md#key-names\`), which the answer names (since 1.31, \`docs/usage/native-input.md#which-window-received-the-input\`). Requests are queued, so two requests never interleave. Since 1.26, a client that closes the connection before the answer cancels what isn't sent: a queued request is dropped, a sequence stops between two chords; a \`503\` or \`500\` can follow a partly sent sequence (\`docs/usage/native-input.md#when-the-client-gives-up\`). With \`capture\` (since 1.19), also records the speech the keys cause (\`docs/usage/native-input.md#capturing-the-speech-an-input-causes\`). With \`expectedTarget\` (since 1.32), the keys are only sent while a window of that browser is in front (\`docs/usage/native-input.md#requiring-a-target-window\`). Since 1.34, puts one marker into the speech log before the first chord unless \`mark\` is \`false\` (\`docs/usage/native-input.md#markers-in-the-speech-log\`). The body must be sent as \`application/json\`.
`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/KeysRequest',
            },
          },
        },
      },
      responses: {
        '200': {
          description:
            'The input was sent. With `capture`: `InputCapture`, with the speech it caused; ' +
            'without: `InputResult`.',
          content: {
            'application/json': {
              schema: {
                anyOf: [
                  {
                    $ref: '#/components/schemas/InputCapture',
                  },
                  {
                    $ref: '#/components/schemas/InputResult',
                  },
                ],
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '409': {
          $ref: '#/components/responses/KeysRefused',
        },
        '503': {
          $ref: '#/components/responses/ServiceUnavailable',
        },
      },
    },
  },
  '/input/focus': {
    post: {
      tags: ['input'],
      operationId: 'focusWindow',
      summary: 'Bring a browser window to the front',
      description: `Makes a window of a browser the bridge started (one the Playwright server launched) the foreground window, so the screen reader reads it and native keys reach it (since 1.21, \`docs/usage/native-input.md#bringing-the-browser-to-the-front\`). The bridge looks for visible top-level windows of the service's process tree, front to back; with \`title\`, only one whose title contains it (it waits up to ${API_LIMITS.input.focusTitleWaitMs / 1000} seconds for the title, which the browser updates a moment after \`document.title\` changes). Runs in the input queue (since 1.26, not if the client closed the connection before its turn). Since 1.34, a focus that worked puts a marker into the speech log (\`docs/usage/native-input.md#markers-in-the-speech-log\`). Windows only. The body must be sent as \`application/json\`.
`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/FocusRequest',
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'The window that is now in front.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/FocusedWindow',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '404': {
          description:
            "No such window: the service is not running, has not opened a browser yet, or no window title contains `title`. `error.details.target` is the request's (since 1.35).",
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/ErrorBody',
              },
              example: {
                error: {
                  code: 'NOT_FOUND',
                  message: 'The Playwright server is not running',
                  details: {
                    target: 'playwright',
                  },
                },
              },
            },
          },
        },
        '409': {
          description:
            '`INPUT_DISABLED`: the bridge cannot manage windows here (not Windows, or `koffi` could not be loaded). `FOCUS_FAILED`: Windows refused to bring the window to the front.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/ErrorBody',
              },
            },
          },
        },
        '503': {
          $ref: '#/components/responses/ServiceUnavailable',
        },
      },
    },
  },
  '/sessions': {
    delete: {
      tags: ['sessions'],
      operationId: 'deleteSession',
      summary: 'Delete an ended session',
      description:
        'Removes an ended session and its entries from the buffer (since API 1.16). The current session cannot be deleted: end it first (`INVALID_REQUEST`), and neither can `none` (the entries outside sessions; use `DELETE /speech` to wipe everything). A session that is already gone (its entries were all dropped) is not an error. Publishes no event.',
      parameters: [
        {
          name: 'session',
          in: 'query',
          required: true,
          description: 'The `id` of the ended session to delete.',
          schema: {
            type: 'integer',
            minimum: 1,
          },
        },
      ],
      responses: {
        '204': {
          description: 'Deleted.',
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '404': {
          $ref: '#/components/responses/SessionNotFound',
        },
      },
    },
    get: {
      tags: ['sessions'],
      operationId: 'listSessions',
      summary: 'List the sessions',
      description:
        'The current session and the ended ones that still have entries in the buffer, newest first, ' +
        'and the number of entries outside any session (`outsideEntries`, since API 1.15).',
      responses: {
        '200': {
          description: 'The sessions.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/SessionList',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
      },
    },
    post: {
      tags: ['sessions'],
      operationId: 'startSession',
      summary: 'Start a session',
      description: `The new session becomes current and the previous one ends. Every entry recorded while it
is current, markers included, gets its \`sessionId\`. The body must be sent as
\`application/json\`. Starting while another client's session is current (by
\`X-SR-Speech-Client\`) is not refused: the bridge logs a warning and answers with that
session in \`replaced\`. With \`replace: false\` (since API 1.46) a session that is current, whoever
started it, is left alone, and the answer is \`409 SESSION_RUNNING\`.
`,
      parameters: [
        {
          $ref: '#/components/parameters/Client',
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/StartSessionRequest',
            },
          },
        },
      },
      responses: {
        '201': {
          description: 'The new session, and the session of another client it ended, if any.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/StartSessionResponse',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '409': {
          description:
            '`SESSION_RUNNING`: the request has `replace: false` and a session is current (`details.session`, its `id`). Nothing was started or ended. Since API 1.46.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/ErrorBody',
              },
            },
          },
        },
      },
    },
  },
  '/sessions/end': {
    post: {
      tags: ['sessions'],
      operationId: 'endSession',
      summary: 'End the current session',
      description:
        "Entries after this have `sessionId` `null`. Does nothing if no session is current. Ending another client's session (by `X-SR-Speech-Client`) is logged as a warning. With `session` (since API 1.27), ends only that session: if another one or none is current, nothing happens, and the answer says so. That is how a client ends only its own session. Session ids are not given out again after a restart (since API 1.29): the id of an earlier run answers `404`.",
      parameters: [
        {
          name: 'session',
          in: 'query',
          required: false,
          description:
            'End the current session only if it has this `id` (since API 1.27). A bridge before 1.25 ignores it and ends whatever is current; 1.25 and 1.26 answer `400`.',
          schema: {
            type: 'integer',
            minimum: 1,
          },
        },
        {
          $ref: '#/components/parameters/Client',
        },
      ],
      responses: {
        '200': {
          description: 'With `session`: what was ended.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/EndSessionResponse',
              },
            },
          },
        },
        '204': {
          description: 'Without `session`: ended (or none was current).',
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
        '404': {
          $ref: '#/components/responses/SessionNotFound',
        },
      },
    },
  },
  '/status': {
    get: {
      tags: ['bridge'],
      operationId: 'getStatus',
      summary: 'Bridge state, versions, TCP connections, buffer and child services',
      responses: {
        '200': {
          description: 'The current status.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/Status',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
      },
    },
  },
  '/config/overrides': {
    get: {
      tags: ['bridge'],
      operationId: 'getConfigOverrides',
      summary: 'The settings a flag or variable sets',
      description: `The settings that a flag or an environment variable sets at startup, with what sets each
(since 1.18). They win over the config file on every start, so changing them with \`PUT /config\`
has no effect until the flag or variable is removed. A UI shows these fields as read-only.
`,
      responses: {
        '200': {
          description: 'The overridden settings, empty if there are none.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/ConfigOverrides',
              },
              example: {
                overrides: {
                  'tcp.port': '--tcp-port',
                },
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
      },
    },
  },
  '/config': {
    get: {
      tags: ['bridge'],
      operationId: 'getConfig',
      summary: 'The active or the saved configuration',
      description: `By default the active configuration: defaults, then the config file, then flags and
environment variables, as in use. It does not change while the bridge runs. \`view=saved\` answers
with the configuration the next start will use, as \`PUT\` does (since 1.18): the config file as it
is now, with the flags and environment variables of this start on top. While the file can't be read
or has an invalid setting, it answers with what was last read or saved. A setting that differs between the two needs a restart; one
listed by \`GET /config/overrides\` is still overridden then.
`,
      parameters: [
        {
          $ref: '#/components/parameters/ConfigView',
        },
      ],
      responses: {
        '200': {
          description: 'The configuration.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/Config',
              },
            },
          },
        },
        '400': {
          $ref: '#/components/responses/InvalidRequest',
        },
      },
    },
    put: {
      tags: ['bridge'],
      operationId: 'updateConfig',
      summary: 'Change settings in the config file, for the next start',
      description: `Takes any subset of the configuration. The whole patch is checked first, then saved to the
config file (only the file's own settings plus the patch, never values from flags or
environment variables). The running bridge keeps its settings: they take effect on the next
start. A flag or environment variable still wins then (the bridge log warns about it).

The patch is applied to the config file as it is now, so changes made to the file since the start
stay. A file that can't be read or is invalid, or can't be written, refuses the save:
\`409 CONFIG_FILE_UNUSABLE\` with the reason (since 1.41; \`503\` before). A changed \`tcp.host\` or
\`http.host\` must be an address this machine can listen on (\`400\` naming the field otherwise).

The body must be \`application/json\` (\`400\` with \`field: content-type\` otherwise).
`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/ConfigPatch',
            },
            example: {
              tcp: {
                port: 4450,
              },
              log: {
                level: 'debug',
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'The configuration the next start will use.',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/Config',
              },
            },
          },
        },
        '400': {
          description: `Invalid or unknown setting, a host this machine can't listen on, or a body that is not JSON. \`error.details.field\` names it.
`,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/ErrorBody',
              },
              example: {
                error: {
                  code: 'INVALID_REQUEST',
                  message: 'tcp.port: port 5151 is already used by http.port',
                  details: {
                    field: 'tcp.port',
                  },
                },
              },
            },
          },
        },
        '409': {
          description: `The config file can't be read, is not valid JSON, has an invalid setting or can't be written (since 1.41). The message says why. Sending the request again fails until the cause is fixed.`,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/ErrorBody',
              },
              example: {
                error: {
                  code: 'CONFIG_FILE_UNUSABLE',
                  message:
                    'Invalid setting in the config file C:\\Users\\me\\config.json: tcp.port: must be a whole number from 0 to 65535',
                  details: {
                    file: 'C:\\Users\\me\\config.json',
                    field: 'tcp.port',
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

export const PARAMETERS = {
  Since: {
    name: 'since',
    in: 'query',
    description:
      'Only entries with `seq` greater than this. One from an earlier bridge run, or above every `seq` handed out (since API 1.42), reads the current run from its start.',
    schema: {
      type: 'integer',
      minimum: 0,
      default: 0,
    },
  },
  Session: {
    name: 'session',
    in: 'query',
    description: `Only entries of this session: its \`id\`, \`current\` for the session that is current
when the request arrives (it is not followed to later sessions), \`active\` for the same or,
when no session is current, every entry instead of a 404 (since 1.23), or \`none\` for the
entries recorded outside any session (\`sessionId: null\`, since 1.5). On \`DELETE /speech\`,
\`active\` without a current session clears everything.
`,
    schema: {
      oneOf: [
        {
          type: 'integer',
          minimum: 1,
        },
        {
          type: 'string',
          enum: ['current', 'active', 'none'],
        },
      ],
    },
  },
  ConfigView: {
    name: 'view',
    in: 'query',
    description: `\`active\` (default): the configuration in use. \`saved\`: the configuration the next start
will use (since 1.18).
`,
    schema: {
      type: 'string',
      enum: ['active', 'saved'],
      default: 'active',
    },
  },
  Client: {
    name: 'X-SR-Speech-Client',
    in: 'header',
    required: false,
    description: `Names the client (the library sends \`<host> pid <process id>\`, the CLI \`<host> cli\`), so the bridge can warn when one client ends or replaces another one's session. Trimmed, at most ${API_LIMITS.sessionLabelLength} characters. Added in API 1.10.`,
    schema: {
      type: 'string',
      maxLength: API_LIMITS.sessionLabelLength,
    },
  },
};

export const RESPONSES = {
  SessionNotFound: {
    description:
      '`session=current` while no session is current, or a session id this bridge run never gave out. `error.details.session` is `current` (since 1.35) or the id.',
    content: {
      'application/json': {
        schema: {
          $ref: '#/components/schemas/ErrorBody',
        },
        example: {
          error: {
            code: 'NOT_FOUND',
            message: 'No session is current',
            details: {
              session: 'current',
            },
          },
        },
      },
    },
  },
  InvalidRequest: {
    description:
      'Bad query or body, also anything the endpoint would not read (since API 1.25). `error.details.field` names the parameter or field, or `body` or `query`.',
    content: {
      'application/json': {
        schema: {
          $ref: '#/components/schemas/ErrorBody',
        },
        example: {
          error: {
            code: 'INVALID_REQUEST',
            message: `limit: must be an integer from 1 to ${API_LIMITS.list.max}`,
            details: {
              field: 'limit',
            },
          },
        },
      },
    },
  },
  InputDisabled: {
    description:
      'Native input is not available: the bridge could not load `@jitsi/robotjs` (for example outside Windows), or, for the keys `numpadEnter` and `numpadDivide` only, `koffi`. `error.message` names the reason.',
    content: {
      'application/json': {
        schema: {
          $ref: '#/components/schemas/ErrorBody',
        },
        example: {
          error: {
            code: 'INPUT_DISABLED',
            message: 'Native input is not available: @jitsi/robotjs could not be loaded',
          },
        },
      },
    },
  },
  KeysRefused: {
    description:
      '`INPUT_DISABLED`: native input is not available (see the `InputDisabled` response of `POST /input/click`). `WRONG_WINDOW` (since 1.32, only with `expectedTarget`): a window of that browser was not in front, or the bridge could not tell.',
    content: {
      'application/json': {
        schema: {
          allOf: [
            {
              $ref: '#/components/schemas/ErrorBody',
            },
            {
              type: 'object',
              properties: {
                error: {
                  type: 'object',
                  // Only `WRONG_WINDOW` has details here.
                  properties: {
                    details: {
                      $ref: '#/components/schemas/WrongWindowDetails',
                    },
                  },
                },
              },
            },
          ],
        },
        example: {
          error: {
            code: 'WRONG_WINDOW',
            message:
              '0 of 1 chords sent: the window in front ("Windows PowerShell", pid 812) does not belong to the browser of the Playwright server',
            details: {
              expectedTarget: 'playwright',
              sentChords: 0,
              totalChords: 1,
              window: { title: 'Windows PowerShell', pid: 812 },
            },
          },
        },
      },
    },
  },
  Forbidden: {
    description:
      'Foreign `Host` header, `Origin` or `Sec-Fetch-Site` (DNS rebinding and cross-site protection).',
    content: {
      'application/json': {
        schema: {
          $ref: '#/components/schemas/ErrorBody',
        },
        example: {
          error: {
            code: 'FORBIDDEN',
            message:
              'Host "rebind.example" is not allowed. Use the bridge\'s IP address, or add the name to http.allowedHosts (--allowed-hosts)',
            details: {
              host: 'rebind.example',
            },
          },
        },
      },
    },
  },
  ServiceUnavailable: {
    description: 'The bridge is shutting down.',
    content: {
      'application/json': {
        schema: {
          $ref: '#/components/schemas/ErrorBody',
        },
      },
    },
  },
};
