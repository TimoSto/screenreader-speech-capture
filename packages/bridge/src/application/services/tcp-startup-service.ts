import { AppError, PortUnavailableError } from '../../domain/errors.js';
import type { Listener, PortListener } from '../ports/out/listener.js';
import type { Logger } from '../ports/out/logger.js';
import type { OperatorPrompt } from '../ports/out/operator-prompt.js';
import type { StartupConfig } from '../shared/startup-config.js';

interface TcpStartupDeps {
  /** The TCP listener for the socket voice. */
  listener: PortListener;
  /** The configuration in use, which gets a port chosen here, and the config file. */
  config: StartupConfig;
  /** What sets `tcp.port` if a flag or an environment variable does, for example `--tcp-port`. */
  pinnedBy?: string;
  /** Asks the person at the console. Left out when nobody can answer (no terminal). */
  prompt?: OperatorPrompt;
  /** Location of the config file, for messages. */
  configLocation: string;
  /** `[config]` log. */
  logger: Logger;
}

const VOICE_DOCS = 'docs/usage/vm-setup.md#more-voices--other-ports';
const QUIT = new Set(['', 'q', 'quit', 'exit']);

/**
 * Starts the TCP listener on `tcp.port`. If that port is in use or not allowed, it asks the person
 * at the console for another one, checks it, listens on it and saves it to the config file. It
 * never picks a port by itself: the socket voice only sends to the port it is set up with
 * (docs/implementation/tcp-capture.md#listening-and-connections).
 */
export class TcpStartupService implements Listener {
  constructor(private readonly deps: TcpStartupDeps) {}

  async start(): Promise<number> {
    const { listener, config } = this.deps;
    const port = config.get().tcp.port;
    try {
      return await listener.start(port);
    } catch (error) {
      if (!(error instanceof PortUnavailableError) || port === 0) throw error;
      return this.choosePort(error);
    }
  }

  stop(): Promise<void> {
    return this.deps.listener.stop();
  }

  private async choosePort(failure: PortUnavailableError): Promise<number> {
    const { pinnedBy, prompt, logger, configLocation } = this.deps;
    if (pinnedBy !== undefined) {
      throw hinted(failure, `${pinnedBy} sets this port: choose a free one there`);
    }
    const giveUp = hinted(
      failure,
      `Start with --tcp-port <port>, or set tcp.port in ${configLocation}`,
    );
    if (prompt === undefined) throw giveUp;

    logger.warn(failure.message);
    for (;;) {
      const answer = await prompt.ask(
        `TCP port ${failure.port} can't be used. TCP port for the socket voice (Enter to quit): `,
      );
      const text = answer?.trim();
      if (text === undefined || QUIT.has(text.toLowerCase())) throw giveUp;
      const port = await this.tryPort(text);
      if (port === undefined) continue;
      await this.save(port);
      logger.warn(
        `speech capture listens on port ${port} instead of ${failure.port}: ` +
          `point the socket voice to it (${VOICE_DOCS})`,
      );
      return port;
    }
  }

  /** Listens on the port in `answer`, or warns why not and resolves with `undefined`. */
  private async tryPort(answer: string): Promise<number | undefined> {
    const { listener, config, logger } = this.deps;
    if (!/^\d+$/.test(answer)) {
      logger.warn(`${JSON.stringify(answer)} is not a port number`);
      return undefined;
    }
    const port = Number(answer);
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

  /** Saves `port` as `tcp.port`. The bridge uses it anyway if the file can't be written. */
  private async save(port: number): Promise<void> {
    try {
      await this.deps.config.adopt({ tcp: { port } });
    } catch (error) {
      this.deps.logger.warn(
        `tcp.port ${port} could not be saved to ${this.deps.configLocation} ` +
          `(${error instanceof Error ? error.message : String(error)}): ` +
          `start with --tcp-port ${port} next time`,
      );
    }
  }
}

function hinted(failure: PortUnavailableError, hint: string): PortUnavailableError {
  return new PortUnavailableError(`${failure.message}. ${hint}`, failure.port, failure.reason);
}
