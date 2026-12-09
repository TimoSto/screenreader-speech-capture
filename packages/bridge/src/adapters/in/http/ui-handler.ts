import type http from 'node:http';

/**
 * The web UI as the HTTP server sees it, a SvelteKit BFF
 * (docs/implementation/architecture.md#the-web-ui-a-sveltekit-bff). The HTTP server doesn't know
 * SvelteKit: it asks the UI what is its own, like it asks {@link PassThrough} which paths are a
 * service's.
 */
export interface UiHandler {
  /** Answers a request outside the API and the proxied services: a page, an asset or data. */
  handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void>;
  /**
   * Whether `pathname` is one of the UI's data routes, not a page or an asset. The server refuses
   * cross-site reads of them like the API's (docs/usage/security.md#host-and-origin); a UI
   * endpoint this doesn't name is treated as a page.
   */
  isDataPath(pathname: string): boolean;
}
