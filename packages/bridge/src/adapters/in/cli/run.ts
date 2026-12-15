import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  ConfigError,
  type EnvironmentSettings,
} from '../../../application/ports/in/prepare-config.js';
import type { BridgeNotices } from '../../../application/ports/in/run-bridge.js';
import type { ConfigField } from '../../../domain/config/index.js';
import { AppError } from '../../../domain/errors.js';
import { type LifecycleProcess, runUntilStopped, type StoppableBridge } from './lifecycle.js';
import { helpText, parseCli, UsageError } from './options.js';

const NAME = 'screenreader-speech-capture-bridge';

/** What `start` gets: `startBridge`'s options (main.ts). */
export interface StartOptions {
  version: string;
  overrides: unknown;
  overrideSources: ReadonlyMap<ConfigField, string>;
  configFile?: string;
  cancelStart: AbortSignal;
  onLog: (log: BridgeNotices) => void;
}

/** What `save` gets: `saveConfig`'s options (main.ts). */
export interface SaveOptions {
  settings: unknown;
  environment: EnvironmentSettings;
  configFile?: string;
  warn: (message: string) => void;
}

/** The process and the bridge's entry points, wired by bin/cli.ts. */
export interface BridgeCliDeps {
  version: string;
  env: NodeJS.ProcessEnv;
  /** For the signal and crash handlers of a running bridge, and its exit. */
  proc: LifecycleProcess;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  start: (options: StartOptions) => Promise<StoppableBridge>;
  save: (options: SaveOptions) => Promise<string>;
  /** Writes out buffered console output before the process exits. */
  flush: () => Promise<void>;
  /** For an exit that can't wait for the bridge to stop: ends the child processes at once. */
  killChildProcessesNow: () => void;
}

/**
 * Runs one bridge invocation (docs/usage/configuration.md#cli-flags). Resolves with the exit code
 * for the caller to exit with, or with `undefined` once the bridge runs: `runUntilStopped` then
 * exits the process when the bridge stops.
 *
 * Exit codes: 0 done, 2 a flag, variable or setting that is invalid, 1 anything else.
 */
export async function runBridgeCli(
  argv: readonly string[],
  deps: BridgeCliDeps,
): Promise<number | undefined> {
  const report = (message: string) => deps.stderr(`${NAME}: ${message}\n`);

  let options: ReturnType<typeof parseCli>;
  try {
    options = parseCli(argv, deps.env);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    report(`${error.message}\nRun with --help to see the options.`);
    return 2;
  }
  const configFile = options.configFile === undefined ? {} : { configFile: options.configFile };

  if (options.help) {
    deps.stdout(helpText());
    return 0;
  }
  if (options.version) {
    deps.stdout(`${deps.version}\n`);
    return 0;
  }

  if (options.saveConfig) {
    // Parsed apart: only flags are saved, and a variable still wins over what is saved.
    const flags = parseCli(argv, {});
    const variables = parseCli([], deps.env);
    try {
      const location = await deps.save({
        settings: flags.overrides,
        environment: { settings: variables.overrides, sources: variables.sources },
        ...configFile,
        warn: report,
      });
      const saved = Object.entries(flags.overrides).flatMap(([section, values]) =>
        Object.entries(values).map(
          ([key, value]) => `${section}.${key} = ${JSON.stringify(value)}`,
        ),
      );
      deps.stdout(`Saved ${saved.join(', ')} to ${location}\n`);
      return 0;
    } catch (error) {
      report(errorMessage(error));
      return error instanceof ConfigError || error instanceof AppError ? 2 : 1;
    }
  }

  // startBridge writes its failures to the bridge log. They go to stderr too: an invalid setting,
  // like anything else that fails before the log exists, would otherwise end the process silently.
  try {
    await runUntilStopped(
      (cancelStart, onLog) =>
        deps.start({
          version: deps.version,
          overrides: options.overrides,
          overrideSources: options.sources,
          ...configFile,
          cancelStart,
          onLog,
        }),
      deps.proc,
      // A forced exit must not leave the Playwright server's browsers behind.
      { onForcedExit: deps.killChildProcessesNow, flush: deps.flush, report },
    );
    return undefined;
  } catch (error) {
    if (error instanceof ConfigError) {
      report(error.message);
      return 2;
    }
    report(`failed to start: ${errorMessage(error)}`);
    return 1;
  }
}
