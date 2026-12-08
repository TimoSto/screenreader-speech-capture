#!/usr/bin/env node
import packageJson from '../../package.json' with { type: 'json' };
import { flushOutput, killChildProcessesNow, saveConfig, startBridge } from '../main.js';
import { runBridgeCli } from '../adapters/in/cli/run.js';

const exitCode = await runBridgeCli(process.argv.slice(2), {
  version: packageJson.version,
  env: process.env,
  proc: process,
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  start: startBridge,
  save: saveConfig,
  flush: flushOutput,
  killChildProcessesNow,
});
// `undefined`: the bridge runs, and exits the process itself when it stops.
if (exitCode !== undefined) {
  await flushOutput();
  process.exit(exitCode);
}
