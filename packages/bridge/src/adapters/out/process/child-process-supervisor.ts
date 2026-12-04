import { spawn, type ChildProcess } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { ProcessSupervisor } from '../../../application/ports/out/process-supervisor.js';
import {
  nextAfterCrash,
  type RestartPolicy,
  type ServiceState,
  type ServiceStatus,
  type ServiceSettings,
} from '../../../domain/child-service.js';
import { portOpen } from '../../shared/net/port-probe.js';
import { killTree, pipeLines, trackTree, treeSpawnOptions } from './process-tree.js';
import type { Command, Prepare, ResolvedSettings } from './types.js';

interface ChildProcessSupervisorOptions {
  /** Service name for the `[bridge]` log and hints, for example `playwright`. */
  name: string;
  settings: ServiceSettings;
  defaultVersion: string;
  prepare: Prepare;
  /** `[bridge]` log: starts, crashes, restarts. */
  logger: Logger;
  /** Log for the service's own output, under its prefix. */
  output: Logger;
  policy?: RestartPolicy;
  /** Interval of the port check. Default 200 ms. */
  probeIntervalMs?: number;
  /** Variables of the bridge's environment the child doesn't inherit. */
  hiddenEnv?: readonly string[];
}

/** How long the port may take to open after the start, before it counts as a crash. */
const READY_TIMEOUT_MS = 60_000;

/**
 * Runs one child service (docs/usage/operations.md#child-service-crashes): prepare, spawn, wait for
 * its port, restart after a crash with a growing delay, give up after too many crashes in a row,
 * and kill the whole process tree on stop.
 */
export class ChildProcessSupervisor implements ProcessSupervisor {
  private readonly settings: ServiceSettings;
  /** Settings of the current run, until it is stopped. `status()` reports these. */
  private active: ResolvedSettings | null = null;
  private state: ServiceState = 'stopped';
  private restarts = 0;
  private exitCode: number | null = null;
  private lastError: string | null = null;
  private crashesInRow = 0;
  private child: ChildProcess | null = null;
  private runningSince: number | null = null;
  /** When the current launch began, for the time to `running` in the log. */
  private launchedAt = 0;
  private restartTimer: NodeJS.Timeout | undefined;
  private abort: AbortController | null = null;
  /** Bumped by every launch and stop, so callbacks of an older run do nothing. */
  private generation = 0;
  private waiters: (() => void)[] = [];

  constructor(private readonly options: ChildProcessSupervisorOptions) {
    this.settings = options.settings;
  }

  pid(): number | null {
    return this.state === 'running' ? (this.child?.pid ?? null) : null;
  }

  status(): ServiceStatus {
    const { version, port } = this.active ?? this.resolved();
    return {
      state: this.state,
      version,
      port,
      restarts: this.restarts,
      exitCode: this.exitCode,
      lastError: this.lastError,
    };
  }

  start(): Promise<void> {
    // Already running: nothing changes state, so waiting would never end.
    if (this.state === 'running') return Promise.resolve();
    const settled = new Promise<void>((resolve) => this.waiters.push(resolve));
    if (this.state === 'stopped' || this.state === 'failed') {
      this.restarts = 0;
      this.crashesInRow = 0;
      this.exitCode = null;
      this.lastError = null;
      this.launch();
    }
    return settled;
  }

  async stop(): Promise<void> {
    this.generation++;
    clearTimeout(this.restartTimer);
    this.abort?.abort();
    this.abort = null;
    const child = this.child;
    this.child = null;
    this.runningSince = null;
    this.active = null;
    const wasStopped = this.state === 'stopped';
    this.setState('stopped');
    if (!wasStopped) this.options.logger.info(`${this.options.name} stopped`);
    if (child) await killTree(child);
  }

  private resolved(): ResolvedSettings {
    const { host, port, version } = this.settings;
    return { host, port, version: version ?? this.options.defaultVersion };
  }

  private setState(state: ServiceState): void {
    this.state = state;
    if (state === 'running' || state === 'failed' || state === 'stopped') {
      for (const resolve of this.waiters.splice(0)) resolve();
    }
  }

