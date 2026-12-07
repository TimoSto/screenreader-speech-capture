import {
  nextAfterCrash,
  type ResolvedSettings,
  type RestartPolicy,
  type ServiceSettings,
  type ServiceState,
  type ServiceStatus,
} from '../../domain/child-service.js';
import type { Clock } from '../ports/out/clock.js';
import type { Logger } from '../ports/out/logger.js';
import type { ProcessExit, ProcessRunner, RunningProcess } from '../ports/out/process-runner.js';
import type { ProcessSupervisor } from '../ports/internal/process-supervisor.js';
import { errorMessage } from '../../domain/errors.js';

interface SupervisedServiceDeps {
  /** Service name for the `[bridge]` log and hints, for example `playwright`. */
  name: string;
  settings: ServiceSettings;
  defaultVersion: string;
  runner: ProcessRunner;
  clock: Clock;
  /** `[bridge]` log: starts, crashes, restarts. */
  logger: Logger;
  policy?: RestartPolicy;
  /** Interval of the port check. Default 200 ms. */
  probeIntervalMs?: number;
}

/** How long the port may take to open after the start, before it counts as a crash. */
export const READY_TIMEOUT_MS = 60_000;

/**
 * Runs one child service (docs/usage/operations.md#child-service-crashes): prepare, spawn, wait for
 * its port, restart after a crash with a growing delay, give up after too many crashes in a row,
 * and end the whole process tree on stop.
 */
export class SupervisedService implements ProcessSupervisor {
  /** Settings of the current run, until it is stopped. `status()` reports these. */
  #active: ResolvedSettings | null = null;
  #state: ServiceState = 'stopped';
  #restarts = 0;
  #exitCode: number | null = null;
  #lastError: string | null = null;
  #crashesInRow = 0;
  #child: RunningProcess | null = null;
  #runningSince: number | null = null;
  /** When the current launch began, for the time to `running` in the log. */
  #launchedAt = 0;
  /** Belongs to the current launch: aborting it ends its preparation and its waits. */
  #abort: AbortController | null = null;
  /** Bumped by every launch and stop, so callbacks of an older run do nothing. */
  #generation = 0;
  #waiters: (() => void)[] = [];
  /** Launches still preparing and kills still running: `stop()` waits for them. */
  readonly #pending = new Set<Promise<unknown>>();

  readonly #deps: SupervisedServiceDeps;

  constructor(deps: SupervisedServiceDeps) {
    this.#deps = deps;
  }

  pid(): number | null {
    return this.#state === 'running' ? (this.#child?.pid ?? null) : null;
  }

  status(): ServiceStatus {
    const { version, port } = this.#active ?? this.#resolved();
    return {
      state: this.#state,
      version,
      port,
      restarts: this.#restarts,
      exitCode: this.#exitCode,
      lastError: this.#lastError,
    };
  }

