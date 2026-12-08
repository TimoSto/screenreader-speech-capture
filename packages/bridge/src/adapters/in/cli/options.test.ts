import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../../domain/config/index.js';
import { helpText, parseCli, UsageError } from './options.js';

describe('parseCli', () => {
  it('maps every flag to its setting and records the flag as the source', () => {
    const options = parseCli(
      [
        '--tcp-host=127.0.0.2',
        '--tcp-port',
        '4450',
        '--tcp-encoding',
        'utf-8',
        '--http-host',
        '127.0.0.1',
        '--http-port',
        '5152',
        '--allowed-hosts',
        'a.example, b.example,',
        '--playwright-port',
        '3001',
        '--playwright-version',
        '1.56.1',
        '--mcp-port',
        '8932',
        '--no-playwright',
        '--no-mcp',
        '--log-level',
        'debug',
        '--bridge-log',
        '/tmp/b.log',
        '--console-speech',
        '--config',
        '/tmp/c.json',
      ],
      {},
    );
    expect(options.overrides).toEqual({
      tcp: { host: '127.0.0.2', port: 4450, encoding: 'utf-8' },
      http: { host: '127.0.0.1', port: 5152, allowedHosts: ['a.example', 'b.example'] },
      playwright: { port: 3001, version: '1.56.1', enabled: false },
      mcp: { port: 8932, enabled: false },
      log: { level: 'debug', file: '/tmp/b.log', consoleSpeech: true },
    });
    expect(options.configFile).toBe('/tmp/c.json');
    expect(options.sources.get('tcp.port')).toBe('--tcp-port');
    expect(options.sources.get('mcp.enabled')).toBe('--no-mcp');
  });

  it('reads SR_SPEECH_* variables, and flags win over them', () => {
    const options = parseCli(['--tcp-port', '4451'], {
      SR_SPEECH_TCP_PORT: '4450',
      SR_SPEECH_HTTP_HOST: '127.0.0.1',
      SR_SPEECH_HTTP_PORT: '5152',
      SR_SPEECH_ALLOWED_HOSTS: '*',
      SR_SPEECH_NO_MCP: '1',
      SR_SPEECH_CONSOLE_SPEECH: 'true',
      SR_SPEECH_CONFIG: '/etc/sr.json',
    });
    expect(options.overrides).toEqual({
      tcp: { port: 4451 },
      http: { host: '127.0.0.1', port: 5152, allowedHosts: ['*'] },
      mcp: { enabled: false },
      log: { consoleSpeech: true },
    });
    expect(options.sources.get('tcp.port')).toBe('--tcp-port');
    expect(options.sources.get('http.port')).toBe('SR_SPEECH_HTTP_PORT');
    expect(options.configFile).toBe('/etc/sr.json');
  });

  it('treats a switch variable that is off or empty as not set', () => {
    const options = parseCli([], { SR_SPEECH_NO_MCP: '0', SR_SPEECH_CONSOLE_SPEECH: '' });
    expect(options.overrides).toEqual({});
    expect(options.sources.size).toBe(0);
  });

  it('treats every empty variable as not set', () => {
    const flags = [...helpText().matchAll(/^ {2}--([a-z-]+)/gm)].map((match) => match[1]!);
    expect(flags).toContain('allowed-hosts');
    const env = Object.fromEntries(
      flags.map((flag) => [`SR_SPEECH_${flag.toUpperCase().replaceAll('-', '_')}`, '']),
    );
    const options = parseCli([], env);
    expect(options.overrides).toEqual({});
    expect(options.sources.size).toBe(0);
    expect(options.configFile).toBeUndefined();
  });

  it('still takes an empty --allowed-hosts as an empty list, over the variable', () => {
    const options = parseCli(['--allowed-hosts='], { SR_SPEECH_ALLOWED_HOSTS: 'a.example' });
    expect(options.overrides).toEqual({ http: { allowedHosts: [] } });
  });

  it('treats an empty SR_SPEECH_CONFIG as not set', () => {
    expect(parseCli([], { SR_SPEECH_CONFIG: '' }).configFile).toBeUndefined();
  });

  it.each([
    [['--config='], {}],
    [['--config', ''], { SR_SPEECH_CONFIG: '/etc/sr.json' }],
  ])('rejects an empty --config in %j %j', (argv, env) => {
    expect(() => parseCli(argv, env)).toThrow(UsageError);
    expect(() => parseCli(argv, env)).toThrow('--config: needs a path');
  });

  it('leaves everything unset without flags and variables', () => {
    expect(parseCli([], {})).toEqual({
      overrides: {},
      sources: new Map(),
      configFile: undefined,
      saveConfig: false,
      help: false,
      version: false,
    });
  });

  it.each([
    [['--tcp-port', 'abc'], {}, '--tcp-port: must be a whole number'],
    [[], { SR_SPEECH_HTTP_PORT: '-1' }, 'SR_SPEECH_HTTP_PORT: must be a whole number'],
    [[], { SR_SPEECH_NO_MCP: 'maybe' }, 'SR_SPEECH_NO_MCP: must be 1 or 0'],
    [['--nope'], {}, "Unknown option '--nope'"],
    [['extra'], {}, 'extra'],
  ])('rejects %j %j, naming the flag or variable', (argv, env, message) => {
    expect(() => parseCli(argv, env)).toThrow(UsageError);
    expect(() => parseCli(argv, env)).toThrow(message);
  });

  it.each([
    [['--host', '127.0.0.1'], {}, '--host was renamed to --http-host'],
    [['--host=127.0.0.1', '--http-host', '::1'], {}, '--host was renamed to --http-host'],
    [[], { SR_SPEECH_HOST: '127.0.0.1' }, 'SR_SPEECH_HOST was renamed to SR_SPEECH_HTTP_HOST'],
    [
      ['--http-host', '127.0.0.1'],
      { SR_SPEECH_HOST: '127.0.0.1' },
      'SR_SPEECH_HOST was renamed to SR_SPEECH_HTTP_HOST',
    ],
  ])('refuses the old name in %j %j, naming the new one', (argv, env, message) => {
    expect(() => parseCli(argv, env)).toThrow(UsageError);
    expect(() => parseCli(argv, env)).toThrow(message);
  });

  it('treats an empty old variable as not set', () => {
    expect(parseCli([], { SR_SPEECH_HOST: '' }).overrides).toEqual({});
  });

  it('knows --help and --version', () => {
    expect(parseCli(['-h'], {}).help).toBe(true);
    expect(parseCli(['--version'], {}).version).toBe(true);
  });
});

