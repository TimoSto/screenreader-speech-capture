#!/usr/bin/env node
import packageJson from '../../package.json' with { type: 'json' };
import { ConfigError, flushOutput, killChildProcessesNow, startBridge } from '../main.js';
import { runUntilStopped } from '../adapters/in/cli/lifecycle.js';
import { helpText, parseCli, UsageError } from '../adapters/in/cli/options.js';
import { errorMessage } from '../domain/errors.js';

const fail = (message: string): never => {
  process.stderr.write(`screenreader-speech-capture-bridge: ${message}\n`);
  process.exit(2);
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

// startBridge writes its failures to the bridge log. They go to stderr too: an invalid setting,
// like anything else that fails before the log exists, would otherwise end the process silently.
try {
  await runUntilStopped(
    (cancelStart) =>
      startBridge({
        version: packageJson.version,
        cancelStart,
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
