/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access -- koffi is untyped here (optional dependency of the bridge) */
// Windows only: runs a Node script in a console of its own and sends it Ctrl+Break when a line
// arrives on stdin, as a user would at the console. Windows has no SIGTERM, and Node can't send
// Ctrl+Break to another process. Started detached (no console), so the child gets a hidden new
// one. A helper process of its own (`--send <pid>`) attaches to that console and raises the event
// for everyone on it, itself included: it dies of it, and so would the host, if it were on the
// console. (`SetConsoleCtrlHandler(NULL, TRUE)` ignores Ctrl+C only, not Ctrl+Break.)
//
// Usage: node ctrl-break-host.mjs <node args of the child...>. Its output and exit code are the
// child's.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const CTRL_BREAK_EVENT = 1;

if (process.argv[2] === '--send') {
  // koffi is an optional dependency of the bridge.
  const require = createRequire(new URL('../../packages/bridge/package.json', import.meta.url));
  const kernel32 = require('koffi').load('kernel32.dll');
  const freeConsole = kernel32.func('int __stdcall FreeConsole()');
  const attach = kernel32.func('int __stdcall AttachConsole(uint32_t pid)');
  const generate = kernel32.func(
    'int __stdcall GenerateConsoleCtrlEvent(uint32_t event, uint32_t group)',
  );
  // A new process has a console of its own, and AttachConsole fails while it has one.
  freeConsole();
  if (!attach(Number(process.argv[3]))) {
    process.stderr.write('ctrl-break-host: AttachConsole failed\n');
    process.exit(1);
  }
  // Group 0: every process on the console.
  if (!generate(CTRL_BREAK_EVENT, 0)) {
    process.stderr.write('ctrl-break-host: GenerateConsoleCtrlEvent failed\n');
    process.exit(1);
  }
  // The event ends this process too; this is only for a console that ignores it.
  setTimeout(() => process.exit(0), 2000);
} else {
  const child = spawn(process.execPath, process.argv.slice(2), {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);
  child.once('error', (error) => {
    process.stderr.write(`ctrl-break-host: ${error.message}\n`);
    process.exit(1);
  });
  child.once('close', (code) => process.exit(code ?? 1));

  process.stdin.once('data', () => {
    const sender = spawn(process.execPath, [process.argv[1], '--send', String(child.pid)], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    sender.stderr.pipe(process.stderr);
    // Ending with the event gives an odd exit code; 1 is the helper's own failure.
    sender.once('close', (code) => {
      if (code === 1) child.kill();
    });
  });
}
