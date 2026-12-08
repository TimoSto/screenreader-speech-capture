import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { parseArgs } from 'node:util';
import { type ConfigField, DEFAULT_CONFIG } from '../../../domain/config/index.js';

// Flags and environment variables (docs/usage/configuration.md#cli-flags). Values are only parsed
// here; the configuration checks their ranges and names the flag in its error.

interface Setting {
  /** Flag name without `--`. The environment variable is `SR_SPEECH_` + it in upper snake case. */
  flag: string;
  /** The setting it changes. `undefined` for `--config`, which only selects the file. */
  field?: ConfigField;
  /** `on` / `off`: a switch that sets the setting to `true` / `false`. `list`: comma-separated. */
  kind: 'string' | 'integer' | 'list' | 'on' | 'off';
  arg?: string;
  /** The help's text. `helpText` adds the default from `DEFAULT_CONFIG` where there is one. */
  description: string;
}

const SETTINGS: readonly Setting[] = [
  {
    flag: 'tcp-host',
    field: 'tcp.host',
    kind: 'string',
    arg: '<addr>',
    description: 'Interface for the speech TCP listener',
  },
  {
    flag: 'tcp-port',
    field: 'tcp.port',
    kind: 'integer',
    arg: '<n>',
    description: 'Port the socket voice connects to',
  },
  {
    flag: 'tcp-encoding',
    field: 'tcp.encoding',
    kind: 'string',
    arg: '<enc>',
    description: 'Code page of the incoming text',
  },
  {
    flag: 'http-host',
    field: 'http.host',
    kind: 'string',
    arg: '<addr>',
    description: 'Interface for HTTP, the way in to Playwright and MCP too',
  },
  {
    flag: 'http-port',
    field: 'http.port',
    kind: 'integer',
    arg: '<n>',
    description: 'HTTP API, web UI, Playwright server and MCP',
  },
  {
    flag: 'allowed-hosts',
    field: 'http.allowedHosts',
    kind: 'list',
    arg: '<names>',
    description: 'More host names for the HTTP port, comma-separated (* for any)',
  },
  {
    flag: 'playwright-port',
    field: 'playwright.port',
    kind: 'integer',
    arg: '<n>',
    description: 'Internal loopback port of the Playwright server',
  },
  {
    flag: 'playwright-version',
    field: 'playwright.version',
    kind: 'string',
    arg: '<v>',
    description: 'Playwright version of the server (default: bundled)',
  },
  {
    flag: 'mcp-port',
    field: 'mcp.port',
    kind: 'integer',
    arg: '<n>',
    description: 'Internal loopback port of Playwright MCP',
  },
  {
    flag: 'no-playwright',
    field: 'playwright.enabled',
    kind: 'off',
    description: "Don't start the Playwright server",
  },
  { flag: 'no-mcp', field: 'mcp.enabled', kind: 'off', description: "Don't start Playwright MCP" },
  {
    flag: 'log-level',
    field: 'log.level',
    kind: 'string',
    arg: '<level>',
    description: 'error, warn, info or debug',
  },
  {
    flag: 'bridge-log',
    field: 'log.file',
    kind: 'string',
    arg: '<path>',
    description: 'File for the bridge log',
  },
  {
    flag: 'console-speech',
    field: 'log.consoleSpeech',
    kind: 'on',
    description: 'Also write the speech to the console (feedback loop on the VM!)',
  },
  { flag: 'config', kind: 'string', arg: '<path>', description: 'Use a different config file' },
];

const envName = (flag: string) => `SR_SPEECH_${flag.toUpperCase().replaceAll('-', '_')}`;

/** A flag or environment variable that can't be read. The message names it. */
export class UsageError extends Error {
  override readonly name = 'UsageError';
}

/** Old flag name → new one. */
const RENAMED: Readonly<Record<string, string>> = { host: 'http-host' };

/**
 * Rejects a renamed flag or variable and names the new one. Silently ignoring it would be
 * dangerous: without `SR_SPEECH_HOST=127.0.0.1` the bridge listens on every interface.
 */
function refuseRenamed(values: Readonly<Record<string, unknown>>, env: NodeJS.ProcessEnv): void {
  for (const [old, flag] of Object.entries(RENAMED)) {
    if (values[old] !== undefined) throw new UsageError(`--${old} was renamed to --${flag}`);
    if (env[envName(old)]) {
      throw new UsageError(`${envName(old)} was renamed to ${envName(flag)}`);
    }
  }
}

interface CliOptions {
  /** Settings from flags and environment variables, flags winning. Not validated yet. */
  overrides: Record<string, Record<string, unknown>>;
  /** What set each setting in `overrides`, for example `--tcp-port` or `SR_SPEECH_TCP_PORT`. */
  sources: Map<ConfigField, string>;
  /** `--config` / `SR_SPEECH_CONFIG`. */
  configFile: string | undefined;
  /** `--save-config`: write the settings given as flags to the config file instead of starting. */
  saveConfig: boolean;
  help: boolean;
  version: boolean;
}

