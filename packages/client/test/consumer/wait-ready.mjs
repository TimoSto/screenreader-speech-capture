// Waits until the bridge's Playwright server and Playwright MCP run (the first start installs them).
import { setTimeout as sleep } from 'node:timers/promises';

const url = process.env.SMOKE_URL ?? 'http://127.0.0.1:5151';
const deadline = Date.now() + Number(process.env.WAIT_MS ?? 600_000);
let last = 'no answer';
while (Date.now() < deadline) {
  try {
    const { playwright, mcp } = await (await fetch(`${url}/api/v1/status`)).json();
    last = `playwright ${playwright.state}, mcp ${mcp.state}`;
    if (playwright.state === 'running' && mcp.state === 'running') {
      console.log(last);
      process.exit(0);
    }
    if ([playwright.state, mcp.state].includes('failed')) break;
  } catch (error) {
    last = String(error);
  }
  await sleep(2000);
}
console.error(`Services did not start: ${last}`);
process.exit(1);
