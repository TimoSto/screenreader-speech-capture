// The Claude Code hooks of the run guard (docs/usage/agents.md#run-modes): the hook's JSON on stdin
// in, its answer out. `guard pre-tool-use` and `guard post-tool-use` only read and print.
import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import type { GuardRuns } from '../../../../application/ports/in/guard-runs.js';
import { isClaudeSession } from '../../../../domain/run-guard.js';
import { SESSION_OPTION } from '../options.js';
import { parseHookInput, preToolCall, reportedPageUrl } from './hook-call.js';

const answer = (output: Record<string, unknown>) =>
  JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...output } });

const deny = (reason: string) =>
  answer({ permissionDecision: 'deny', permissionDecisionReason: `Run guard: ${reason}` });

/**
 * The `PreToolUse` answer to `stdin`: `''` lets the call pass to the usual permissions. A call it
 * guards and can't check is denied: it fails closed.
 */
export async function handlePreToolUse(stdin: string, guard: GuardRuns): Promise<string> {
  const input = parseHookInput(stdin);
  if (input === undefined) {
    return deny("stdin isn't a Claude Code hook call, so the call can't be checked.");
  }
  const call = preToolCall(input);
  switch (call.kind) {
    case 'pass':
      return '';
    case 'deny':
      return deny(call.reason);
    case 'add-session':
      if (!isClaudeSession(input.sessionId)) return deny('the hook call has no valid session id.');
      // `allow` is safe: the command is one plain `guard declare` or `guard end`.
      return answer({
        permissionDecision: 'allow',
        updatedInput: {
          ...input.toolInput,
          command: `${call.command} ${SESSION_OPTION} ${input.sessionId}`,
        },
      });
    case 'check':
      for (const action of call.actions) {
        // `check` never rejects; this is the last net for a bug.
        const verdict = await guard.check(input.sessionId, action).catch((error: unknown) => ({
          allow: false as const,
          reason: `the call can't be checked: ${errorMessage(error)}`,
        }));
        if (!verdict.allow) return deny(verdict.reason);
      }
      return '';
  }
}

/**
 * Notes the page a Playwright MCP response reports. Returns a warning for stderr if it couldn't;
 * a `PostToolUse` hook can't undo the call anyway.
 */
export async function handlePostToolUse(
  stdin: string,
  guard: GuardRuns,
): Promise<string | undefined> {
  const input = parseHookInput(stdin);
  const url = input && reportedPageUrl(input);
  if (input === undefined || url === undefined) return undefined;
  try {
    await guard.observePage(input.sessionId, url);
    return undefined;
  } catch (error) {
    return `Run guard: can't note the page: ${errorMessage(error)}`;
  }
}
