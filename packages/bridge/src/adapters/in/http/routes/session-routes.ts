import { StartSessionRequestSchema } from '@screenreader-speech-capture/shared';
import type { ManageSessions } from '../../../../application/ports/in/manage-sessions.js';
import {
  toEndSessionResponseDto,
  toSessionListDto,
  toStartSessionResponseDto,
} from '../dto/session.js';
import { invalidField } from '../../../../domain/errors.js';
import { clientHeader, nullableStringField, sessionParam, stringField } from '../request.js';
import { sendJson, sendNoContent } from '../response.js';
import type { Router } from '../router.js';

interface SessionRoutesDeps {
  sessions: ManageSessions;
}

/** `POST /sessions`, `POST /sessions/end`, `DELETE /sessions`, `GET /sessions` (docs/usage/http-api.md#endpoints). */
export function sessionRoutes(router: Router, { sessions }: SessionRoutesDeps): void {
  router
    .add('POST', '/sessions', { body: StartSessionRequestSchema }, ({ req, res, body }) => {
      const name = stringField(body, 'name');
      const run = nullableStringField(body, 'run');
      const client = clientHeader(req);
      sendJson(res, 201, toStartSessionResponseDto(sessions.start({ name, run, client })));
    })
    .add('POST', '/sessions/end', { query: ['session'] }, ({ req, res, url }) => {
      const session = sessionParam(url);
      if (session !== undefined && typeof session !== 'number') {
        throw invalidField('session', 'must be a session id');
      }
      const ended = sessions.end(clientHeader(req), session);
      // Only a request that names a session learns whether it was ended.
      if (session === undefined) sendNoContent(res);
      else sendJson(res, 200, toEndSessionResponseDto(ended));
    })
    .add('DELETE', '/sessions', { query: ['session'] }, ({ res, url }) => {
      const session = sessionParam(url);
      if (typeof session !== 'number') {
        throw invalidField('session', 'must be the id of an ended session');
      }
      sessions.delete(session);
      sendNoContent(res);
    })
    .add('GET', '/sessions', {}, ({ res }) => {
      sendJson(res, 200, toSessionListDto(sessions.list()));
    });
}
