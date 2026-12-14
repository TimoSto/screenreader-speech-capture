#!/usr/bin/env node
import { errorDetail } from '@screenreader-speech-capture/shared/rules';
import { hostname } from 'node:os';
import packageJson from '../../package.json' with { type: 'json' };
import { text } from 'node:stream/consumers';
import {
  createClientConfig,
  createKeyWalks,
  createDossierValidator,
  createRunGuard,
  SpeechCaptureClient,
} from '../main.js';
import { closedPipe } from '../adapters/in/cli/closed-pipe.js';
import { SESSION_ENV } from '../adapters/in/cli/options.js';
import { EXIT, runCli } from '../adapters/in/cli/run.js';
import { CLIENT_NAME_ENV, cliClientName } from '../domain/client-name.js';

// `runCli` reports every error itself. Anything thrown outside it is a bug too, and must not end
// with Node's exit code 1, which means "timeout / no match".
const crash = (error: unknown) => {
  process.stderr.write(`Internal error, please report it: ${errorDetail(error)}\n`);
  process.exit(EXIT.internal);
};
process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);

// Watched for every command, not only those that call `interrupt`.
const stdoutClosed = closedPipe(process.stdout);
closedPipe(process.stderr);

/**
 * One client for the speech and the input commands of a call, so a command that uses both checks
 * the bridge's version once.
 */
const clients = new Map<string | undefined, SpeechCaptureClient>();
function client(url: string | undefined): SpeechCaptureClient {
  let found = clients.get(url);
  if (!found) {
    found = new SpeechCaptureClient({
      baseUrl: url,
      env: process.env,
      clientName: cliClientName(process.env[CLIENT_NAME_ENV], hostname()),
    });
    clients.set(url, found);
  }
  return found;
}

process.exitCode = await runCli(process.argv.slice(2), {
  config: createClientConfig(process.env),
  speech: client,
  input: client,
  walks: createKeyWalks,
  dossiers: createDossierValidator,
  guard: () => createRunGuard(process.env),
  readStdin: () => text(process.stdin),
  stdinIsTty: process.stdin.isTTY === true,
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  version: packageJson.version,
  pinnedSession: process.env[SESSION_ENV],
  interrupt,
});

/** Ctrl+C, a kill or a closed stdout (`tail --json | head -3`) end the command normally. */
function interrupt(): AbortSignal {
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  if (stdoutClosed.aborted) stop();
  else stdoutClosed.addEventListener('abort', stop, { once: true });
  return controller.signal;
}
