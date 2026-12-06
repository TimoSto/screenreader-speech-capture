// Runs the fixture for real: a bridge with its Playwright server and Playwright MCP (started by
// the CI job), headless, no native input. Speech comes from a socket like the SAPI voice's.
import net from 'node:net';
import { expect, test } from '@screenreader-speech-capture/client/playwright';

const bridge = process.env.SMOKE_URL ?? 'http://127.0.0.1:5151';
const tcpPort = Number(process.env.SMOKE_TCP_PORT ?? 4449);

// The bridge installs only the full Chromium (`--no-shell`), which `channel: 'chromium'` runs headless.
test.use({ headless: true, channel: 'chromium', speechCaptureFocus: false });

function say(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const voice = net.connect(tcpPort, '127.0.0.1', () => voice.end(`${text}\r\n`, resolve));
    voice.on('error', reject);
  });
}

test('records speech without opening a page', async ({ speech }) => {
  const found = speech.waitForOutput('hello fixture', { timeout: 10_000 });
  await say('hello fixture');
  expect((await found).text).toBe('hello fixture');
});

test('drives a page in the bridge’s browser', async ({ page }) => {
  await page.goto('data:text/html,<title>real</title><h1>Real</h1>');
  await expect(page).toHaveTitle('real');
});

test('Playwright MCP answers through the bridge', async ({ request }) => {
  const headers = { accept: 'application/json, text/event-stream' };
  const response = await request.post(`${bridge}/playwright-mcp`, {
    headers,
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'ci', version: '0' },
      },
    },
  });
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain('"serverInfo"');
});
