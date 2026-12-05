// What an API test uses: the requests of e2e/support/api.ts and the helpers that need Vitest.
import fs from 'node:fs/promises';
import {
  AnyErrorBodySchema,
  API_PREFIX,
  SessionSchema,
  SpeechEntrySchema,
  type DtoSchema,
  type SpeechListDto,
} from '@screenreader-speech-capture/shared';
import { expect, onTestFinished, vi } from 'vitest';
import { checked, getSpeech, read, type SessionScope } from '../support/api.js';
import { startBridge, type BridgeOptions, type BridgeProcess } from '../support/bridge-process.js';
import { openSse } from '../support/sse.js';

export {
  getStatus,
  getConfig,
  getOverrides,
  putConfig,
  updateConfig,
  getSpeech,
  waitRequest,
  addMarker,
  latestMarker,
  startSession,
  endSession,
  endSessionById,
  listSessions,
  deleteSession,
  clearSpeech,
  pressKeys,
  captureKeys,
  click,
  focusRequest,
  type SessionScope,
} from '../support/api.js';

/** Stops `bridge` after the test. */
function stopAfterTest(bridge: BridgeProcess): BridgeProcess {
  onTestFinished(() => bridge.stop());
  return bridge;
}

/** A bridge that is stopped after the test. */
export async function startTestBridge(options?: BridgeOptions): Promise<BridgeProcess> {
  return stopAfterTest(await startBridge(options));
}

/** Restarts `bridge` with the same files; the new one is stopped after the test. */
export async function restartTestBridge(bridge: BridgeProcess): Promise<BridgeProcess> {
  return stopAfterTest(await bridge.restart());
}

/** An answer with `status` and the API's error body with `code`. Returns the error. */
export async function expectError(response: Response, status: number, code: string) {
  const { error } = await read(response, status, AnyErrorBodySchema);
  expect(error.code).toBe(code);
  return error;
}

/**
 * `GET /speech/stream`, closed after the test. `next` gives the next event with its data parsed;
 * the data of `entry` and `session` events matches the contract.
 */
export async function openSpeechStream(
  bridge: BridgeProcess,
  options: { lastEventId?: number; session?: SessionScope } = {},
) {
  const { lastEventId, session } = options;
  const query = session === undefined ? '' : `?session=${session}`;
  const stream = await openSse(
    `${bridge.url}${API_PREFIX}/speech/stream${query}`,
    lastEventId === undefined ? {} : { lastEventId: String(lastEventId) },
  );
  onTestFinished(() => stream.close());
  expect(stream.response.status).toBe(200);
  expect(stream.response.headers.get('content-type')).toContain('text/event-stream');
  const next = async () => {
    const { event, id, data } = await stream.next();
    const json: unknown = JSON.parse(data);
    const schemas: Partial<Record<string, DtoSchema>> = {
      entry: SpeechEntrySchema,
      session: SessionSchema,
    };
    const schema = schemas[event];
    return {
      event,
      id: id === undefined ? undefined : Number(id),
      data: schema ? checked(schema, json) : json,
    };
  };
  return {
    next,
    /** The next `count` events. */
    take: async (count: number) => {
      const events = [];
      while (events.length < count) events.push(await next());
      return events;
    },
    close: () => stream.close(),
  };
}

/**
 * Capture is asynchronous: reads until `text` is there and returns that page. Wait for the last
 * line a connection sent, then the lines before it are recorded too.
 */
export function waitForSpeech(bridge: BridgeProcess, text: string): Promise<SpeechListDto> {
  return vi.waitFor(
    async () => {
      const page = await getSpeech(bridge);
      expect(page.entries.map((entry) => entry.text)).toContain(text);
      return page;
    },
    { timeout: 5_000 },
  );
}

/** Resolves once the bridge's log file contains `text`; for debug lines, start it at that level. */
export async function waitForLog(bridge: BridgeProcess, text: string): Promise<void> {
  await vi.waitFor(async () => expect(await fs.readFile(bridge.logFile, 'utf8')).toContain(text), {
    timeout: 4000,
  });
}
