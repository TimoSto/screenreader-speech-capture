// Shows a desktop notification when Claude waits for the user. The skills' frontmatter runs it as a
// Claude Code hook, with the hook's input as JSON on stdin. It must never disturb the run: whatever
// fails here, it prints nothing and exits 0. APP_DOSSIER_NOTIFY=off turns it off, and so does
// SR_SPEECH_NOTIFY=off, the switch of the screen reader skills, which have the same hook.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';

/** @typedef {{ title: string, body: string }} Notification */
/** @typedef {{ command: string, args: string[], env?: Record<string, string> }} Command */

const MAX_BODY = 200;
const TIMEOUT_MS = 10_000;

/** The start of every title. */
export const TITLE = 'Claude needs you';

/** The values of a switch that turn it off. */
const OFF = ['0', 'false', 'no', 'off'];

/** A question mark that ends a sentence, not one inside a URL. */
const QUESTION_END = /[?？؟](?=["'”’»)*_`\]]*(?:\s|$))/g;

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
const asRecord = (value) =>
  typeof value === 'object' && value !== null ? /** @type {Record<string, unknown>} */ (value) : {};

/** @param {unknown} value */
const asString = (value) => (typeof value === 'string' ? value : '');

/**
 * @param {unknown} value
 * @returns {unknown[]}
 */
const asList = (value) => (Array.isArray(value) ? value : []);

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
 * At most MAX_BODY characters, with an ellipsis where it was cut.
 * @param {string} text
 * @param {'start' | 'end'} keep
 */
function truncate(text, keep) {
  const chars = [...text];
  if (chars.length <= MAX_BODY) return text;
  return keep === 'end'
    ? `…${chars.slice(1 - MAX_BODY).join('')}`
    : `${chars.slice(0, MAX_BODY - 1).join('')}…`;
}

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
    return truncate(plain(paragraph.slice(0, end.index + 1)), 'end');
  }
  return undefined;
}

/** @param {string} message */
function shorten(message) {
  return truncate(plain(message), 'start');
}

/**
 * @param {Record<string, unknown>} input
 * @returns {string | undefined}
 */
function bodyFor(input) {
  switch (input.hook_event_name) {
    // Only a turn that ends with a question: a finished report or a pause needs no alarm.
    case 'Stop':
      return lastQuestion(asString(input.last_assistant_message));
    // Before the question dialog too, not only before a tool that needs permission.
    case 'PermissionRequest': {
      const toolInput = asRecord(input.tool_input);
      const tool = asString(input.tool_name);
      if (tool === 'AskUserQuestion') {
        const [first] = asList(toolInput.questions);
        return shorten(asString(asRecord(first).question)) || 'Claude has a question.';
      }
      // An MCP tool is called mcp__<server>__<tool>.
      const name = tool.split('__').at(-1) || 'a tool';
      const what = shorten(asString(toolInput.description));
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
  const switches = [env.APP_DOSSIER_NOTIFY, env.SR_SPEECH_NOTIFY];
  if (switches.some((value) => OFF.includes(value?.trim().toLowerCase() ?? ''))) return undefined;
  const fields = asRecord(input);
  const body = bodyFor(fields);
  if (!body) return undefined;
  const folder = plain(
    asString(fields.cwd)
      .split(/[\\/]/)
      .findLast((part) => part !== '') ?? '',
  );
  return { title: folder ? `${TITLE} (${folder})` : TITLE, body };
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
[void]$texts.Item(0).AppendChild($xml.CreateTextNode($env:APP_DOSSIER_NOTIFY_TITLE))
[void]$texts.Item(1).AppendChild($xml.CreateTextNode($env:APP_DOSSIER_NOTIFY_BODY))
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
      env: { APP_DOSSIER_NOTIFY_TITLE: title, APP_DOSSIER_NOTIFY_BODY: body },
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
