// Installs the packed bridge (`pnpm pack` output, or a tarball given as the argument) with `npm install -g` into a temporary prefix,
// outside the workspace, so only what the package declares is there. Then runs its `bin`:
// `--version`, and a start on loopback without services that answers the API and the web UI.
// docs/implementation/development.md#ci--releases
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PACKAGE = '@screenreader-speech-capture/bridge';
const READY_TIMEOUT_MS = 30_000;
const PAGES = ['/api/v1/status', '/ui/', '/ui/settings', '/ui/setup'];

const dir = mkdtempSync(join(tmpdir(), 'sr-pack-smoke-'));
const prefix = join(dir, 'prefix');
let output = '';

try {
  // Without an argument, packs the built bridge the way the Publish workflow does.
  let tarball = process.argv[2];
  if (tarball === undefined) {
    const pack = spawnSync('pnpm', ['--filter', PACKAGE, 'pack', '--pack-destination', dir], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    const file = readdirSync(dir).find((name) => name.endsWith('.tgz'));
    if (pack.status !== 0 || file === undefined) throw new Error('pnpm pack failed');
    tarball = join(dir, file);
  }

  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const install = spawnSync(
    npm,
    ['install', '-g', '--prefix', prefix, '--no-audit', '--no-fund', resolve(tarball)],
    { encoding: 'utf8', shell: process.platform === 'win32' },
  );
  if (install.status !== 0) {
    throw new Error(`npm install -g failed:\n${install.stdout}\n${install.stderr}`);
  }

  // Global installs: `<prefix>/lib/node_modules` on Unix, `<prefix>/node_modules` on Windows.
  const root = join(
    prefix,
    ...(process.platform === 'win32' ? [] : ['lib']),
    'node_modules',
    ...PACKAGE.split('/'),
  );
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    bin: Record<string, string>;
  };
  const [[binName, binPath] = []] = Object.entries(manifest.bin);
  if (binName === undefined || binPath === undefined) throw new Error('package.json has no bin');
  const script = join(root, binPath);
  if (!existsSync(script))
    throw new Error(`bin ${binName} points to ${binPath}, not in the package`);
  const shim = join(prefix, process.platform === 'win32' ? `${binName}.cmd` : `bin/${binName}`);
  if (!existsSync(shim)) throw new Error(`npm created no ${shim}`);

  const version = spawnSync(process.execPath, [script, '--version'], { encoding: 'utf8' });
  if (version.status !== 0 || version.stdout.trim() === '') {
    throw new Error(`--version failed (${version.status}):\n${version.stdout}\n${version.stderr}`);
  }
  console.log(`--version: ${version.stdout.trim()}`);

  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('SR_SPEECH_')),
  );
  const child = spawn(
    process.execPath,
    [
      script,
      ...['--tcp-host', '127.0.0.1', '--tcp-port', '0'],
      ...['--http-host', '127.0.0.1', '--http-port', '0'],
      ...['--no-playwright', '--no-mcp'],
      ...['--config', join(dir, 'config.json')],
      ...['--bridge-log', join(dir, 'bridge.log')],
    ],
    { env: { ...env, NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const collect = (chunk: Buffer) => (output += chunk.toString());
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  try {
    const port = await new Promise<number>((done, fail) => {
      const timer = setTimeout(
        () => fail(new Error('the bridge did not become ready')),
        READY_TIMEOUT_MS,
      );
      const check = () => {
        const found = / HTTP API.* http:\/\/127\.0\.0\.1:(\d+)/.exec(output)?.[1];
        if (found !== undefined && / native input +\S+/.test(output)) {
          clearTimeout(timer);
          done(Number(found));
        }
      };
      child.stdout.on('data', check);
      child.stderr.on('data', check);
      child.once('exit', (code) => {
        clearTimeout(timer);
        fail(new Error(`the bridge exited with ${code} before it was ready`));
      });
    });
    for (const page of PAGES) {
      const response = await fetch(`http://127.0.0.1:${port}${page}`);
      await response.arrayBuffer();
      if (response.status !== 200) throw new Error(`GET ${page}: ${response.status}`);
      console.log(`GET ${page}: 200`);
    }
  } finally {
    child.kill();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error(`--- bridge output ---\n${output}`);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
