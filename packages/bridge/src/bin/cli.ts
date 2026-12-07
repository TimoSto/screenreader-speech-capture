#!/usr/bin/env node
import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import packageJson from '../../package.json' with { type: 'json' };
import {
  AppError,
  ConfigError,
  flushOutput,
  killChildProcessesNow,
  saveConfig,
  startBridge,
} from '../main.js';
import { runUntilStopped } from '../adapters/in/cli/lifecycle.js';
import { helpText, parseCli, UsageError } from '../adapters/in/cli/options.js';

const report = (message: string): void => {
  process.stderr.write(`screenreader-speech-capture-bridge: ${message}\n`);
};
const fail = (message: string, exitCode = 2): never => {
  report(message);
  process.exit(exitCode);
};

let options: ReturnType<typeof parseCli>;
try {
  options = parseCli(process.argv.slice(2), process.env);
} catch (error) {
  if (!(error instanceof UsageError)) throw error;
  options = fail(`${error.message}\nRun with --help to see the options.`);
}

if (options.help) {
  process.stdout.write(helpText());
  process.exit(0);
}
if (options.version) {
  process.stdout.write(`${packageJson.version}\n`);
  process.exit(0);
}

if (options.saveConfig) {
  // Parsed apart: only flags are saved, and a variable still wins over what is saved.
  const flags = parseCli(process.argv.slice(2), {});
  try {
    const location = await saveConfig({
      settings: flags.overrides,
      envSources: parseCli([], process.env).sources,
      ...(options.configFile === undefined ? {} : { configFile: options.configFile }),
      warn: report,
    });
    const saved = Object.entries(flags.overrides).flatMap(([section, values]) =>
      Object.entries(values).map(([key, value]) => `${section}.${key} = ${JSON.stringify(value)}`),
    );
    process.stdout.write(`Saved ${saved.join(', ')} to ${location}\n`);
  } catch (error) {
    const invalid = error instanceof ConfigError || error instanceof AppError;
    fail(errorMessage(error), invalid ? 2 : 1);
  }
  process.exit(0);
}

// startBridge writes its failures to the bridge log. They go to stderr too: an invalid setting,
// like anything else that fails before the log exists, would otherwise end the process silently.
try {
  await runUntilStopped(
    (cancelStart, logTo) =>
      startBridge({
        version: packageJson.version,
        cancelStart,
        onLog: logTo,
        overrides: options.overrides,
        overrideSources: options.sources,
        ...(options.configFile === undefined ? {} : { configFile: options.configFile }),
      }),
    process,
    // A forced exit must not leave the Playwright server's browsers behind.
    { onForcedExit: killChildProcessesNow, flush: flushOutput },
  );
} catch (error) {
  if (error instanceof ConfigError) fail(error.message);
  const reason = errorMessage(error);
  process.stderr.write(`screenreader-speech-capture-bridge: failed to start: ${reason}\n`);
  await flushOutput();
  process.exit(1);
}
