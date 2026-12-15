import { API_PREFIX } from '@screenreader-speech-capture/shared';
import type { HostFix } from '../application/services/host-fallback.js';
import type { TcpStartupHints } from '../application/services/tcp-startup-service.js';

const VOICE_DOCS = 'docs/usage/vm-setup.md#more-voices--other-ports';

/**
 * The ways to set the TCP port by hand, as startup names them. `pinnedBy`: what sets `tcp.port`
 * if a flag or an environment variable does, for example `--tcp-port`.
 */
export function tcpStartupHints(
  configLocation: string,
  pinnedBy: string | undefined,
): TcpStartupHints {
  return {
    ...(pinnedBy === undefined
      ? {}
      : { pinned: `${pinnedBy} sets this port: choose a free one there` }),
    choosePort: `Start with --tcp-port <port>, or set tcp.port in ${configLocation}`,
    pointVoice: `point the socket voice to it (${VOICE_DOCS})`,
    keepPort: (port) => `start with --tcp-port ${port} next time`,
  };
}

/** The ways to correct a saved listen host this machine can't bind. */
export const howToFixHost: HostFix = (field) =>
  `correct ${field} there, or with \`PUT ${API_PREFIX}/config\` or \`--save-config\``;
