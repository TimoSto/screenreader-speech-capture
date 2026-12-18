import { once } from 'node:events';
import net from 'node:net';
import { afterEach, describe } from 'vitest';
import { childProcessRunner } from '../src/adapters/out/process/child-process-runner.js';
import { ProcessTrees } from '../src/adapters/out/process/process-tree.js';
import type { RunningProcess } from '../src/application/ports/out/process-runner.js';
import { FakeProcessRunner, MemoryLogger } from './fakes.js';
import { FAKE_SERVICE } from './processes.js';
import { processRunnerContract, type Program, type Subject } from './process-runner-contract.js';

const started: RunningProcess[] = [];
afterEach(async () => {
  await Promise.all(started.splice(0).map((child) => child.kill()));
});

async function freePort(): Promise<number> {
  const server = net.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as net.AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** The adapter, on a stand-in for a child service. */
async function childProcesses(): Promise<Subject> {
  const trees = new ProcessTrees();
  return {
    port: await freePort(),
    runner: (program) => {
      const runner = childProcessRunner({
        output: new MemoryLogger(),
        trees,
        prepare: ({ port, host }, signal) => {
          if (program === 'is still installing') {
            return new Promise((_, reject) => {
              signal.addEventListener('abort', () => reject(signal.reason as Error));
            });
          }
          const listen = [FAKE_SERVICE, '--port', String(port), '--host', host];
          return Promise.resolve(
            program === 'cannot start'
              ? { command: '/no/such/program', args: [] }
              : {
                  command: process.execPath,
                  args: program === 'exits with 3' ? [...listen, '--exit', '3'] : listen,
                },
          );
        },
      });
      return {
        portOpen: (port) => runner.portOpen(port),
        prepare: async (settings, signal) => {
          const spawn = await runner.prepare(settings, signal);
          return () => {
            const child = spawn();
            started.push(child);
            return child;
          };
        },
      };
    },
  };
}

/** The fake, told to behave as each program does. */
function fakeProcesses(): Promise<Subject> {
  const behave: Record<Program, (fake: FakeProcessRunner) => void> = {
    runs: () => undefined,
    'exits with 3': (fake) => (fake.onSpawn = (child) => child.end({ code: 3 })),
    'cannot start': (fake) => (fake.onSpawn = (child) => child.end({ failure: 'no such file' })),
    'is still installing': (fake) => {
      fake.hold = new Promise(() => undefined);
    },
  };
  return Promise.resolve({
    port: 3100,
    runner: (program) => {
      const fake = new FakeProcessRunner();
      behave[program](fake);
      return fake;
    },
  });
}

describe('ProcessRunner contract: childProcessRunner', () => {
  processRunnerContract(childProcesses);
});

describe('ProcessRunner contract: the fake of the tests', () => {
  processRunnerContract(fakeProcesses);
});
