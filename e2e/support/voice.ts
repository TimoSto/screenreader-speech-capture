import { once } from 'node:events';
import net from 'node:net';

/**
 * Speaks `lines` like the SAPI socket voice (docs/usage/speech-capture.md#wire-format): one
 * connection, the `voice=` header, CRLF lines, in the bridge's default code page. Resolves once the
 * connection is closed; the bridge may record the lines a moment later.
 */
export async function speak(
  port: number,
  lines: readonly string[],
  { voice }: { voice: string },
): Promise<void> {
  const socket = net.connect(port, '127.0.0.1');
  await once(socket, 'connect');
  const text = [`voice=${voice}`, ...lines].map((line) => `${line}\r\n`).join('');
  socket.end(Buffer.from(text, 'latin1'));
  await once(socket, 'close');
}
