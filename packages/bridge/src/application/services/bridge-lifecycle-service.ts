import type { BridgeState } from '../ports/in/get-status.js';
import type { BoundPorts, BridgeLifecycle } from '../ports/in/lifecycle.js';
import type { ChildServices } from '../support/child-services.js';
import type { TcpStartup } from '../support/tcp-startup.js';
import type { Listener } from '../ports/out/listener.js';
import type { Logger } from '../ports/out/logger.js';
import { shuttingDown } from '../support/abort.js';
import { errorDetail } from '../../domain/errors.js';

interface BridgeLifecycleServiceDeps {
  /** Speech capture: takes the captured speech. */
  tcp: TcpStartup;
  /** The HTTP API's server. */
  http: Listener;
  /**
   * Runs once HTTP listens, before the child services start: the web UI loads then, as it calls
   * the API. Must not reject.
   */
  httpListening: (port: number) => Promise<void>;
  childServices: ChildServices;
  /**
   * Aborted when the shutdown begins: the services that listen to its signal end their pending
   * requests, which answer before the HTTP server closes their connections.
   */
  shutdown: Pick<AbortController, 'abort'>;
  /** The message logged when the bridge is ready: a summary of what runs where. */
  readyMessage: (ports: BoundPorts) => string;
  /** `[bridge]` log. */
  logger: Logger;
}

/**
 * The bridge's state from `starting` over `ready` to `stopping`, and the order of startup and
 * shutdown. `GET /status` reads the state through {@link state}.
 */
export class BridgeLifecycleService implements BridgeLifecycle {
  #stopping: Promise<void> | undefined;
  #state: BridgeState = 'starting';

  readonly #deps: BridgeLifecycleServiceDeps;

  constructor(deps: BridgeLifecycleServiceDeps) {
    this.#deps = deps;
  }

  state(): BridgeState {
    return this.#state;
  }

  async start(): Promise<BoundPorts> {
    const ports = await this.#listen();
    await this.#deps.httpListening(ports.http);
    // Not awaited: an install takes a while, and the API answers meanwhile.
    void this.#deps.childServices.startEnabled().then(() => {
      if (this.#stopping !== undefined) return;
      this.#state = 'ready';
      this.#deps.logger.info(this.#deps.readyMessage(ports));
    });
    return ports;
  }

  stop(reason?: string): Promise<void> {
    this.#stopping ??= this.#shutdown(reason);
    return this.#stopping;
  }

  /** TCP first, so no speech is lost while the rest starts. It stops again if HTTP fails. */
  async #listen(): Promise<BoundPorts> {
    const { tcp, http } = this.#deps;
    const tcpPort = await tcp.start();
    try {
      return { tcp: tcpPort, http: await http.start() };
    } catch (error) {
      await tcp.stop();
      throw error;
    }
  }

  async #shutdown(reason: string | undefined): Promise<void> {
    const { shutdown, tcp, http, childServices, logger } = this.#deps;
    this.#state = 'stopping';
    logger.info(reason === undefined ? 'stopping' : `stopping (${reason})`);
    // Pending waits, captures and input answer 503 before the HTTP server closes their connections.
    shutdown.abort(shuttingDown());
    // Each part stops even if the one before it failed. The child services go last; their whole
    // process tree is killed.
    const errors: unknown[] = [];
    for (const stop of [() => http.stop(), () => tcp.stop(), () => childServices.stopAll()]) {
      try {
        await stop();
      } catch (error) {
        logger.error(`shutdown failed: ${errorDetail(error)}`);
        errors.push(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, 'shutdown failed');
    logger.info('stopped');
  }
}
