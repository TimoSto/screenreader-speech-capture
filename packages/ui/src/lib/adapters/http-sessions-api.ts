import type { SessionListDto, StartSessionResponseDto } from '@screenreader-speech-capture/shared';
import type { RouteAnswers } from '#lib/core/routes.js';
import type { SessionsApi } from '#lib/core/sessions.js';
import { routeJson, routeRequest } from './route-request.js';

/** Reads and changes the sessions through the UI's own sessions routes (`url` includes the base path). */
export class HttpSessionsApi implements SessionsApi {
  readonly #url: string;

  constructor(url: string) {
    this.#url = url;
  }

  list(): Promise<SessionListDto> {
    return routeJson<RouteAnswers['GET /api/sessions']>(this.#url);
  }

  start(name: string, run: string | null): Promise<StartSessionResponseDto> {
    return routeJson<RouteAnswers['POST /api/sessions']>(this.#url, {
      method: 'POST',
      body: { name, run },
    });
  }

  async end(id: number): Promise<void> {
    await routeRequest(`${this.#url}/${id}/end`, { method: 'POST' });
  }

  async delete(id: number): Promise<void> {
    await routeRequest(`${this.#url}/${id}`, { method: 'DELETE' });
  }
}
