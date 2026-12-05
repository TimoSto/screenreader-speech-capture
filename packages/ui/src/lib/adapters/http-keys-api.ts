import type { CaptureOptionsDto, InputCaptureDto } from '@screenreader-speech-capture/shared';
import type { RouteAnswers } from '#lib/core/routes.js';
import type { KeysApi } from '#lib/core/setup.js';
import { routeJson } from './route-request.js';

/** Sends key presses through the UI's own route (`url` includes the base path). */
export class HttpKeysApi implements KeysApi {
  readonly #url: string;

  constructor(url: string) {
    this.#url = url;
  }

  pressAndCapture(
    keys: string,
    capture: CaptureOptionsDto,
    signal: AbortSignal,
  ): Promise<InputCaptureDto> {
    return routeJson<RouteAnswers['POST /api/input/keys']>(this.#url, {
      method: 'POST',
      body: { keys, capture },
      signal,
    });
  }
}
