const DOCS = 'https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage';

/** The steps per package scope. Only the commands: the details stay in `docs/usage`. */
const STEPS: Record<string, (target: string) => string[]> = {
  bridge: (target) => [
    `First time? Follow the [VM setup](${DOCS}/vm-setup.md).`,
    '',
    'To update, stop the bridge on the Windows machine, then install this version and start it:',
    '',
    '```powershell',
    `npm i -g ${target}`,
    'screenreader-speech-capture-bridge',
    '```',
    '',
    `A new version can bring a new Playwright version: see [Updating the bridge](${DOCS}/vm-setup.md#updating-the-bridge).`,
  ],
  client: (target) => [
    `First time? Follow [Setting up a test project](${DOCS}/client.md#setting-up-a-test-project) or, for AI agents, [Agents](${DOCS}/agents.md#setup).`,
    '',
    'To install or update it in a test project:',
    '',
    '```bash',
    `npm i -D ${target}`,
    '```',
    '',
    'Or globally, for the command line and AI agents:',
    '',
    '```bash',
    `npm i -g ${target}`,
    '```',
    '',
    `The agent skills are [updated separately](${DOCS}/agents.md#agent-skills).`,
  ],
};

/** How to install or update to a release, as Markdown; `null` for a package without steps. */
export function installSteps(pkg: { scope: string; name: string }, version: string): string | null {
  const steps = STEPS[pkg.scope]?.(`${pkg.name}@${version}`);
  return steps === undefined ? null : `### Install or update\n\n${steps.join('\n')}`;
}
