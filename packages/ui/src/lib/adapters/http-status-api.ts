import type { StatusDto } from '@screenreader-speech-capture/shared';
import type { RouteAnswers } from '#lib/core/routes.js';
import type { StatusApi } from '#lib/core/status.js';
import { routeJson } from './route-request.js';

/** Reads the bridge status through the UI's own status route (`url` includes the base path). */
export class HttpStatusApi implements StatusApi {
  readonly #url: string;

  constructor(url: string) {
    this.#url = url;
  }

  fetch(): Promise<StatusDto> {
    return routeJson<RouteAnswers['GET /api/status']>(this.#url);
  }
}
