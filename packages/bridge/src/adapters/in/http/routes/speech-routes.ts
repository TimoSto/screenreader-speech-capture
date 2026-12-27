import { errorDetail } from '@screenreader-speech-capture/shared/rules';
import { MarkerRequestSchema } from '@screenreader-speech-capture/shared';
import type { ManageSpeech } from '../../../../application/ports/in/manage-speech.js';
import type { Logger } from '../../../../application/ports/out/logger.js';
import { invalidField } from '../../../../domain/errors.js';
import type { WaitForSpeech } from '../../../../application/ports/in/wait-for-speech.js';
import {
  toLatestMarkerDto,
  toSpeechEntryDto,
  toSpeechListDto,
  toWaitResultDto,
} from '../dto/speech.js';
import { whileConnected } from '../hang-up.js';
import {
  booleanParam,
  intParam,
  lastEventId,
  sessionParam,
  stringParam,
  typed,
} from '../request.js';
import { sendJson, sendNoContent } from '../response.js';
import type { Router } from '../router.js';
import { sseFrame } from '../sse/sse-frames.js';
import type { SseHub, SseStream } from '../sse/sse-hub.js';

interface SpeechRoutesDeps {
  speech: ManageSpeech;
  waits: WaitForSpeech;
  /** The open SSE streams. */
  sse: SseHub;
  /** Throws once the server is stopping: it has already ended the open streams. */
  refuseWhileStopping: () => void;
  logger: Logger;
}

const WAIT_QUERY = ['contains', 'regex', 'normalize', 'since', 'timeoutMs', 'session'];

export function speechRoutes(router: Router, deps: SpeechRoutesDeps): void {
  const { speech, waits, sse, refuseWhileStopping, logger } = deps;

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
    .add('POST', '/markers', { body: typed(MarkerRequestSchema) }, ({ res, body }) => {
      const { label, level } = body;
      sendJson(res, 201, toSpeechEntryDto(speech.addMarker(label, level)));
    })
    .add('GET', '/markers/latest', { query: ['label', 'session'] }, ({ res, url }) => {
      const label = stringParam(url, 'label');
      if (label === undefined) throw invalidField('label', 'is required');
      sendJson(res, 200, toLatestMarkerDto(speech.latestMarker(label, sessionParam(url))));
    })
    .add('GET', '/speech/wait', { query: WAIT_QUERY }, async ({ req, res, url }) => {
      await whileConnected(
        { req, res, logger },
        'speech wait',
        (signal) =>
          waits.wait({
            contains: stringParam(url, 'contains'),
            regex: stringParam(url, 'regex'),
            normalize: booleanParam(url, 'normalize'),
            since: intParam(url, 'since'),
            timeoutMs: intParam(url, 'timeoutMs'),
            session: sessionParam(url),
            signal,
          }),
        // A timeout is an expected answer, not an error: `408` would invite clients and proxies
        // to repeat the request.
        (result) => sendJson(res, 200, toWaitResultDto(result)),
      );
    })
    .add('GET', '/speech/stream', { query: ['session'] }, ({ req, res, url }) => {
      refuseWhileStopping();
      const since = lastEventId(req);
      // The stream opens on the first event at the latest: `watch` rejects an unknown session
      // before it calls the listener, so that is still answered as a JSON error.
      let opened: SseStream | undefined;
      // `close` is emitted asynchronously, so `unwatch` is set by then, even if the replay
      // already overflowed the stream. Only a `watch` that threw leaves it unset: nothing to stop.
      let unwatch: (() => void) | undefined = undefined;
      const stream = () => (opened ??= sse.open(res, () => unwatch?.()));
      unwatch = speech.watch(
        since,
        (event) => {
          const target = stream();
          if (target.open) target.send(sseFrame(event));
        },
        {
          session: sessionParam(url),
          // The replay follows the client's reading.
          pace: () => stream().pace(),
          // The client reconnects with `Last-Event-ID` and gets the rest.
          onError: (error) => {
            logger.error(`SSE stream failed: ${errorDetail(error)}`);
            res.destroy();
          },
        },
      );
      stream();
      logger.debug('speech stream: following');
    });
}
