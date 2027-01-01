import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bridgeAddress,
  bridgeHost,
  agentCliCommands,
  clientCommands,
  firewallCommand,
  INSTALL_VOICE,
  UPDATE_BRIDGE,
  VOICE_VERSION,
  listensOnLoopbackOnly,
  SKILL_COMMANDS,
  agentPlaywrightCommand,
  playwrightInstall,
  voiceSetup,
  DEFAULT_TCP_PORT,
  DEFAULT_HTTP_PORT,
} from './instructions.js';

describe('voiceSetup', () => {
  const at = (host: string, port = 4449) => voiceSetup({ host, port });

  it('makes one voice per language, named after it', () => {
    expect(
      at('127.0.0.1').voices.map(({ language, id, name }) => ({ language, id, name })),
    ).toEqual([
      { language: 'English', id: 'sscEnglish', name: 'Text To Socket 127.0.0.1:4449 (English)' },
      { language: 'German', id: 'sscGerman', name: 'Text To Socket 127.0.0.1:4449 (German)' },
    ]);
  });

  it('leaves English as add-voice made it and marks German in both registry views', () => {
    const [english, german] = at('127.0.0.1').voices;
    expect(english.commands).toBe(
      'text-to-socket-engine-add-voice sscEnglish "Text To Socket 127.0.0.1:4449 (English)" 127.0.0.1 4449 voice=sscEnglish',
    );
    expect(german.commands).toContain(
      'add-voice sscGerman "Text To Socket 127.0.0.1:4449 (German)"',
    );
    expect(german.commands).toContain(
      "'HKLM\\SOFTWARE\\Microsoft', 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft'",
    );
    // Only German: JAWS reads the first language of a voice and ignores the rest.
    expect(german.commands).toContain(
      'Tokens\\sscGerman\\Attributes" /v Language /t REG_SZ /d 407 /f',
    );
    expect(german.commands).toContain(
      'Tokens\\sscGerman" /v 407 /t REG_SZ /d "Text To Socket 127.0.0.1:4449 (German)" /f',
    );
  });

  it('ends with the removal of the voice register made', () => {
    const { commands, removeDefault } = at('127.0.0.1');
    expect(removeDefault).toBe('text-to-socket-engine-remove-voice textToSocketVoice');
    expect(commands.endsWith(removeDefault)).toBe(true);
  });

  it.each(['127.0.0.1', 'localhost', '0.0.0.0', '::'])(
    'reaches a listener on %s over loopback',
    (host) => {
      expect(at(host).commands).toContain('" 127.0.0.1 4449 ');
    },
  );

  it('keeps the port in the names and out of the ids', () => {
    const { voices } = at('127.0.0.1', 5000);
    expect(voices.map((voice) => voice.id)).toEqual(['sscEnglish', 'sscGerman']);
    expect(voices.map((voice) => voice.name)).toEqual([
      'Text To Socket 127.0.0.1:5000 (English)',
      'Text To Socket 127.0.0.1:5000 (German)',
    ]);
    expect(voices[0].commands).toContain('127.0.0.1 5000 voice=sscEnglish');
  });

  it.each(['::1', '192.168.1.20'])('adds voices that send to %s', (host) => {
    expect(at(host).voices[0].commands).toContain(`" ${host} 4449 voice=sscEnglish`);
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

  it("installs the agent's Playwright in the bridge's version", () => {
    expect(agentPlaywrightCommand('1.65.0')).toBe('npm i -g playwright@1.65.0');
  });

  // The client has versions of its own: the bridge's would install an old client
  // (docs/implementation/decisions.md#playwright-mcp-was-removed).
  it('installs the newest CLI globally and stores the address', () => {
    expect(agentCliCommands('http://win-vm:5151')).toBe(
      'npm i -g @screenreader-speech-capture/client\n' +
        'screenreader-speech-capture-client config set url http://win-vm:5151',
    );
  });

  it('installs the skills as agents.md has it', () => {
    const agents = readFileSync(
      new URL('../../../../../docs/usage/agents.md', import.meta.url),
      'utf8',
    ).replaceAll('\r\n', '\n');
    expect(agents).toContain(SKILL_COMMANDS);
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
    ['English voice', voiceSetup({ host: '127.0.0.1', port: 5000 }).voices[0].commands],
    ['German voice', voiceSetup({ host: '127.0.0.1', port: 5000 }).voices[1].commands],
    ['remove-voice', voiceSetup({ host: '127.0.0.1', port: 5000 }).removeDefault],
    ['firewall', firewallCommand(5151)],
    ['update', UPDATE_BRIDGE],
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
    '"$VoicePackage-add-voice" "$($voice.Id) `"$($voice.Name)`" $VoiceHost $Port voice=$($voice.Id)"',
    '"$VoicePackage-remove-voice" $extra',
    // The same ids in both places: ssc, then the language's name.
    "$VoiceIdPrefix = 'ssc'",
    "Id = $VoiceIdPrefix + ($label -replace '[^0-9A-Za-z]', '')",
    'Name = "$Name ($label)"',
    `$DefaultVoiceId = 'textToSocketVoice'`,
    "$FirewallRuleName = 'screenreader-speech-capture'",
    '-Direction Inbound -Protocol TCP -LocalPort $HttpPort -Action Allow -Profile Any',
    '-RemoteAddress $Address',
  ])('has %s', (part) => {
    expect(script).toContain(part);
  });

  it.each(['IconBase64', 'UpdateIconBase64'])('embeds a whole .ico file in $%s', (name) => {
    const base64 = script.split(`\n$${name} = @'\n`)[1].split("\n'@")[0];
    const icon = Buffer.from(base64, 'base64');
    const images = icon.readUInt16LE(4);
    expect(icon.readUInt16LE(2)).toBe(1);
    expect(images).toBeGreaterThan(0);
    // The last image ends where the file does: nothing is cut off.
    const last = 6 + 16 * (images - 1);
    expect(icon.readUInt32LE(last + 8) + icon.readUInt32LE(last + 12)).toBe(icon.length);
  });

  it('finds the bundled Playwright version in the bridge', () => {
    const server = readFileSync(
      new URL(
        '../../../../bridge/src/adapters/out/playwright/playwright-server.ts',
        import.meta.url,
      ),
      'utf8',
    );
    const pattern = /-match '(DEFAULT_PLAYWRIGHT_VERSION [^\n]*)'\)/.exec(script)![1];
    expect(server).toMatch(new RegExp(pattern.replaceAll("''", "'")));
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

  it.each(['Chrome', 'Chrome for Testing'])(
    'turns the offer to translate off in %s with the policy the docs name',
    (browser) => {
      const docs = readFileSync(
        new URL('../../../../../docs/usage/vm-setup.md', import.meta.url),
        'utf8',
      );
      expect(script).toContain(`'HKLM:\\SOFTWARE\\Policies\\Google\\${browser}'`);
      expect(script).toContain('-Name TranslateEnabled -PropertyType DWord -Value 0');
      expect(docs).toContain(
        `reg add "HKLM\\SOFTWARE\\Policies\\Google\\${browser}" /v TranslateEnabled /t REG_DWORD /d 0 /f`,
      );
    },
  );

  it('is plain ASCII, which Windows PowerShell reads without a byte order mark', () => {
    expect(script).toMatch(/^[\t\n -~]*$/);
  });
});
