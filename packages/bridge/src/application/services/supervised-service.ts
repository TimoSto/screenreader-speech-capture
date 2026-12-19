import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  type ResolvedSettings,
  type RestartPolicy,
  ServiceRun,
  type ServiceSettings,
  type ServiceStatus,
} from '../../domain/child-service.js';
import type { Clock } from '../ports/out/clock.js';
import type { Logger } from '../ports/out/logger.js';
import type {
  KillOutcome,
  ProcessExit,
  ProcessRunner,
  RunningProcess,
} from '../ports/out/process-runner.js';
import type { ProcessSupervisor } from '../contracts/process-supervisor.js';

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
 * its port, restart after a crash with a growing delay, give up after too many crashes in a row
 * (a failing preparation is retried without end), and end the whole process tree on stop.
 *
 * One launch goes: `prepare` → port check → `spawn` → wait for the port → running. A crash on the
 * way or later waits a delay and launches again. `ServiceRun` says which state that is; this class
 * holds what belongs to the processes:
 *
 * - `#generation`: every launch and stop raises it. A callback compares it with the number it
 *   started with and does nothing if they differ, so a late answer of an old launch has no effect.
 * - `#abort`: ends the current launch's preparation, port wait and restart delay.
 * - `#pending`: kills and launches still under way, which `stop` waits for.
 * - `#waiters`: the callers of `start`, released once the run is settled.
 */
