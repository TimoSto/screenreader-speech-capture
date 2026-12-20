import { errorDetail } from '@screenreader-speech-capture/shared/rules';
import { shuttingDown } from '../../domain/errors.js';
import type { Config } from '../../domain/config/index.js';
import type { BoundPorts, WebUiState } from '../../domain/lifecycle-state.js';
import type { GetStatus } from '../ports/in/get-status.js';
import type { BridgeLifecycle } from '../ports/in/lifecycle.js';
import type { ChildServices } from '../contracts/child-services.js';
import type { TcpStartup } from '../contracts/tcp-startup.js';
import type { Clock } from '../ports/out/clock.js';
import type { HttpListener } from '../ports/out/listener.js';
import type { Logger } from '../ports/out/logger.js';
import type { ReadyReport } from '../ports/out/ready-report.js';
import type { InputQueue } from '../support/input-queue.js';
import type { LifecycleState } from '../../domain/lifecycle-state.js';

interface BridgeLifecycleServiceDeps {
  /** The bridge's state, which this service moves on; the status reads it. */
  state: Pick<LifecycleState, 'markReady' | 'beginStopping'>;
  /** Starts and stops speech capture on the TCP port. */
  tcp: TcpStartup;
  /** The HTTP server. Started once the web UI, if there is one, has loaded or failed to. */
  http: HttpListener;
  childServices: ChildServices;
  /** The native input, waited for so that no key is left held down. */
  inputQueue: Pick<InputQueue, 'drain'>;
  /**
   * Aborted when the shutdown begins: the services that listen to its signal end their pending
   * requests, which answer before the HTTP server closes their connections.
   */
  shutdown: Pick<AbortController, 'abort'>;
  /** Gets what runs where once the bridge is ready. */
  readyReport: ReadyReport;
  /** Where the facts of the ready report come from. */
  status: GetStatus;
  /** The settings the bridge started with, which the ready report shows. */
  config: Pick<Config, 'http' | 'playwright' | 'mcp'>;
  clock: Pick<Clock, 'now'>;
  /** `[bridge]` log. */
  logger: Logger;
}

/**
 * The order of startup and shutdown, and when the bridge's state moves from `starting` over
 * `ready` to `stopping` (`LifecycleState`, which `GET /status` reads).
 */
export class BridgeLifecycleService implements BridgeLifecycle {
  #stopping: Promise<void> | undefined;

  readonly #deps: BridgeLifecycleServiceDeps;

  constructor(deps: BridgeLifecycleServiceDeps) {
    this.#deps = deps;
  }

  async start(): Promise<BoundPorts> {
    const { ports, webUi } = await this.#listen();
    const { childServices, state, logger } = this.#deps;
    // Not awaited: an install takes a while, and the API answers meanwhile.
    childServices
      .startEnabled()
      .then(() => {
        // Not once a shutdown has begun.
        if (state.markReady()) this.#reportReady(ports, webUi);
      })
      .catch((error: unknown) => logger.error(`ready report failed: ${errorDetail(error)}`));
    return ports;
  }

  #reportReady(ports: BoundPorts, webUi: WebUiState): void {
    const { readyReport, status, config, clock } = this.#deps;
    const { bridge, tcp, services, input } = status.status();
    readyReport.ready({
      tcp: { host: tcp.host, port: ports.tcp, encoding: tcp.encoding },
      http: { host: config.http.host, port: ports.http },
      webUi,
      services: {
        playwright: { ...services.playwright, enabled: config.playwright.enabled },
        mcp: { ...services.mcp, enabled: config.mcp.enabled },
      },
      nativeInput: input.native,
      tookMs: clock.now().getTime() - bridge.startedAt.getTime(),
    });
  }

  stop(reason?: string): Promise<void> {
    this.#stopping ??= this.#shutdown(reason);
    return this.#stopping;
  }

  /** TCP first, so no speech is lost while the rest starts. It stops again if HTTP fails. */
  async #listen(): Promise<{ ports: BoundPorts; webUi: WebUiState }> {
    const { tcp, http, logger } = this.#deps;
    const tcpPort = await tcp.start();
    try {
      const { port, webUi } = await http.start();
      return { ports: { tcp: tcpPort, http: port }, webUi };
    } catch (error) {
      // The HTTP error is why the bridge doesn't start: a failing stop must not replace it.
      await tcp.stop().catch((failed: unknown) => {
        logger.error(`stopping the TCP listener failed: ${errorDetail(failed)}`);
      });
      throw error;
    }
  }

  async #shutdown(reason: string | undefined): Promise<void> {
    const { state, shutdown, tcp, http, childServices, inputQueue, logger } = this.#deps;
    state.beginStopping();
    logger.info(reason === undefined ? 'stopping' : `stopping (${reason})`);
    // Pending waits, captures and input answer 503 before the HTTP server closes their connections.
    shutdown.abort(shuttingDown());
    // Each part stops even if the one before it failed. The child services' whole process tree is
    // killed. Last, the input: a chord being sent is completed, and its client may be gone, so
    // no open request waits for it.
    const errors: unknown[] = [];
    for (const stop of [
      () => http.stop(),
      () => tcp.stop(),
      () => childServices.stopAll(),
      () => inputQueue.drain(),
    ]) {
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
