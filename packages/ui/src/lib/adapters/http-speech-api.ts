import type { SessionScope } from '#lib/core/sessions.js';
import type { SpeechApi } from '#lib/core/speech.js';
import { routeRequest } from './route-request.js';

/** Changes the speech through the UI's own markers and speech routes (the urls include the base path). */
export class HttpSpeechApi implements SpeechApi {
  readonly #markersUrl: string;
  readonly #speechUrl: string;

  constructor(markersUrl: string, speechUrl: string) {
    this.#markersUrl = markersUrl;
    this.#speechUrl = speechUrl;
  }

  async addMarker(label: string): Promise<void> {
    await routeRequest(this.#markersUrl, { method: 'POST', body: { label } });
  }

  async clear(scope: SessionScope): Promise<void> {
    await routeRequest(`${this.#speechUrl}?session=${scope}`, { method: 'DELETE' });
  }

  async clearAll(): Promise<void> {
    await routeRequest(this.#speechUrl, { method: 'DELETE' });
  }
}
