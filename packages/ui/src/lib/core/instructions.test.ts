import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bridgeAddress,
  bridgeHost,
  clientCommands,
  firewallCommand,
  INSTALL_VOICE,
  VOICE_VERSION,
  listensOnLoopbackOnly,
  mcpAddCommand,
  mcpClientConfig,
  playwrightInstall,
  voiceSetup,
  DEFAULT_TCP_PORT,
  DEFAULT_HTTP_PORT,
} from './instructions.js';

describe('voiceSetup', () => {
  it('names the one voice sscVoice, and shows every command that makes it', () => {
    expect(voiceSetup({ host: '127.0.0.1', port: 4449 })).toEqual({
      name: 'Text To Socket 127.0.0.1:4449',
      id: 'sscVoice',
      addVoice:
        'text-to-socket-engine-add-voice sscVoice "Text To Socket 127.0.0.1:4449" 127.0.0.1 4449 voice=sscVoice',
      removeDefault: 'text-to-socket-engine-remove-voice textToSocketVoice',
    });
  });

  it.each(['127.0.0.1', 'localhost', '0.0.0.0', '::'])(
    'reaches a listener on %s over loopback',
    (host) => {
      expect(voiceSetup({ host, port: 4449 }).addVoice).toContain('" 127.0.0.1 4449 ');
    },
  );

  it('keeps the port in the name and out of the id', () => {
    const voice = voiceSetup({ host: '127.0.0.1', port: 5000 });
    expect(voice.name).toBe('Text To Socket 127.0.0.1:5000');
    expect(voice.id).toBe('sscVoice');
    expect(voice.addVoice).toContain('127.0.0.1 5000 voice=sscVoice');
  });

  it.each(['::1', '192.168.1.20'])('adds a voice that sends to %s', (host) => {
    expect(voiceSetup({ host, port: 4449 }).addVoice).toContain(`" ${host} 4449 voice=sscVoice`);
  });
});

describe('bridgeAddress', () => {
  const at = (hostname: string, origin = `http://${hostname}:8080`) =>
    bridgeAddress({ hostname, origin }, 5151);

  it.each(['192.168.122.177', 'win-vm', 'vm.lab.example', '[fd00::5]'])(
    'takes the address the page was opened with: %s',
    (hostname) => {
      expect(at(hostname)).toEqual({ url: `http://${hostname}:8080`, placeholder: false });
    },
  );

  it.each(['localhost', '127.0.0.1', '[::1]', '0.0.0.0', 'a;b', '*'])(
    'leaves the address open for %s while the bridge host is unknown',
    (hostname) => {
      expect(at(hostname)).toEqual({ url: 'http://<vm-ip>:5151', placeholder: true });
    },
  );
});

describe('bridgeAddress with the bridge host', () => {
  it('uses the host and the HTTP port when the page is opened over loopback', () => {
    const page = { hostname: 'localhost', origin: 'http://localhost:5151' };
    expect(bridgeAddress(page, 5151, '192.168.1.20')).toEqual({
      url: 'http://192.168.1.20:5151',
      placeholder: false,
    });
    expect(bridgeAddress(page, 5151, 'fd00::5').url).toBe('http://[fd00::5]:5151');
  });

  it('still prefers the address of a page opened by the VM address', () => {
    const page = { hostname: 'win-vm', origin: 'http://win-vm:5151' };
    expect(bridgeAddress(page, 5151, '192.168.1.20').url).toBe('http://win-vm:5151');
  });
});

describe('bridgeHost', () => {
  it.each([
    ['0.0.0.0', ['10.0.0.4', '192.168.1.20'], '10.0.0.4'],
    ['::', ['10.0.0.4'], '10.0.0.4'],
    ['0.0.0.0', [], 'localhost'],
    ['127.0.0.1', ['10.0.0.4'], 'localhost'],
    ['192.168.1.20', ['10.0.0.4'], '192.168.1.20'],
  ])('%s with %j: %s', (httpHost, external, expected) => {
    expect(bridgeHost(httpHost, external)).toBe(expected);
  });
});

describe('listensOnLoopbackOnly', () => {
  it.each([
    ['127.0.0.1', true],
    ['localhost', true],
    ['::1', true],
    ['0.0.0.0', false],
    ['::', false],
    ['192.168.1.20', false],
  ])('%s: %s', (host, expected) => {
    expect(listensOnLoopbackOnly(host)).toBe(expected);
  });
});

