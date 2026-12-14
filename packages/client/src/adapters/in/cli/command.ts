import type { ManageClientConfig } from '../../../application/ports/in/manage-client-config.js';
import type { NativeInput } from '../../../application/ports/in/native-input.js';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import type { GuardRuns } from '../../../application/ports/in/guard-runs.js';
import type { KeyWalks } from '../../../application/ports/in/key-walks.js';
import type { ValidateDossier } from '../../../application/ports/in/validate-dossier.js';
import type { Option, Values } from './options.js';
import type { CliCommand, CliOutput } from './output.js';

/** Exit codes (docs/usage/client-cli.md#commands). */
export const EXIT = { ok: 0, timeout: 1, bridge: 2, usage: 3, internal: 4 } as const;

export interface CliIo {
  /** The per-user settings behind `config` and the bridge URL. */
  config: ManageClientConfig;
  /** A client for the bridge at `url` (`--url`), or at the configured URL if `undefined`. */
  speech: (url: string | undefined) => SpeechCapture;
  /** The same for native input (`click`, `press`). */
  input: (url: string | undefined) => NativeInput;
  /** Key walks on `input`'s presses (`walk`). */
  walks: (input: Pick<NativeInput, 'recordKeys'>) => KeyWalks;
  /** Checks a dossier folder (`dossier validate`). */
  dossiers: () => ValidateDossier;
  /** The run guard (`guard`, `approve`). */
  guard: () => GuardRuns;
  /** All of stdin, for the hook commands. */
  readStdin: () => Promise<string>;
  /** Whether stdin is a terminal: only a person at one may run `approve`. */
  stdinIsTty: boolean;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  version: string;
  /**
   * The raw value of `SR_SPEECH_SESSION`: the session `session end` ends and the default scope of
   * reads.
   */
  pinnedSession?: string | undefined;
  /**
   * Takes over Ctrl+C for a command that runs until interrupted (`tail`): the returned signal
   * aborts on SIGINT / SIGTERM (and when stdout is closed) instead of the process exiting.
   */
  interrupt: () => AbortSignal;
}

/** One row of `--help`; `usage` is also printed when the positional arguments are wrong. */
export interface HelpLine {
  usage: string;
  description: readonly string[];
}

export interface Command {
  /** The options it takes besides the global ones. */
  options: readonly Option[];
  /** Its rows in `--help`, one per sub-command. */
  help: readonly HelpLine[];
  run: (args: string[], ctx: Context) => Promise<number>;
}

export interface Context {
  values: Values;
  json: boolean;
  io: CliIo;
  /** The bridge client, created on first use (`config` never needs one). */
  speech: () => SpeechCapture;
  /** The native input client, created on first use. */
  input: () => NativeInput;
  /** The key walks on {@link Context.input}. */
  walks: () => KeyWalks;
  /**
   * Prints `json` with --json, `text` otherwise. `json` must be what `command`'s schema
   * (`CLI_OUTPUT` in output.ts) describes: the shapes scripts and agents rely on.
   */
  out: <K extends CliCommand>(command: K, json: CliOutput<K>, text: string) => void;
}
