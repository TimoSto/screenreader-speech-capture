import type { HttpListener, HttpStarted } from '../../../application/ports/out/listener.js';
import type { Config } from '../../../domain/config/index.js';
import { bridgeApiUrl, type UiMount } from './ui-mount.js';

/** What it needs of the `HttpServer`: the layer rules don't let it import that adapter. */
interface Server {
  start(settings: Config['http']): Promise<number>;
  stop(): Promise<void>;
}

/**
 * The HTTP server and, if it is there, the web UI it hosts, started as one listener. The UI loads
 * once the server listens, as it calls the API on the bound port
 * (docs/implementation/architecture.md#the-web-ui-a-sveltekit-bff). `UiMount.mount` never rejects,
 * so a UI that fails to load leaves the server running.
 */
export class HttpWithUi implements HttpListener {
  readonly #server: Server;
  readonly #settings: Config['http'];
  readonly #ui: Pick<UiMount, 'mount'> | undefined;

  constructor(server: Server, settings: Config['http'], ui?: Pick<UiMount, 'mount'>) {
    this.#server = server;
    this.#settings = settings;
    this.#ui = ui;
  }

  async start(): Promise<HttpStarted> {
    const port = await this.#server.start(this.#settings);
    const url = bridgeApiUrl(this.#settings.host, port);
    return { port, webUi: this.#ui ? await this.#ui.mount(url) : 'off' };
  }

  stop(): Promise<void> {
    return this.#server.stop();
  }
}
