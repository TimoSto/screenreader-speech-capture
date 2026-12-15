import type { LogSink } from '../adapters/out/log/bridge-log.js';
import type { Prepare } from '../adapters/common/process/service-launch.js';
import type { Clock } from '../application/ports/out/clock.js';
import type { ConfigField } from '../domain/config/index.js';
import type { Logger } from '../application/ports/out/logger.js';
import type { ConfigStore } from '../application/ports/out/config-store.js';
import type { InputInjector } from '../application/ports/out/input-injector.js';
import type { OperatorPrompt } from '../application/ports/out/operator-prompt.js';
import type { ProcessTree } from '../application/ports/out/process-tree.js';
import type { WindowSystem } from '../application/ports/out/window-system.js';

/** Settings of the process the bridge runs in. Each has a default; none is a test hook. */
export interface RuntimeOptions {
  /** Interval of the SSE `: ping` comment. Default 15 s. */
  ssePingMs?: number;
  /** Where Playwright versions are installed. Default: `defaultPlaywrightDir()`. */
  playwrightDir?: string;
  /**
   * Where the web UI build is. Default: `ui/` next to the bundled CLI, which doesn't exist when
   * the bridge runs from source, so a run from source has no UI unless it sets this.
   */
  uiDir?: URL;
  /**
   * Whether the bridge may ask on the console for another TCP port when the configured one can't
   * be used. Default: when stdin and stdout are one terminal. `false`: nobody to ask.
   */
  interactive?: boolean;
}

/**
 * Adapters that replace the real ones. Each is a built port (or the adapter's own launch type);
 * tests pass them to `startBridge`, production code leaves them out.
 */
export interface Replacements {
  /** The config file. Default: `configFile`, or the default location. */
  configStore?: ConfigStore;
  /**
   * Where the bridge log goes. Default: the console and `config.log.file` (`null`: the default
   * log file).
   */
  sinks?: LogSink[];
  clock?: Clock;
  /** Replaces native input (`@jitsi/robotjs`). */
  inputInjector?: InputInjector;
  /** Replaces the window system (`koffi`, Windows only). Only together with `processTree`. */
  windowSystem?: WindowSystem;
  /** Replaces the process tree (`koffi`, Windows only). Only together with `windowSystem`. */
  processTree?: ProcessTree;
  /** Replaces the console prompt that asks for another TCP port. */
  prompt?: OperatorPrompt;
  /** Replaces the Playwright install and `run-server` command. */
  playwrightLaunch?: Prepare;
  /** Replaces the MCP Chromium install and command. */
  mcpLaunch?: Prepare;
}

export interface BridgeOptions {
  version: string;
  /** Settings from flags and environment variables. They win over the config file. */
  overrides?: unknown;
  /** What sets each override, for example `--tcp-port` or `SR_SPEECH_TCP_PORT`. */
  overrideSources?: ReadonlyMap<ConfigField, string>;
  /** The config file. Default: the default location. */
  configFile?: string;
  /** Aborted to give up a start that waits for an answer on the console (a shutdown signal). */
  cancelStart?: AbortSignal;
  /** Gets the `[bridge]` log as soon as there is one, for crashes while the bridge starts. */
  onLog?: (log: Logger) => void;
  /** Settings of the process, each with a default. */
  runtime?: RuntimeOptions;
  /** Adapters that replace the real ones. Production code leaves them out. */
  replacements?: Replacements;
}
