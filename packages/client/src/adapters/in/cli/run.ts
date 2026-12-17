import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { parseArgs } from 'node:util';
import type { NativeInput } from '../../../application/ports/in/native-input.js';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { EXIT, type CliIo, type Context } from './command.js';
import { COMMANDS } from './commands/index.js';
import { ClientConfigError } from '../../../domain/errors.js';
import { reportError } from './errors.js';
import { commandHelp, helpText } from './help.js';
import { helpJson } from './help-json.js';
import { OPTIONS, UsageError, checkOptions } from './options.js';
import { terminalSafe } from './terminal-text.js';

export { EXIT, type CliIo } from './command.js';
export { helpText } from './help.js';

/**
 * Runs one CLI invocation and returns its exit code. Never rejects: an error a command doesn't
 * expect is a bug and ends with exit code 4, not with Node's 1 ("no match").
 */
export async function runCli(argv: readonly string[], terminal: CliIo): Promise<number> {
  // Speech, names and titles come from outside; a terminal must not act on control characters.
  const io: CliIo = {
    ...terminal,
    stdout: terminalSafe(terminal.stdout),
    stderr: terminalSafe(terminal.stderr),
  };
  // Set properly once the arguments parse; if they don't, a literal --json among them counts.
  const state = { json: argv.includes('--json') };
  try {
    return await dispatch(argv, io, state);
  } catch (error) {
    return reportError(error, io, state.json);
  }
}

async function dispatch(
  argv: readonly string[],
  io: CliIo,
  state: { json: boolean },
): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({ args: [...argv], allowPositionals: true, options: OPTIONS });
  } catch (error) {
    throw new UsageError(errorMessage(error));
  }
  const { values, positionals } = parsed;
  state.json = values.json;
  const [name, ...args] = positionals;
  const command = name !== undefined && Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (values.help) {
    if (name !== undefined && command === undefined) {
      throw unknownCommand(name);
    }
    const only = name !== undefined && command !== undefined ? { name, command } : undefined;
    if (values.json) io.stdout(`${JSON.stringify(helpJson(io.version, only))}\n`);
    else io.stdout(only ? commandHelp(only.name, only.command) : helpText());
    return EXIT.ok;
  }
  if (values.version) {
    io.stdout(`${io.version}\n`);
    return EXIT.ok;
  }
  state.json = values.json || (await jsonByDefault(io, name));

  if (name === undefined) throw new UsageError('Missing command.');
  if (command === undefined) throw unknownCommand(name);
  checkOptions(name, command.options, values);

  let client: SpeechCapture | undefined;
  let input: NativeInput | undefined;
  const ctx: Context = {
    values,
    json: state.json,
    io,
    speech: () => (client ??= io.speech(values.url)),
    input: () => (input ??= io.input(values.url)),
    walks: () => io.walks(ctx.input()),
    out: (_command, json, text) =>
      io.stdout(state.json ? `${JSON.stringify(json)}\n` : `${text}\n`),
  };
  return command.run(args, ctx);
}

function unknownCommand(name: string): UsageError {
  // Released up to 0.14.0, so scripts may still call it.
  const moved =
    name === 'dossier' ? ' Dossiers are checked with `npx app-dossier validate <path>`.' : '';
  return new UsageError(`Unknown command "${name}".${moved}`);
}

/**
 * The `output` setting (`SR_SPEECH_OUTPUT`, then the config file): an agent that forgets --json
 * still gets JSON (docs/usage/client-cli.md#output-format). An invalid value is an error rather than text,
 * which would quietly change the shape, except for `config` itself, so it can repair the file.
 */
async function jsonByDefault(io: CliIo, command: string | undefined): Promise<boolean> {
  try {
    return (await io.config.get('output')).value === 'json';
  } catch (error) {
    if (command === 'config' && error instanceof ClientConfigError) return false;
    throw error;
  }
}
