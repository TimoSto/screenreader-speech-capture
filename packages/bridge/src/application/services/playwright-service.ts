import { reachability, type Reachability } from '../../domain/child-service.js';
import type { Config } from '../../domain/config/index.js';
import type { ServiceReachability } from '../ports/in/service-reachability.js';
import type { ChildService } from '../contracts/child-service.js';
import type { ProcessSupervisor } from '../contracts/process-supervisor.js';
import type { ServiceProcess } from '../contracts/service-process.js';

interface PlaywrightServiceDeps {
  supervisor: ProcessSupervisor;
  /** Says whether the service is enabled. */
  config: Pick<Config, 'playwright'>;
}

/** Runs the Playwright server as the configuration says. */
export class PlaywrightService implements ChildService, ServiceProcess, ServiceReachability {
  readonly #deps: PlaywrightServiceDeps;

  constructor(deps: PlaywrightServiceDeps) {
    this.#deps = deps;
  }

  async start(): Promise<void> {
    const { supervisor, config } = this.#deps;
    if (config.playwright.enabled) await supervisor.start();
  }

  stop(): Promise<void> {
    return this.#deps.supervisor.stop();
  }

  reachability(): Reachability {
    const { supervisor, config } = this.#deps;
    return reachability(supervisor.status(), config.playwright.enabled);
  }

  pid(): number | null {
    return this.#deps.supervisor.pid();
  }
}
