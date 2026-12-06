/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access -- koffi is untyped here (optional dependency of the bridge) */
// Windows only: runs a Node script in a console of its own and sends it Ctrl+Break when a line
// arrives on stdin, as a user would at the console. Windows has no SIGTERM, and Node can't send
// Ctrl+Break to another process. Started detached (no console), so the child gets a hidden new
// one; the host attaches to it, ignores the event itself and raises it for everyone on it.
//
// Usage: node ctrl-break-host.mjs <node args of the child...>. Its output and exit code are the
// child's.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const CTRL_BREAK_EVENT = 1;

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

function sendCtrlBreak(pid) {
  // koffi is an optional dependency of the bridge.
  const require = createRequire(new URL('../../packages/bridge/package.json', import.meta.url));
  const kernel32 = require('koffi').load('kernel32.dll');
  const attach = kernel32.func('int __stdcall AttachConsole(uint32_t pid)');
  const ignore = kernel32.func('int __stdcall SetConsoleCtrlHandler(void *handler, int add)');
  const generate = kernel32.func(
    'int __stdcall GenerateConsoleCtrlEvent(uint32_t event, uint32_t group)',
  );
  if (!attach(pid)) throw new Error('AttachConsole failed');
  ignore(null, 1);
  // Group 0: every process on the console.
  if (!generate(CTRL_BREAK_EVENT, 0)) throw new Error('GenerateConsoleCtrlEvent failed');
}

process.stdin.once('data', () => {
  try {
    sendCtrlBreak(child.pid);
  } catch (error) {
    process.stderr.write(`ctrl-break-host: ${error.message}\n`);
    child.kill();
  }
});
