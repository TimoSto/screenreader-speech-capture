import { MarkerRequestSchema } from '@screenreader-speech-capture/shared';
import type { SpeechUseCases } from '../../../../application/ports/in/speech.js';
import type { Logger } from '../../../../application/ports/out/logger.js';
import { invalidField } from '../../../../domain/errors.js';
import type {
  WaitForSpeech,
  WaitResult,
} from '../../../../application/ports/in/wait-for-speech.js';
import {
  toLatestMarkerDto,
  toSpeechEntryDto,
  toSpeechListDto,
  toWaitResultDto,
} from '../dto/speech.js';
import { hangUpSignal } from '../hang-up.js';
import {
  booleanParam,
  intParam,
  lastEventId,
  sessionParam,
  stringParam,
  typedBody,
} from '../request.js';
import { sendJson, sendNoContent } from '../response.js';
import type { Router } from '../router.js';
import { sseFrame } from '../sse/sse-frames.js';
import type { SseHub, SseStream } from '../sse/sse-hub.js';

interface SpeechRoutesDeps {
  speech: SpeechUseCases;
  waits: WaitForSpeech;
  /** The open SSE streams. */
  sse: SseHub;
  logger: Logger;
}

const WAIT_QUERY = ['contains', 'regex', 'normalize', 'since', 'timeoutMs', 'session'];

export function speechRoutes(router: Router, deps: SpeechRoutesDeps): void {
  const { speech, waits, sse, logger } = deps;

  router
    .add('GET', '/speech', { query: ['since', 'limit', 'session'] }, ({ res, url }) => {
      const page = speech.list({
        since: intParam(url, 'since'),
        limit: intParam(url, 'limit'),
        session: sessionParam(url),
      });
      sendJson(res, 200, toSpeechListDto(page));
    })
    .add('DELETE', '/speech', { query: ['session'] }, ({ res, url }) => {
      speech.clear(sessionParam(url));
      sendNoContent(res);
    })
    .add('POST', '/markers', { body: MarkerRequestSchema }, ({ res, body }) => {
      const { label } = typedBody(MarkerRequestSchema, body);
      sendJson(res, 201, toSpeechEntryDto(speech.addMarker(label)));
    })
    .add('GET', '/markers/latest', { query: ['label', 'session'] }, ({ res, url }) => {
      const label = stringParam(url, 'label');
      if (label === undefined) throw invalidField('label', 'is required');
      sendJson(res, 200, toLatestMarkerDto(speech.latestMarker(label, sessionParam(url))));
    })
    .add('GET', '/speech/wait', { query: WAIT_QUERY }, async ({ req, res, url }) => {
      // The client went away before the answer: stop waiting.
      const signal = hangUpSignal(req, res);
      signal.addEventListener(
        'abort',
        () => logger.debug('speech wait: the client hung up before the answer'),
        { once: true },
      );
      let result: WaitResult;
      try {
        result = await waits.wait({
          contains: stringParam(url, 'contains'),
          regex: stringParam(url, 'regex'),
          normalize: booleanParam(url, 'normalize'),
          since: intParam(url, 'since'),
          timeoutMs: intParam(url, 'timeoutMs'),
          session: sessionParam(url),
          signal,
        });
      } catch (error) {
        // Nobody left to answer, and a client hanging up is not an error.
        if (signal.aborted) return;
        throw error;
      }
      // A timeout is an expected answer, not an error: `408` would invite clients and proxies
      // to repeat the request.
      sendJson(res, 200, toWaitResultDto(result));
    })
    .add('GET', '/speech/stream', { query: ['session'] }, ({ req, res, url }) => {
      const since = lastEventId(req);
      // The stream opens on the first event at the latest: `watch` rejects an unknown session
      // before it calls the listener, so that is still answered as a JSON error.
      let opened: SseStream | undefined;
      // `close` is emitted asynchronously, so `unwatch` is set by then, even if the replay
      // already overflowed the stream.
      const stream = () => (opened ??= sse.open(res, () => unwatch()));
      const unwatch = speech.watch(
        since,
        (event) => {
          const target = stream();
          if (target.open) target.send(sseFrame(event));
        },
        {
          session: sessionParam(url),
          // The replay follows the client's reading and lets speech capture run in between.
          pace: () => stream().pace(),
          // The client reconnects with `Last-Event-ID` and gets the rest.
          onError: (error) => {
            logger.error(`SSE replay failed: ${String(error)}`);
            res.destroy();
          },
        },
      );
      stream();
    });
}