const ON = ['1', 'true', 'yes', 'on'];
const OFF = ['0', 'false', 'no', 'off'];

/** The value of one setting, `undefined` when it isn't set. */
function read(setting: Setting, raw: string | boolean, source: string): unknown {
  if (typeof raw === 'boolean') return setting.kind === 'off' ? !raw : raw;
  switch (setting.kind) {
    case 'string':
      return raw;
    case 'list':
      return raw
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part !== '');
    case 'integer':
      if (!/^\d+$/.test(raw)) throw new UsageError(`${source}: must be a whole number`);
      return Number(raw);
    case 'on':
    case 'off': {
      // A switch set by an environment variable: 1/true/yes/on applies it, 0/false/no/off is the
      // same as not setting it.
      const value = raw.toLowerCase();
      if (OFF.includes(value)) return undefined;
      if (!ON.includes(value)) throw new UsageError(`${source}: must be 1 or 0`);
      return setting.kind === 'on';
    }
  }
}

/** Reads the flags in `argv` and the `SR_SPEECH_*` variables in `env`. Flags win. */
export function parseCli(argv: readonly string[], env: NodeJS.ProcessEnv): CliOptions {
  let values: Record<string, string | boolean | undefined>;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      strict: true,
      allowPositionals: false,
      options: {
        ...Object.fromEntries(
          SETTINGS.map((s) => [
            s.flag,
            { type: s.kind === 'on' || s.kind === 'off' ? 'boolean' : 'string' } as const,
          ]),
        ),
        // Only parsed so `refuseRenamed` can name the new flag.
        ...Object.fromEntries(
          Object.keys(RENAMED).map((old) => [old, { type: 'string' } as const]),
        ),
        'save-config': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    }));
  } catch (error) {
    throw new UsageError(errorMessage(error), { cause: error });
  }
  refuseRenamed(values, env);

  const result: CliOptions = {
    overrides: {},
    sources: new Map(),
    configFile: undefined,
    saveConfig: values['save-config'] === true,
    help: values.help === true,
    version: values.version === true,
  };
  for (const setting of SETTINGS) {
    const flag = values[setting.flag];
    const name = envName(setting.flag);
    // An empty environment variable counts as not set (as in the client). An empty flag was typed
    // on purpose, so its empty value counts.
    const fromEnv = env[name] === '' ? undefined : env[name];
    const [raw, source] = flag !== undefined ? [flag, `--${setting.flag}`] : [fromEnv, name];
    if (raw === undefined) continue;
    const value = read(setting, raw, source);
    if (value === undefined) continue;
    if (setting.field === undefined) {
      // An empty path would just be a missing file, so the user's config would be silently skipped.
      if (value === '') throw new UsageError(`${source}: needs a path`);
      result.configFile = value as string;
      continue;
    }
    const [section, key] = setting.field.split('.') as [string, string];
    (result.overrides[section] ??= {})[key] = value;
    result.sources.set(setting.field, source);
  }
  if (
    result.saveConfig &&
    ![...result.sources.values()].some((source) => source.startsWith('--'))
  ) {
    throw new UsageError('--save-config: needs a setting to save, for example --tcp-port 4450');
  }
  return result;
}

/**
 * The default of `field` as the help shows it, from `DEFAULT_CONFIG` so the help can't drift from
 * it. `undefined` where there is nothing to show: a switch, an empty list, no value (`null`).
 */
function defaultOf(field: ConfigField | undefined): string | undefined {
  if (field === undefined) return undefined;
  const [section, key] = field.split('.') as [keyof typeof DEFAULT_CONFIG, string];
  const value: unknown = (DEFAULT_CONFIG[section] as Readonly<Record<string, unknown>>)[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
}

export function helpText(): string {
  const rows = SETTINGS.map((s) => {
    const fallback = defaultOf(s.field);
    return [
      `--${s.flag}${s.arg ? ` ${s.arg}` : ''}`,
      fallback === undefined ? s.description : `${s.description} (default ${fallback})`,
    ];
  });
  rows.push(
    ['--save-config', 'Save the settings given as flags to the config file, and exit'],
    ['-h, --help', 'Show this help'],
    ['-v, --version', 'Show the version'],
  );
  const width = Math.max(...rows.map(([left]) => left!.length)) + 2;
  return [
    'Usage: screenreader-speech-capture-bridge [options]',
    '',
    'Captures what a screen reader says and serves it over HTTP.',
    '',
    'Options:',
    ...rows.map(([left, right]) => `  ${left!.padEnd(width)}${right}`),
    '',
    'Each setting, and --config, can also be set as an environment variable: SR_SPEECH_ plus the',
    'name in upper snake case, for example SR_SPEECH_TCP_PORT=4450 or SR_SPEECH_NO_MCP=1. Flags',
    'win over the environment, which wins over the config file. See docs/usage/configuration.md.',
    '',
  ].join('\n');
}
