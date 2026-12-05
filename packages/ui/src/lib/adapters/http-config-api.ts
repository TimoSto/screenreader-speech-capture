import type { ConfigDto, ConfigPatchDto } from '@screenreader-speech-capture/shared';
import { SettingRejected, type ConfigApi, type ConfigState } from '#lib/core/config.js';
import type { RouteAnswers } from '#lib/core/routes.js';
import { routeJson, type RouteError } from './route-request.js';

/** A refused save rejects with the bridge's reason (and the setting, if the bridge names one). */
const rejection = (error: RouteError | null, status: number): Error =>
  error === null
    ? new Error(`The request answered ${status}`)
    : new SettingRejected(error.message, error.field);

/** Reads and saves the configuration through the UI's own config route (`url` includes the base path). */
export class HttpConfigApi implements ConfigApi {
  readonly #url: string;

  constructor(url: string) {
    this.#url = url;
  }

  /** `GET /ui/api/config` answers `{ active, saved, overrides }` in one go. */
  fetch(): Promise<ConfigState> {
    return routeJson<RouteAnswers['GET /api/config']>(this.#url, { rejection });
  }

  update(patch: ConfigPatchDto): Promise<ConfigDto> {
    return routeJson<RouteAnswers['PUT /api/config']>(this.#url, {
      method: 'PUT',
      body: patch,
      rejection,
    });
  }
}
