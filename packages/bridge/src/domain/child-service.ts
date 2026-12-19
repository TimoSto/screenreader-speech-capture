// Child services the bridge supervises (docs/usage/operations.md#child-service-crashes).
import type { Config } from './config/index.js';

/** The child services, by the config section each follows. */
export type ServiceName = 'playwright' | 'mcp';

export const SERVICE_NAMES: readonly ServiceName[] = ['playwright', 'mcp'];

/** How the services are named in log lines and errors. */
export const SERVICE_TITLES: Readonly<Record<ServiceName, string>> = {
  playwright: 'Playwright server',
  mcp: 'Playwright MCP',
};

/**
 * Which port and version a child service runs on. `version: null` = the bundled default. Where it
 * listens is not a setting: always on loopback
 * (docs/implementation/decisions.md#the-bridge-is-the-single-way-in).
 */
export interface ServiceSettings {
  readonly port: number;
  readonly version: string | null;
}

/**
 * A service's settings from the config: the Playwright server in the configured version, MCP in
 * the bundled one.
 */
export function serviceSettings(name: ServiceName, config: Config): ServiceSettings {
  if (name === 'playwright') {
    const { port, version } = config.playwright;
    return { port, version };
  }
  return { port: config.mcp.port, version: null };
}

/** The settings with the version resolved (the configured one or the default). */
export interface ResolvedSettings {
  readonly port: number;
  readonly version: string;
}

/** Where a client's request to a service goes: its port while it runs, otherwise why not. */
export type Reachability = { readonly port: number } | { readonly unavailable: string };

export function reachability(
  name: ServiceName,
  status: Pick<ServiceStatus, 'state' | 'port'>,
  enabled: boolean,
): Reachability {
  if (status.state === 'running') return { port: status.port };
  const title = SERVICE_TITLES[name];
  if (!enabled) return { unavailable: `${title} is disabled` };
  return { unavailable: `${title} is not running (state: ${status.state})` };
}

export type ServiceState = 'stopped' | 'starting' | 'running' | 'crashed' | 'failed';

export interface ServiceStatus {
  readonly state: ServiceState;
  /** The version that runs (or will run): the configured one or the bundled default. */
  readonly version: string;
  readonly port: number;
  /** Restarts after crashes since the service was last started. */
  readonly restarts: number;
  /** Exit code of the last unexpected exit, `null` if there was none. */
  readonly exitCode: number | null;
  /**
   * Why the last start failed or the service exited unexpectedly, `null` if there was none.
   * Stays after a successful restart.
   */
  readonly lastError: string | null;
}

export interface RestartPolicy {
  /** Delay before the first restart. Doubles with every crash in a row. */
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  /** Running at least this long before a crash ends the streak of crashes in a row. */
  readonly stableMs: number;
  /** This many crashes in a row and the service is `failed`. */
  readonly maxCrashesInRow: number;
  /**
   * Longest delay between the attempts of a preparation that keeps failing. It never gives up: the
   * cause, such as a network that is not up yet, goes away by itself more often than not.
   */
  readonly prepareMaxDelayMs: number;
}

export const RESTART_POLICY: RestartPolicy = {
  baseDelayMs: 1000,
  maxDelayMs: 30_000,
  stableMs: 60_000,
  maxCrashesInRow: 5,
  prepareMaxDelayMs: 10 * 60_000,
};

export type CrashDecision =
  | { readonly action: 'restart'; readonly crashesInRow: number; readonly delayMs: number }
  | { readonly action: 'fail'; readonly crashesInRow: number };

/**
 * What to do after a crash. `crashesInRow` counts the crashes before this one, `ranForMs` is how
 * long the service ran before it crashed.
 */
export function nextAfterCrash(
  crashesInRow: number,
  ranForMs: number,
  policy: RestartPolicy = RESTART_POLICY,
): CrashDecision {
  const streak = (ranForMs >= policy.stableMs ? 0 : crashesInRow) + 1;
  if (streak >= policy.maxCrashesInRow) return { action: 'fail', crashesInRow: streak };
  const delayMs = Math.min(policy.baseDelayMs * 2 ** (streak - 1), policy.maxDelayMs);
  return { action: 'restart', crashesInRow: streak, delayMs };
}

interface ServiceRunFields {
  readonly state: ServiceState;
  readonly active: ResolvedSettings | null;
  readonly restarts: number;
  readonly exitCode: number | null;
  readonly lastError: string | null;
  readonly crashesInRow: number;
  readonly prepareFailuresInRow: number;
  readonly prepareStuck: boolean;
  readonly runningSince: number | null;
}

/**
 * The state of one supervised child service across its starts, crashes and restarts: the rules of
 * which state follows which event, and which counts reset when. Immutable: every transition returns
 * the next run, or this one when the event can't happen in its state (a stopped service stays
 * stopped when a late event of its old process arrives). Processes, timers, generations and waiters
 * belong to the supervisor, which passes the time in (`nowMs`).
 */
export class ServiceRun implements ServiceRunFields {
  readonly state: ServiceState;
  /** Settings of the current run, until it is stopped. `status()` reports these. */
  readonly active: ResolvedSettings | null;
  readonly restarts: number;
  readonly exitCode: number | null;
  readonly lastError: string | null;
  readonly crashesInRow: number;
  /** Failed preparations since one last succeeded. They don't count as crashes. */
  readonly prepareFailuresInRow: number;
  /** As many preparations have failed as crashes make a service give up. */
  readonly prepareStuck: boolean;
  /** When the port opened in the current run, `null` before and after. */
  readonly runningSince: number | null;