  private launch(): void {
    const generation = ++this.generation;
    const current = () => generation === this.generation;
    const settings = this.resolved();
    this.active = settings;
    const abort = new AbortController();
    this.abort = abort;
    this.setState('starting');
    this.launchedAt = Date.now();
    this.options.logger.info(`starting ${this.options.name} ${settings.version}`);

    const failed = (how: string, error: unknown) => {
      if (!current()) return;
      const message = error instanceof Error ? error.message : String(error);
      const cause = `${how}: ${message}`;
      this.options.logger.error(`${this.options.name} ${cause}`);
      this.crashed(null, 'failed to start', cause);
    };

    this.options
      .prepare(settings, abort.signal)
      .then(
        async (command) => {
          if (!current()) return;
          // Something on the port already (an orphan of an earlier run, another program) would
          // pass for our child's readiness, which then dies of EADDRINUSE: refuse to start.
          if (await portOpen(settings.host, settings.port)) {
            if (!current()) return;
            const cause =
              `port ${settings.port} is already in use ` +
              '(a leftover process of an earlier run, or another program)';
            this.options.logger.error(`${this.options.name}: ${cause}`);
            this.crashed(null, 'could not start', cause);
            return;
          }
          if (current()) this.spawn(command, settings, generation);
        },
        (error: unknown) => failed('could not be prepared', error),
      )
      // `spawn` throws at once for some failures. Left unhandled, that would end the bridge.
      .catch((error: unknown) => failed('could not be started', error));
  }

  private spawn(command: Command, settings: ResolvedSettings, generation: number): void {
    const current = () => generation === this.generation;
    const env = { ...process.env };
    for (const name of this.options.hiddenEnv ?? []) delete env[name];
    const child = spawn(command.command, [...command.args], {
      ...treeSpawnOptions,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    trackTree(child);
    pipeLines(child, this.options.output);

    let exited = false;
    // Why it ends, when the exit itself doesn't say (we killed it, or it never started).
    let cause: string | undefined;
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      if (exited) return;
      exited = true;
      if (!current()) return;
      this.child = null;
      // A child that dies leaves its own children behind: end them too.
      void killTree(child);
      const what =
        code !== null
          ? `exited with code ${code}`
          : signal !== null
            ? `was killed (${signal})`
            : 'failed to start';
      this.crashed(code, what, cause);
    };
    child.once('exit', onExit);
    child.once('error', (error) => {
      const failure = `could not be started: ${error.message}`;
      this.options.logger.error(`${this.options.name} ${failure}`);
      if (child.pid === undefined) {
        cause = failure;
        onExit(null, null);
      }
    });

    void this.waitForPort(settings, generation, () => exited).then((open) => {
      if (!current() || exited) return;
      if (open) {
        this.runningSince = Date.now();
        this.setState('running');
        const seconds = ((Date.now() - this.launchedAt) / 1000).toFixed(1);
        this.options.logger.info(`${this.options.name} running (${seconds}s)`);
      } else {
        cause = `did not open port ${settings.port} in time`;
        this.options.logger.error(`${this.options.name} ${cause}, killing it`);
        void killTree(child);
      }
    });
  }

  private async waitForPort(
    settings: ResolvedSettings,
    generation: number,
    exited: () => boolean,
  ): Promise<boolean> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (generation === this.generation && !exited() && Date.now() < deadline) {
      if (await portOpen(settings.host, settings.port)) return true;
      await delay(this.options.probeIntervalMs ?? 200);
    }
    return false;
  }

  /** `what` goes to the log, `cause` to the status. */
  private crashed(code: number | null, what: string, cause = what): void {
    const { name, logger } = this.options;
    const ranForMs = this.runningSince === null ? 0 : Date.now() - this.runningSince;
    this.runningSince = null;
    this.exitCode = code;
    this.lastError = cause;
    const decision = nextAfterCrash(this.crashesInRow, ranForMs, this.options.policy);
    this.crashesInRow = decision.crashesInRow;

    if (decision.action === 'fail') {
      logger.error(
        `${name} ${what}, ${decision.crashesInRow} crashes in a row: giving up. ` +
          'Restart the bridge to try again',
      );
      this.setState('failed');
      return;
    }
    logger.error(
      `${name} ${what}, restart ${this.restarts + 1} in ${formatDelay(decision.delayMs)}`,
    );
    this.setState('crashed');
    this.restartTimer = setTimeout(() => {
      this.restarts++;
      this.launch();
    }, decision.delayMs);
  }
}

function formatDelay(ms: number): string {
  return ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`;
}
