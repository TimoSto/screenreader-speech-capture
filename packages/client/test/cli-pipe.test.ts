// The executable with a reader that is gone, as after `… | head -c 100`.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const clientDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cli = path.join(clientDir, 'src/bin/cli.ts');

/** Runs the CLI with `closed` closed before it writes, and collects the other stream. */
async function runWithClosed(closed: 'stdout' | 'stderr', args: string[]) {
  const child = spawn(process.execPath, ['--import', 'tsx', cli, ...args], {
    cwd: clientDir,
    env: {
      ...process.env,
      // Not this user's settings.
      SR_SPEECH_CLIENT_CONFIG: path.join(clientDir, 'test', 'no-such-client.json'),
      SR_SPEECH_OUTPUT: 'text',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // At once: the process takes far longer to start than this.
  child[closed].destroy();
  let other = '';
  const open = closed === 'stdout' ? child.stderr : child.stdout;
  open.setEncoding('utf8');
  open.on('data', (chunk: string) => (other += chunk));
  const code = await new Promise<number | null>((resolve) => child.once('close', resolve));
  return { code, other };
}

describe('CLI with a closed pipe (real process)', () => {
  it('ends a command with its own exit code when stdout is closed', async () => {
    expect(await runWithClosed('stdout', ['--help', '--json'])).toEqual({ code: 0, other: '' });
  }, 20_000);

  it('does the same for stderr', async () => {
    expect(await runWithClosed('stderr', ['no-such-command'])).toEqual({ code: 3, other: '' });
  }, 20_000);
});
