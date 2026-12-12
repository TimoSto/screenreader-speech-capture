// Shows a desktop notification when Claude waits for the user. The skills' frontmatter runs it as a
// Claude Code hook, with the hook's input as JSON on stdin. It must never disturb the run: whatever
// fails here, it prints nothing and exits 0. SR_SPEECH_NOTIFY=off turns it off.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';

/** @typedef {{ title: string, body: string }} Notification */
/** @typedef {{ command: string, args: string[], env?: Record<string, string> }} Command */

const MAX_BODY = 200;
const TIMEOUT_MS = 10_000;

/** A question mark that ends a sentence, not one inside a URL. */
const QUESTION_END = /[?？؟](?=["'”’»)*_`\]]*(?:\s|$))/g;

/** Background work after which Claude goes on by itself. A shell isn't: it can be a dev server. */
const RESUMING_TASKS = ['subagent', 'workflow'];

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
const record = (value) =>
  typeof value === 'object' && value !== null ? /** @type {Record<string, unknown>} */ (value) : {};

/** @param {unknown} value */
const string = (value) => (typeof value === 'string' ? value : '');

/**
 * @param {unknown} value
 * @returns {unknown[]}
 */
const list = (value) => (Array.isArray(value) ? value : []);

/**
 * One line without markdown marks and control characters.
 * @param {string} markdown
 */
const plain = (markdown) =>
  markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();

/**
 * The last paragraph that asks something, up to its last question. Too long, it loses its start:
 * the question is at the end.
 * @param {string} message
 */
function lastQuestion(message) {
  const paragraphs = message.replace(/^```.*?^```/gms, '').split(/\n\s*\n/);
  for (const paragraph of paragraphs.reverse()) {
    const end = [...paragraph.matchAll(QUESTION_END)].at(-1);
    if (!end) continue;
    const chars = [...plain(paragraph.slice(0, end.index + 1))];
    return chars.length > MAX_BODY ? `…${chars.slice(1 - MAX_BODY).join('')}` : chars.join('');
  }
  return undefined;
}

/** @param {string} message */
function shorten(message) {
  const chars = [...plain(message)];
  return chars.length > MAX_BODY ? `${chars.slice(0, MAX_BODY - 1).join('')}…` : chars.join('');
}

/**
 * @param {Record<string, unknown>} input
 * @returns {string | undefined}
 */
function bodyFor(input) {
  switch (input.hook_event_name) {
    case 'Stop': {
      const question = lastQuestion(string(input.last_assistant_message));
      if (question) return question;
      const resumes = list(input.background_tasks)
        .map(record)
        .some((task) => task.status === 'running' && RESUMING_TASKS.includes(string(task.type)));
      return resumes ? undefined : 'Claude stopped and waits for you.';
    }
    // Before the question dialog too, not only before a tool that needs permission.
    case 'PermissionRequest': {
      const toolInput = record(input.tool_input);
      const tool = string(input.tool_name);
      if (tool === 'AskUserQuestion') {
        const [first] = list(toolInput.questions);
        return shorten(string(record(first).question)) || 'Claude has a question.';
      }
      // An MCP tool is called mcp__<server>__<tool>.
      const name = tool.split('__').at(-1) || 'a tool';
      const what = shorten(string(toolInput.description));
      return shorten(`Claude asks for permission to use ${name}${what && `: ${what}`}`);
    }
    default:
      return undefined;
  }
}

/**
 * What to show for a hook's input, if anything.
 * @param {unknown} input
 * @param {Record<string, string | undefined>} env
 * @returns {Notification | undefined}
 */
export function notificationFor(input, env) {
  if (env.SR_SPEECH_NOTIFY?.toLowerCase() === 'off') return undefined;
  const fields = record(input);
  const body = bodyFor(fields);
  if (!body) return undefined;
  const folder = plain(
    string(fields.cwd)
      .split(/[\\/]/)
      .findLast((part) => part !== '') ?? '',
  );
  return { title: folder ? `Claude needs you (${folder})` : 'Claude needs you', body };
}

const APPLE_SCRIPT = [
  'on run argv',
  'display notification (item 2 of argv) with title (item 1 of argv)',
  'end run',
];

// A toast needs the ID of an installed app: Windows PowerShell's own.
const POWERSHELL_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$texts = $xml.GetElementsByTagName('text')
[void]$texts.Item(0).AppendChild($xml.CreateTextNode($env:SR_SPEECH_NOTIFY_TITLE))
[void]$texts.Item(1).AppendChild($xml.CreateTextNode($env:SR_SPEECH_NOTIFY_BODY))
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
`;

/**
 * The command that shows it. The text can quote a web page, so it is only ever passed as data
 * (arguments, environment), never as part of a script.
 * @param {string} platform
 * @param {Notification} notification
 * @returns {Command}
 */
export function commandFor(platform, { title, body }) {
  if (platform === 'win32') {
    return {
      // Not `pwsh`: PowerShell 7 can't load the WinRT types.
      command: 'powershell.exe',
      args: [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(POWERSHELL_SCRIPT, 'utf16le').toString('base64'),
      ],
      env: { SR_SPEECH_NOTIFY_TITLE: title, SR_SPEECH_NOTIFY_BODY: body },
    };
  }
  if (platform === 'darwin') {
    return {
      command: 'osascript',
      args: [...APPLE_SCRIPT.flatMap((line) => ['-e', line]), title, body],
    };
  }
  // The body may hold markup, by the desktop notification specification.
  const escaped = body.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return { command: 'notify-send', args: ['-a', 'Claude Code', '--', title, escaped] };
}

async function main() {
  const notification = notificationFor(JSON.parse(await text(process.stdin)), process.env);
  if (!notification) return;
  const { command, args, env } = commandFor(process.platform, notification);
  const child = spawn(command, args, {
    env: { ...process.env, ...env },
    stdio: 'ignore',
    timeout: TIMEOUT_MS,
    windowsHide: true,
  });
  child.on('error', () => {
    // No notification tool on this machine.
  });
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  await main().catch(() => {
    // Bad input: nothing to show.
  });
}
