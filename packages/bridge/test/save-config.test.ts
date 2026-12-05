import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const bridgeDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cli = path.join(bridgeDir, 'src/bin/cli.ts');

let dir: string;
let configFile: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sr-speech-save-'));
  configFile = path.join(dir, 'config.json');
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

async function run(args: string[], env: NodeJS.ProcessEnv = {}) {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', cli, ...args, '--save-config', '--config', configFile],
    { cwd: bridgeDir, env: { ...process.env, NO_COLOR: '1', ...env } },
  );
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
  const code = await new Promise<number | null>((resolve) => child.once('close', resolve));
  return { code, stdout, stderr };
}

const saved = async () => JSON.parse(await fs.readFile(configFile, 'utf8')) as unknown;

describe('--save-config (real process)', () => {
  it('creates the config file with the flags only, and exits', async () => {
    const result = await run(['--tcp-port', '5000'], { SR_SPEECH_HTTP_PORT: '5200' });

    expect(result).toEqual({
      code: 0,
      stdout: `Saved tcp.port = 5000 to ${configFile}\n`,
      stderr: '',
    });
    expect(await saved()).toEqual({ tcp: { port: 5000 } });
  }, 20_000);

  it('keeps the other settings of the file, and says when a variable wins', async () => {
    await fs.writeFile(configFile, '{"tcp":{"encoding":"utf-8"},"future":{"setting":1}}');

    const result = await run(['--tcp-port', '5000'], { SR_SPEECH_TCP_PORT: '5001' });

    expect(result.code).toBe(0);
    expect(result.stderr).toContain('SR_SPEECH_TCP_PORT overrides it on the next start');
    expect(await saved()).toEqual({
      tcp: { encoding: 'utf-8', port: 5000 },
      future: { setting: 1 },
    });
  }, 20_000);

  it.each([
    ['an invalid value', ['--tcp-port', '70000'], 'tcp.port'],
    ['a port that is taken by another setting', ['--tcp-port', '5151'], 'already used by'],
  ])(
    'refuses %s and leaves the file alone',
    async (_name, args, message) => {
      const before = '{"buffer":{"maxEntries":50000}}';
      await fs.writeFile(configFile, before);

      const result = await run(args);

      expect(result.code).toBe(2);
      expect(result.stderr).toContain(message);
      expect(await fs.readFile(configFile, 'utf8')).toBe(before);
    },
    20_000,
  );
});
