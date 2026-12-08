import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { StartupError } from '../../../application/ports/out/listener.js';
import { PortUnavailableError } from '../../../application/ports/out/listener.js';
import { listen, listenFailure, ListenError } from './listen.js';

const servers: net.Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((s) => new Promise((resolve) => s.close(() => resolve(undefined)))),
  );
});
const server = () => {
  const s = net.createServer();
  servers.push(s);
  return s;
};

describe('listen', () => {
  it('resolves with the bound port', async () => {
    const port = await listen(server(), '127.0.0.1', 0);
    expect(port).toBeGreaterThan(0);
  });

  it('rejects a port in use with a PortUnavailableError that says so', async () => {
    const port = await listen(server(), '127.0.0.1', 0);
    const error = await listen(server(), '127.0.0.1', port).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PortUnavailableError);
    expect(error).toMatchObject({ port, reason: 'in-use' });
    expect((error as Error).message).toBe(
      `Cannot listen on 127.0.0.1:${port}: the port is already in use (is another bridge running?)`,
    );
  });

  it('rejects an address this machine does not have', async () => {
    const error = await listen(server(), '192.0.2.1', 0).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ListenError);
    expect(error).toMatchObject({ code: 'EADDRNOTAVAIL' });
  });
});

describe('listenFailure', () => {
  const errno = (code: string | undefined, message = 'boom') =>
    Object.assign(new Error(message), { code }) as NodeJS.ErrnoException;

  it('reports a port the system does not allow as unavailable, with a hint for Windows', () => {
    const error = listenFailure(
      errno('EACCES', 'listen EACCES: permission denied 127.0.0.1:4449'),
      '127.0.0.1',
      4449,
    );
    expect(error).toBeInstanceOf(PortUnavailableError);
    expect(error).toMatchObject({ port: 4449, reason: 'denied' });
    expect(error.message).toMatch(/^Cannot listen on 127\.0\.0\.1:4449: the system does not allow/);
    expect(error.message).toContain('excludedportrange');
  });

  it('keeps any other failure a ListenError with the system message', () => {
    const error = listenFailure(errno('EADDRNOTAVAIL', 'no such address'), '192.0.2.1', 80);
    expect(error).toBeInstanceOf(ListenError);
    expect(error).toMatchObject({ code: 'EADDRNOTAVAIL' });
    expect(error.message).toBe('Cannot listen on 192.0.2.1:80: no such address');
    expect(listenFailure(errno(undefined), 'h', 1)).toBeInstanceOf(ListenError);
  });
});

describe('start failures', () => {
  it('are StartupErrors, whose message is logged without a stack', () => {
    expect(new ListenError('x', 'EADDRNOTAVAIL')).toBeInstanceOf(StartupError);
    expect(new PortUnavailableError('x', 1, 'in-use')).toBeInstanceOf(StartupError);
  });
});