export class SupervisedService implements ProcessSupervisor {
  /** The rules of the state: what follows which event, and which counts reset when. */
  #run = ServiceRun.idle();
  #child: RunningProcess | null = null;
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
    return this.#run.state === 'running' ? (this.#child?.pid ?? null) : null;
  }

  status(): ServiceStatus {
    return this.#run.status(this.#resolved());
  }

  start(): Promise<void> {
    // Settled with nothing to start (running, or a preparation that keeps failing): don't wait.
    if (this.#run.settled && !this.#run.startable) return Promise.resolve();
    const settled = new Promise<void>((resolve) => this.#waiters.push(resolve));
    if (this.#run.startable) this.#launch('start');
    return settled;
  }

  async stop(): Promise<void> {
    this.#generation++;
    this.#abort?.abort();
    this.#abort = null;
    const child = this.#child;
    this.#child = null;
    const wasStopped = this.#run.state === 'stopped';
    this.#apply(this.#run.stopped());
    if (!wasStopped) this.#deps.logger.info(`${this.#deps.name} stopped`);
    if (child) void this.#kill(child);
    // Also what an earlier crash or the aborted preparation is still ending: the bridge exits
    // after this, which would leave those processes behind.
    await Promise.allSettled(this.#pending);
  }

  /**
   * Ends `child` and its tree; `stop()` waits for it. A child that can't be ended is logged: the
   * bridge says it stopped it, and the port stays taken.
   */
  #kill(child: RunningProcess): Promise<KillOutcome> {
    const { name, logger } = this.#deps;
    const killing = child.kill().then((outcome) => {
      if (outcome === 'gave-up') {
        const pid = child.pid === null ? '' : ` (pid ${child.pid})`;
        logger.error(`${name}: could not end the process${pid}, it may still be running`);
      }
      return outcome;
    });
    this.#track(killing);
    return killing;
  }

  #track(work: Promise<unknown>): void {
    this.#pending.add(work);
    const done = () => void this.#pending.delete(work);
    void work.then(done, done);
  }

  #resolved(): ResolvedSettings {
    const { port, version } = this.#deps.settings;
    return { port, version: version ?? this.#deps.defaultVersion };
  }

  /** Takes the next state of the run, and releases whoever waits for it to settle. */
  #apply(run: ServiceRun): void {
    this.#run = run;
    if (run.settled) for (const resolve of this.#waiters.splice(0)) resolve();
  }

  /** `start` begins the counts again, `restart` follows the delay of a crash. */
  #launch(how: 'start' | 'restart'): void {
    const generation = ++this.#generation;
    const current = () => generation === this.#generation;
    const { name, runner, logger } = this.#deps;
    const settings = this.#resolved();
    const abort = new AbortController();
    this.#abort = abort;
    this.#apply(how === 'start' ? this.#run.start(settings) : this.#run.restarted(settings));
    this.#launchedAt = this.#now();
    logger.info(`starting ${name} ${settings.version}`);

    const launched = runner
      .prepare(settings, abort.signal)
      .then(
        async (spawn) => {
          if (!current()) return;
          this.#apply(this.#run.prepared());
          // If something already listens on the port (an orphan of an earlier run, another
          // program), the port check would report our child as ready while the child dies of
          // EADDRINUSE. So refuse to start.
          if (await runner.portOpen(settings.port)) {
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
        (error: unknown) => {
          if (current()) this.#prepareFailed(`could not be prepared: ${errorMessage(error)}`);
        },
      )
      // `spawn` throws at once for some failures. Left unhandled, that would end the bridge.
      .catch((error: unknown) => {
        if (!current()) return;
        const cause = `could not be started: ${errorMessage(error)}`;
        logger.error(`${name} ${cause}`);
        this.#crashed(null, 'failed to start', cause);
      });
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
    // Set once the run is given up without the child's exit, which may never come.
    let abandoned = false;
    // Why it ends, when the exit itself doesn't say (we killed it, or it never started).
    let cause: string | undefined;
    void child.exited.then(({ code, signal, failure }: ProcessExit) => {
      exited = true;
      if (!current() || abandoned) return;
      this.#child = null;
      // A child that dies leaves its own children behind: end them too.
      void this.#kill(child);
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
        this.#apply(this.#run.running(this.#now()));
        const seconds = ((this.#now() - this.#launchedAt) / 1000).toFixed(1);
        logger.info(`${name} running (${seconds}s)`);
      } else {
        const timedOut = `did not open port ${settings.port} in time`;
        cause = timedOut;
        logger.error(`${name} ${cause}, killing it`);
        void this.#kill(child).then((outcome) => {
          // The exit that would end the run may never come: count it as a crash now.
          if (outcome !== 'gave-up' || exited || abandoned || !current()) return;
          abandoned = true;
          this.#child = null;
          this.#crashed(null, timedOut);
        });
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
      if (await runner.portOpen(settings.port)) return true;
      // Rejects only when the service is stopped, which the loop sees.
      await clock.sleep(probeIntervalMs, signal).catch(() => undefined);
    }
    return false;
  }

  #prepareFailed(cause: string): void {
    const { name, logger, policy } = this.#deps;
    const failure = this.#run.prepareFailed(cause, policy);
    if (failure === undefined) return;
    const { run, delayMs } = failure;
    logger.error(
      `${name} ${cause}, attempt ${run.prepareFailuresInRow}, next in ${formatDelay(delayMs)}`,
    );
    this.#apply(run);
    this.#restartAfter(delayMs);
  }

  #restartAfter(delayMs: number): void {
    void this.#deps.clock.sleep(delayMs, this.#abort?.signal).then(
      () => {
        this.#launch('restart');
      },
      // Stopped meanwhile.
      () => undefined,
    );
  }

  /** `what` goes to the log, `cause` to the status. */
  #crashed(code: number | null, what: string, cause = what): void {
    const { name, logger, policy } = this.#deps;
    const crash = this.#run.crashed(code, cause, this.#now(), policy);
    if (crash === undefined) return;
    const { run, decision } = crash;

    if (decision.action === 'fail') {
      logger.error(
        `${name} ${what}, ${decision.crashesInRow} crashes in a row: giving up. ` +
          'Restart the bridge to try again',
      );
      this.#apply(run);
      return;
    }
    logger.error(
      `${name} ${what}, restart ${run.restarts + 1} in ${formatDelay(decision.delayMs)}`,
    );
    this.#apply(run);
    this.#restartAfter(decision.delayMs);
  }

  /** Only for durations, which must not change when the system time is set. */
  #now(): number {
    return this.#deps.clock.monotonic();
  }
}

function formatDelay(ms: number): string {
  return ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`;
}