describe('--save-config', () => {
  it('is read together with the settings to save', () => {
    expect(parseCli(['--tcp-port', '4450', '--save-config'], {}).saveConfig).toBe(true);
  });

  it.each([
    [['--save-config'], {}],
    [['--save-config', '--config', '/tmp/c.json'], {}],
    [['--save-config'], { SR_SPEECH_TCP_PORT: '4450' }],
  ])('needs a setting given as a flag in %j %j', (argv, env) => {
    expect(() => parseCli(argv, env)).toThrow('--save-config: needs a setting to save');
  });

  it('has no environment variable', () => {
    expect(parseCli([], { SR_SPEECH_SAVE_CONFIG: '1' }).saveConfig).toBe(false);
  });
});

describe('helpText', () => {
  it('lists every flag with its argument', () => {
    const help = helpText();
    expect(help).toContain('--tcp-port <n>');
    expect(help).toContain('--no-mcp');
    expect(help).toContain('--config <path>');
    expect(help).toContain('SR_SPEECH_TCP_PORT');
    expect(help).toContain('--http-host <addr>');
    expect(help).not.toMatch(/--host\b/);
  });

  it('shows the defaults of DEFAULT_CONFIG', () => {
    const line = (flag: string) =>
      helpText()
        .split('\n')
        .find((row) => row.includes(`--${flag} `));
    expect(line('tcp-port')).toContain(`(default ${DEFAULT_CONFIG.tcp.port})`);
    expect(line('tcp-encoding')).toContain(`(default ${DEFAULT_CONFIG.tcp.encoding})`);
    expect(line('http-host')).toContain(`(default ${DEFAULT_CONFIG.http.host})`);
    expect(line('mcp-port')).toContain(`(default ${DEFAULT_CONFIG.mcp.port})`);
    expect(line('log-level')).toContain(`(default ${DEFAULT_CONFIG.log.level})`);
    // Nothing to show: no value (`null`), an empty list.
    expect(line('playwright-version')).toContain('(default: bundled)');
    expect(line('allowed-hosts')).not.toContain('(default');
    expect(line('bridge-log')).not.toContain('(default');
  });
});