describe('commands for the test machine', () => {
  it('stores the address and checks it', () => {
    expect(clientCommands('http://win-vm:5151')).toBe(
      'npx @screenreader-speech-capture/client config set url http://win-vm:5151\n' +
        'npx @screenreader-speech-capture/client status',
    );
  });

  it("installs the bridge's Playwright version, and saves exact versions", () => {
    expect(playwrightInstall('1.65.0')).toContain(' @playwright/test@1.65.0 ');
    expect(playwrightInstall('1.65.0')).toContain(' --save-exact ');
  });

  it('opens the firewall for the test machine only', () => {
    expect(firewallCommand(5151)).toMatch(/ -Profile Any `\n {2}-RemoteAddress <test-machine-ip>$/);
  });

  it('adds the proxied path with Claude Code, as agents.md has it', () => {
    const command = mcpAddCommand('http://<vm-ip>:5151');
    expect(command).toBe(
      'claude mcp add --transport http playwright-vm http://<vm-ip>:5151/playwright-mcp',
    );
    const agents = readFileSync(
      new URL('../../../../../docs/usage/agents.md', import.meta.url),
      'utf8',
    ).replaceAll('\r\n', '\n');
    expect(agents).toContain(command);
  });

  it('points an MCP client at the proxied path', () => {
    expect(JSON.parse(mcpClientConfig('http://win-vm:5151'))).toEqual({
      mcpServers: { 'playwright-vm': { type: 'http', url: 'http://win-vm:5151/playwright-mcp' } },
    });
  });
});

// The page repeats these from the docs (docs/implementation/decisions.md): neither may drift.
describe('the commands in vm-setup.md', () => {
  const docs = readFileSync(
    new URL('../../../../../docs/usage/vm-setup.md', import.meta.url),
    'utf8',
  ).replaceAll('\r\n', '\n');

  it.each([
    ['install', INSTALL_VOICE],
    ['add-voice', voiceSetup({ host: '127.0.0.1', port: 5000 }).addVoice],
    ['remove-voice', voiceSetup({ host: '127.0.0.1', port: 5000 }).removeDefault],
    ['firewall', firewallCommand(5151)],
  ])('has the %s command as the page shows it', (_name, command) => {
    expect(docs).toContain(command);
  });
});

// The script runs the same commands, with its own variables.
describe('scripts/setup-vm.ps1', () => {
  const script = readFileSync(
    new URL('../../../../../scripts/setup-vm.ps1', import.meta.url),
    'utf8',
  ).replaceAll('\r\n', '\n');

  it.each([
    `$DefaultTcpPort = ${DEFAULT_TCP_PORT}`,
    `$HttpPort = ${DEFAULT_HTTP_PORT}`,
    "$VoicePackage = 'text-to-socket-engine'",
    `$VoiceVersion = '${VOICE_VERSION}'`,
    "Invoke-Npm @('install', '-g', \"$VoicePackage@$VoiceVersion\")",
    '"$VoicePackage-register"',
    '"$VoicePackage-add-voice" "$VoiceId `"$Name`" $VoiceHost $Port voice=$VoiceId"',
    '"$VoicePackage-remove-voice" $extra',
    // The same one voice, named the same in both places.
    `$VoiceId = '${voiceSetup({ host: '127.0.0.1', port: DEFAULT_TCP_PORT }).id}'`,
    `$DefaultVoiceId = 'textToSocketVoice'`,
    "$FirewallRuleName = 'screenreader-speech-capture'",
    '-Direction Inbound -Protocol TCP -LocalPort $HttpPort -Action Allow -Profile Any',
    '-RemoteAddress $Address',
  ])('has %s', (part) => {
    expect(script).toContain(part);
  });

  it('embeds a whole .ico file for the shortcut', () => {
    const base64 = /\$IconBase64 = @'\n([\s\S]*?)\n'@/.exec(script)![1];
    const icon = Buffer.from(base64, 'base64');
    const images = icon.readUInt16LE(4);
    expect(icon.readUInt16LE(2)).toBe(1);
    expect(images).toBeGreaterThan(0);
    // The last image ends where the file does: nothing is cut off.
    const last = 6 + 16 * (images - 1);
    expect(icon.readUInt32LE(last + 8) + icon.readUInt32LE(last + 12)).toBe(icon.length);
  });

  it('proposes the saved port and the installed version on a second run', () => {
    expect(script).toContain("'screenreader-speech-capture\\config.json'");
    expect(script).toContain('[int]$config.tcp.port');
    expect(script).toContain('Get-InstalledBridgeVersion');
    expect(script).toContain('ConvertTo-Version $t $installed');
  });

  it('does not write the TCP port again when it is already saved', () => {
    const save = /function Save-TcpPort[\s\S]*?\n}\n/.exec(script)![0];
    expect(save.indexOf('$Saved -eq $Port')).toBeGreaterThan(-1);
    expect(save.indexOf('$Saved -eq $Port')).toBeLessThan(save.indexOf('--save-config'));
  });

  it('never changes or removes a firewall rule', () => {
    expect(script).not.toMatch(/(Set|Remove|Disable)-NetFirewall|netsh /);
  });

  it('is plain ASCII, which Windows PowerShell reads without a byte order mark', () => {
    expect(script).toMatch(/^[\t\n -~]*$/);
  });
});
