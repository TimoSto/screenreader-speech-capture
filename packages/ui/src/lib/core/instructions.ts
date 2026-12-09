import { HOST_NAME_PATTERN, PLAYWRIGHT_MCP_PATH } from '@screenreader-speech-capture/shared/rules';

// The short setup steps of the Setup page, filled with the bridge's live values. Their home is
// docs/usage/vm-setup.md (a test checks the commands against it).

/** The port the default socket voice sends to, and the one the bridge listens on by default. */
export const DEFAULT_TCP_PORT = 4449;
export const DEFAULT_HTTP_PORT = 5151;
const DEFAULT_VOICE_HOST = '127.0.0.1';
/**
 * The id of the one socket voice a setup has, whatever port it sends to. A screen reader lists the
 * id, so it is the name to look for in its voice list; the port lives in the display name instead.
 * One name for every setup means one thing to select, in every language of the voice profile.
 */
export const VOICE_ID = 'sscVoice';
/** The voice `text-to-socket-engine-register` makes; `remove-voice` drops it again. */
const DEFAULT_VOICE_ID = 'textToSocketVoice';

/** Pinned: its DLLs are registered with administrator rights (docs/usage/security.md#the-socket-voice). */
export const VOICE_VERSION = '0.0.3';

/** Installs the socket voice and registers the default one. */
export const INSTALL_VOICE = `npm install -g text-to-socket-engine@${VOICE_VERSION}\ntext-to-socket-engine-register`;

export type VoiceSetup = {
  /** What NVDA lists the voice as: its display name, which holds the port. */
  name: string;
  /** What JAWS lists it as: always `sscVoice` (docs/usage/vm-setup.md#voice-names-in-nvda-and-jaws). */
  id: string;
  /** Creates the voice, or re-points it at this address. Idempotent: `add-voice` rewrites the token. */
  addVoice: string;
  /** Drops the voice `register` made, so the lists hold one socket voice and not two. */
  removeDefault: string;
};

/** The socket voice for a bridge that listens on `host` and `port` (`tcp` of the status). */
export function voiceSetup({ host, port }: { host: string; port: number }): VoiceSetup {
  // The voice runs on the bridge's machine, so it reaches a wildcard listener over loopback.
  const target = ['0.0.0.0', '::', 'localhost'].includes(host) ? DEFAULT_VOICE_HOST : host;
  const name = `Text To Socket ${target}:${port}`;
  return {
    name,
    id: VOICE_ID,
    addVoice: `text-to-socket-engine-add-voice ${VOICE_ID} "${name}" ${target} ${port} voice=${VOICE_ID}`,
    // Only needed once, after register: removing an id that is not there creates it and drops it again.
    removeDefault: `text-to-socket-engine-remove-voice ${DEFAULT_VOICE_ID}`,
  };
}

export type BridgeAddress = {
  /** The bridge's URL as another machine reaches it. */
  url: string;
  /** The URL holds `<vm-ip>`: the page's own address wouldn't work from another machine. */
  placeholder: boolean;
};

const isLoopback = (host: string): boolean =>
  ['localhost', '::1', '[::1]'].includes(host) || /^127(\.\d+){3}$/.test(host);

/**
 * The host other machines reach the bridge by, for a page that was opened over loopback: the
 * address `http.host` names, or, for a wildcard, the machine's first external IPv4 address.
 * Nothing better than `localhost` (a loopback-only bridge, a machine with no network) is fine
 * for development.
 */
export function bridgeHost(httpHost: string, externalIPv4: readonly string[]): string {
  if (['0.0.0.0', '::', ''].includes(httpHost)) return externalIPv4[0] ?? 'localhost';
  return isLoopback(httpHost) ? 'localhost' : httpHost;
}

/**
 * The address for the test machine: the one the page was opened with, which evidently reaches the
 * bridge. Opened over loopback (or by a name that doesn't belong in a command), it is the bridge's
 * own host (`bridgeHost`) and HTTP port; `<vm-ip>` stays only while that host is unknown.
 */
export function bridgeAddress(
  page: { hostname: string; origin: string },
  httpPort: number,
  host: string | null = null,
): BridgeAddress {
  const { hostname, origin } = page;
  const plain =
    /^\[[0-9a-fA-F:.]+\]$/.test(hostname) || (hostname !== '*' && HOST_NAME_PATTERN.test(hostname));
  return plain && !isLoopback(hostname) && hostname !== '0.0.0.0'
    ? { url: origin, placeholder: false }
    : host === null
      ? { url: `http://<vm-ip>:${httpPort}`, placeholder: true }
      : {
          url: `http://${host.includes(':') ? `[${host}]` : host}:${httpPort}`,
          placeholder: false,
        };
}

/** Whether `http.host` keeps other machines out. */
export function listensOnLoopbackOnly(httpHost: string): boolean {
  return isLoopback(httpHost);
}

/**
 * Opens the bridge's HTTP port in the Windows firewall (administrator PowerShell), for the test
 * machine only: the port has no authentication. Left unfilled, PowerShell refuses the command.
 */
export function firewallCommand(httpPort: number): string {
  return (
    'New-NetFirewallRule -DisplayName "screenreader-speech-capture" `\n' +
    `  -Direction Inbound -Protocol TCP -LocalPort ${httpPort} -Action Allow -Profile Any \`\n` +
    '  -RemoteAddress <test-machine-ip>'
  );
}

/** Stores the bridge's address for the client, and checks it. */
export function clientCommands(url: string): string {
  return [
    `npx @screenreader-speech-capture/client config set url ${url}`,
    'npx @screenreader-speech-capture/client status',
  ].join('\n');
}

/** The test project's packages, saved as exact versions; Playwright's is the bridge's. */
export function playwrightInstall(version: string): string {
  return `npm i -D --save-exact @screenreader-speech-capture/client @playwright/test@${version} @types/node`;
}

/** The name the bridge's Playwright MCP gets in an MCP client (docs/usage/agents.md#setup). */
const MCP_SERVER_NAME = 'playwright-vm';

/** Claude Code's command that adds the bridge's Playwright MCP. */
export function mcpAddCommand(url: string): string {
  return `claude mcp add --transport http ${MCP_SERVER_NAME} ${url}${PLAYWRIGHT_MCP_PATH}`;
}

/** The entry of an MCP client's configuration for the bridge's Playwright MCP. */
export function mcpClientConfig(url: string): string {
  const server = { type: 'http', url: `${url}${PLAYWRIGHT_MCP_PATH}` };
  return JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: server } }, null, 2);
}

/** Puts text on the viewer's clipboard. */
export interface Clipboard {
  /** `false` when the browser didn't take it. */
  copy(text: string): Promise<boolean>;
}