  start(): Promise<void> {
    // Already running: nothing changes state, so waiting would never end.
    if (this.#state === 'running') return Promise.resolve();
    const settled = new Promise<void>((resolve) => this.#waiters.push(resolve));
    if (this.#state === 'stopped' || this.#state === 'failed') {
      this.#restarts = 0;
      this.#crashesInRow = 0;
      this.#exitCode = null;
      this.#lastError = null;
      this.#launch();
    }
    return settled;
  }

  async stop(): Promise<void> {
    this.#generation++;
    this.#abort?.abort();
    this.#abort = null;
    const child = this.#child;
    this.#child = null;
    this.#runningSince = null;
    this.#active = null;
    const wasStopped = this.#state === 'stopped';
    this.#setState('stopped');
    if (!wasStopped) this.#deps.logger.info(`${this.#deps.name} stopped`);
    if (child) this.#track(child.kill());
    // Also what an earlier crash or the aborted preparation is still ending: the bridge exits
    // after this, which would leave those processes behind.
    await Promise.allSettled(this.#pending);
  }

  #track(work: Promise<unknown>): void {
    this.#pending.add(work);
    const done = () => void this.#pending.delete(work);
    void work.then(done, done);
  }

  #resolved(): ResolvedSettings {
    const { host, port, version } = this.#deps.settings;
    return { host, port, version: version ?? this.#deps.defaultVersion };
  }

  #setState(state: ServiceState): void {
    this.#state = state;
    if (state === 'running' || state === 'failed' || state === 'stopped') {
      for (const resolve of this.#waiters.splice(0)) resolve();
    }
  }

  #launch(): void {
    const generation = ++this.#generation;
    const current = () => generation === this.#generation;
    const { name, runner, logger } = this.#deps;
    const settings = this.#resolved();
    this.#active = settings;
    const abort = new AbortController();
    this.#abort = abort;
    this.#setState('starting');
    this.#launchedAt = this.#now();
    logger.info(`starting ${name} ${settings.version}`);

    const failed = (how: string, error: unknown) => {
      if (!current()) return;
      const message = errorMessage(error);
      const cause = `${how}: ${message}`;
      logger.error(`${name} ${cause}`);
      this.#crashed(null, 'failed to start', cause);
    };

    const launched = runner
      .prepare(settings, abort.signal)
      .then(
        async (spawn) => {
          if (!current()) return;
          // If something already listens on the port (an orphan of an earlier run, another
          // program), the port check would report our child as ready while the child dies of
          // EADDRINUSE. So refuse to start.
          if (await runner.portOpen(settings.host, settings.port)) {
            if (!current()) return;
            const cause =
              `port ${settings.port} is already in use ` +
              '(a leftover process of an earlier run, or another program)';
            logger.error(`${name}: ${cause}`);
            this.#crashed(null, 'could not start', cause);
            return;
          }
          if (current()) this.#watch(spawn(), settings, generation, abort.signal);
        },
        (error: unknown) => failed('could not be prepared', error),
      )
      // `spawn` throws at once for some failures. Left unhandled, that would end the bridge.
      .catch((error: unknown) => failed('could not be started', error));
    this.#track(launched);
  }

  /** Follows a spawned child: until its port opens, and until it ends. */
  #watch(
    child: RunningProcess,
    settings: ResolvedSettings,
    generation: number,
    signal: AbortSignal,
  ): void {
    const current = () => generation === this.#generation;
    const { name, logger } = this.#deps;
    this.#child = child;
    let exited = false;
    // Why it ends, when the exit itself doesn't say (we killed it, or it never started).
    let cause: string | undefined;
    void child.exited.then(({ code, signal, failure }: ProcessExit) => {
      exited = true;
      if (!current()) return;
      this.#child = null;
      // A child that dies leaves its own children behind: end them too.
      this.#track(child.kill());
      if (failure !== undefined) {
        cause = `could not be started: ${failure}`;
        logger.error(`${name} ${cause}`);
      }
      const what =
        code !== null
          ? `exited with code ${code}`
          : signal !== null
            ? `was killed (${signal})`
            : 'failed to start';
      this.#crashed(code, what, cause);
    });

    void this.#waitForPort(settings, signal, () => exited).then((open) => {
      if (!current() || exited) return;
      if (open) {
        this.#runningSince = this.#now();
        this.#setState('running');
        const seconds = ((this.#now() - this.#launchedAt) / 1000).toFixed(1);
        logger.info(`${name} running (${seconds}s)`);
      } else {
        cause = `did not open port ${settings.port} in time`;
        logger.error(`${name} ${cause}, killing it`);
        this.#track(child.kill());
      }
    });
  }

  async #waitForPort(
    settings: ResolvedSettings,
    signal: AbortSignal,
    exited: () => boolean,
  ): Promise<boolean> {
    const { runner, clock, probeIntervalMs = 200 } = this.#deps;
    const deadline = this.#now() + READY_TIMEOUT_MS;
    while (!signal.aborted && !exited() && this.#now() < deadline) {
      if (await runner.portOpen(settings.host, settings.port)) return true;
      // Rejects only when the service is stopped, which the loop sees.
      await clock.sleep(probeIntervalMs, signal).catch(() => undefined);
    }
    return false;
  }

  /** `what` goes to the log, `cause` to the status. */
  #crashed(code: number | null, what: string, cause = what): void {
    const { name, logger, clock, policy } = this.#deps;
    const ranForMs = this.#runningSince === null ? 0 : this.#now() - this.#runningSince;
    this.#runningSince = null;
    this.#exitCode = code;
    this.#lastError = cause;
    const decision = nextAfterCrash(this.#crashesInRow, ranForMs, policy);
    this.#crashesInRow = decision.crashesInRow;

    if (decision.action === 'fail') {
      logger.error(
        `${name} ${what}, ${decision.crashesInRow} crashes in a row: giving up. ` +
          'Restart the bridge to try again',
      );
      this.#setState('failed');
      return;
    }
    logger.error(
      `${name} ${what}, restart ${this.#restarts + 1} in ${formatDelay(decision.delayMs)}`,
    );
    this.#setState('crashed');
    void clock.sleep(decision.delayMs, this.#abort?.signal).then(
      () => {
        this.#restarts++;
        this.#launch();
      },
      // Stopped meanwhile.
      () => undefined,
    );
  }

  #now(): number {
    return this.#deps.clock.now().getTime();
  }
}

function formatDelay(ms: number): string {
  return ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`;
}
