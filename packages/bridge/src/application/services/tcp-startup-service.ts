import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { AppError } from '../../domain/errors.js';
import type { TcpStartup } from '../contracts/tcp-startup.js';
import { PortUnavailableError, type PortListener } from '../ports/out/listener.js';
import type { Logger } from '../ports/out/logger.js';
import type { OperatorPrompt } from '../ports/out/operator-prompt.js';
import type { StartupConfig } from '../contracts/startup-config.js';

/**
 * Texts for messages about how else to set the port. The composition root supplies them, as it
 * knows the flags and files.
 */
export interface TcpStartupHints {
  /** Where to change the port when `by`, a flag or an environment variable, sets it. */
  pinned(by: string): string;
  /** How to choose a port when nobody was asked, or the person quit. */
  readonly choosePort: string;
  /** What else has to learn a newly chosen port. */
  readonly pointVoice: string;
  /** How to use `port` on the next start when it couldn't be saved. */
  keepPort(port: number): string;
}

interface TcpStartupServiceDeps {
  /** The TCP listener for the socket voice. */
  listener: PortListener;
  /** The configuration in use, which gets a port chosen here, and the config file. */
  config: StartupConfig;
  /** Asks the person at the console. Left out when nobody can answer (no terminal). */
  prompt?: OperatorPrompt;
  hints: TcpStartupHints;
  /** Location of the config file, for messages. */
  configLocation: string;
  /** `[config]` log. */
  logger: Logger;
}

/**
 * Starts the TCP listener on `tcp.port`. If that port is in use or not allowed, it asks the person
 * at the console for another one, checks it, listens on it and saves it to the config file. It
 * never picks a port by itself: the socket voice only sends to the port it is set up with
 * (docs/implementation/tcp-capture.md#listening-and-connections).
 */
export class TcpStartupService implements TcpStartup {
  readonly #deps: TcpStartupServiceDeps;

  constructor(deps: TcpStartupServiceDeps) {
    this.#deps = deps;
  }

  async start(): Promise<number> {
    const { listener, config } = this.#deps;
    const port = config.get().tcp.port;
    try {
      return await listener.start(port);
    } catch (error) {
      if (!(error instanceof PortUnavailableError) || port === 0) throw error;
      return this.#choosePort(error);
    }
  }

  stop(): Promise<void> {
    return this.#deps.listener.stop();
  }

  async #choosePort(failure: PortUnavailableError): Promise<number> {
    const { config, hints, prompt, logger } = this.#deps;
    // Nobody is asked then: saving to the config file couldn't change the port.
    const pinnedBy = config.pinnedBy('tcp.port');
    if (pinnedBy !== undefined) throw hinted(failure, hints.pinned(pinnedBy));
    const giveUp = hinted(failure, hints.choosePort);
    if (prompt === undefined) throw giveUp;

    logger.warn(failure.message);
    for (;;) {
      const answer = await prompt.askForPort(failure.port);
      if (answer === undefined) throw giveUp;
      const port = await this.#tryPort(answer);
      if (port === undefined) continue;
      // In use from here on, also if it can't be saved: the listener is bound to it.
      config.useTcpPort(port);
      await this.#save(port, failure.port);
      logger.warn(
        `speech capture listens on port ${port} instead of ${failure.port}: ${hints.pointVoice}`,
      );
      return port;
    }
  }

  /** Listens on `port`, or warns why not and resolves with `undefined`. */
  async #tryPort(port: number): Promise<number | undefined> {
    const { listener, config, logger } = this.#deps;
    if (port === 0) {
      logger.warn('port 0 picks another port on every start, but the voice needs a fixed one');
      return undefined;
    }
    try {
      config.check({ tcp: { port } });
      return await listener.start(port);
    } catch (error) {
      if (!(error instanceof AppError || error instanceof PortUnavailableError)) throw error;
      logger.warn(error.message);
      return undefined;
    }
  }

  /** Saves `port` as `tcp.port` for the next start. A failure only costs that. */
  async #save(port: number, before: number): Promise<void> {
    const { config, configLocation, hints, logger } = this.#deps;
    try {
      await config.update({ tcp: { port } });
      logger.info(`tcp.port: ${before} → ${port}, saved to ${configLocation}`);
    } catch (error) {
      logger.warn(
        `tcp.port ${port} could not be saved (${errorMessage(error)}): ${hints.keepPort(port)}`,
      );
    }
  }
}

function hinted(failure: PortUnavailableError, hint: string): PortUnavailableError {
  return new PortUnavailableError(`${failure.message}. ${hint}`, failure.port, failure.reason);
}