  constructor(fields: ServiceRunFields) {
    this.state = fields.state;
    this.active = fields.active;
    this.restarts = fields.restarts;
    this.exitCode = fields.exitCode;
    this.lastError = fields.lastError;
    this.crashesInRow = fields.crashesInRow;
    this.prepareFailuresInRow = fields.prepareFailuresInRow;
    this.prepareStuck = fields.prepareStuck;
    this.runningSince = fields.runningSince;
  }

  static idle(): ServiceRun {
    return new ServiceRun({
      state: 'stopped',
      active: null,
      restarts: 0,
      exitCode: null,
      lastError: null,
      crashesInRow: 0,
      prepareFailuresInRow: 0,
      prepareStuck: false,
      runningSince: null,
    });
  }

  /** Only a service that is stopped or has given up launches on `start()`. */
  get startable(): boolean {
    return this.state === 'stopped' || this.state === 'failed';
  }

  /**
   * What a caller waiting for the service to settle is released by. A crash is not final, but a
   * preparation that keeps failing is not waited for: it may take for ever.
   */
  get settled(): boolean {
    if (this.state === 'crashed' || this.state === 'starting') return this.prepareStuck;
    return true;
  }

  #with(changes: Partial<ServiceRunFields>): ServiceRun {
    return new ServiceRun({ ...this, ...changes });
  }

  /**
   * A start from `stopped` or `failed`: the counts begin again. Anything else is left as it is
   * (a service that is running, starting or waiting to restart has nothing to start).
   */
  start(active: ResolvedSettings): ServiceRun {
    if (!this.startable) return this;
    return this.#with({
      state: 'starting',
      active,
      restarts: 0,
      exitCode: null,
      lastError: null,
      crashesInRow: 0,
      prepareFailuresInRow: 0,
      prepareStuck: false,
      runningSince: null,
    });
  }

  /** The preparation succeeded: what follows is the process, which counts its crashes. */
  prepared(): ServiceRun {
    if (this.state !== 'starting') return this;
    return this.#with({ prepareFailuresInRow: 0, prepareStuck: false });
  }

  /**
   * The preparation failed. It is tried again after a delay that doubles up to
   * `prepareMaxDelayMs`, without end. Once it is stuck, the crashes before it are forgotten.
   * `undefined` when no preparation could have failed.
   */
  prepareFailed(
    cause: string,
    policy: RestartPolicy = RESTART_POLICY,
  ): { readonly run: ServiceRun; readonly delayMs: number } | undefined {
    if (this.state !== 'starting') return undefined;
    const failures = this.prepareFailuresInRow + 1;
    const stuck = failures >= policy.maxCrashesInRow;
    const run = this.#with({
      state: 'crashed',
      exitCode: null,
      lastError: cause,
      crashesInRow: stuck ? 0 : this.crashesInRow,
      prepareFailuresInRow: failures,
      prepareStuck: stuck,
    });
    const delayMs = Math.min(policy.baseDelayMs * 2 ** (failures - 1), policy.prepareMaxDelayMs);
    return { run, delayMs };
  }

  /** The launch after the delay of a crash. The last error stays until the next start. */
  restarted(active: ResolvedSettings): ServiceRun {
    if (this.state !== 'crashed') return this;
    return this.#with({ state: 'starting', active, restarts: this.restarts + 1 });
  }

  /** The port answers. */
  running(nowMs: number): ServiceRun {
    if (this.state !== 'starting') return this;
    return this.#with({ state: 'running', runningSince: nowMs });
  }

  /**
   * The process ended, or could not be spawned. `cause` is what the status says. The decision says
   * whether it restarts after a delay (`crashed`) or gives up (`failed`). The restart itself is
   * counted by `restarted()`, once the delay is over. `undefined` when no process could have ended:
   * the service is stopped, has given up, or waits to restart.
   */
  crashed(
    code: number | null,
    cause: string,
    nowMs: number,
    policy?: RestartPolicy,
  ): { readonly run: ServiceRun; readonly decision: CrashDecision } | undefined {
    if (this.state !== 'starting' && this.state !== 'running') return undefined;
    const ranForMs = this.runningSince === null ? 0 : nowMs - this.runningSince;
    const decision = nextAfterCrash(this.crashesInRow, ranForMs, policy);
    const run = this.#with({
      state: decision.action === 'fail' ? 'failed' : 'crashed',
      exitCode: code,
      lastError: cause,
      crashesInRow: decision.crashesInRow,
      runningSince: null,
    });
    return { run, decision };
  }

  /** Stopped by the operator: whatever happened stays in the status until the next start. */
  stopped(): ServiceRun {
    return this.#with({ state: 'stopped', active: null, runningSince: null });
  }

  /** `fallback` are the settings a run would use now: reported while no run is active. */
  status(fallback: ResolvedSettings): ServiceStatus {
    const { version, port } = this.active ?? fallback;
    return {
      state: this.state,
      version,
      port,
      restarts: this.restarts,
      exitCode: this.exitCode,
      lastError: this.lastError,
    };
  }
}
