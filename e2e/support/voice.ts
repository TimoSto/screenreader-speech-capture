import { once } from 'node:events';
import net from 'node:net';

export interface VoiceOptions {
  /** Sent as the `voice=` header. Without it the connection has none. */
  voice?: string;
  /** The code page of the text. Default: `latin1`, which matches the bridge's default. */
  encoding?: 'latin1' | 'utf-8';
}

export interface VoiceConnection {
  /** Sends one line. The bridge may record it a moment later. */
  say(line: string): void;
  /** Closes the connection. Resolves once it is closed. */
  close(): Promise<void>;
}

/**
 * Connects like the SAPI socket voice (docs/usage/speech-capture.md#wire-format): the optional
 * `voice=` header, then CRLF lines.
 */
export async function connectVoice(
  port: number,
  { voice, encoding = 'latin1' }: VoiceOptions = {},
): Promise<VoiceConnection> {
  const socket = net.connect(port, '127.0.0.1');
  await once(socket, 'connect');
  const say = (line: string) => {
    socket.write(Buffer.from(`${line}\r\n`, encoding));
  };
  if (voice !== undefined) say(`voice=${voice}`);
  return {
    say,
    close: async () => {
      // The bridge may have closed it already, for example by stopping.
      if (socket.closed) return;
      const closed = once(socket, 'close');
      socket.end();
      await closed;
    },
  };
}

/** Speaks `lines` over one connection of their own and closes it. */
export async function speak(
  port: number,
  lines: readonly string[],
  options: VoiceOptions = {},
): Promise<void> {
  const connection = await connectVoice(port, options);
  for (const line of lines) connection.say(line);
  await connection.close();
}
