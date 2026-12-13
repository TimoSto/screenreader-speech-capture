# What stays on this machine

The dossier folder is shared. What is personal or holds speech stays here, in the skills' local folder:

| System | Folder |
|---|---|
| Linux, macOS | `$XDG_STATE_HOME/screenreader-speech-capture/skills/`, by default under `~/.local/state` |
| Windows | `%LOCALAPPDATA%\screenreader-speech-capture\skills\` |

Ask the shell where it is, as the variable can point elsewhere:
`echo "${XDG_STATE_HOME:-$HOME/.local/state}"`, in PowerShell `$env:LOCALAPPDATA`.

```
settings.md                             what was asked once
runs/<app>/<workflow>/<date-time>.md    one report per run, as 2026-05-04-1412.md
runs/<app>/<workflow>/<date-time>.speech.json   its transcript, as 2026-05-04-1412.speech.json
runs/<app>/<workflow>/<date-time>.judge.md      evaluate-as-blind-user's reading of it
runs/<app>/explore/<date-time>.md       an explorative run; without a dossier, the host for <app>
runs/log.md                             one line per decision on a finding
runs/active/<session>.json              the run guard's declared run, one per Claude Code session
approvals.json                          origins a person approved for test-data
```

Never write, edit or delete `approvals.json` or a run file: the [run guard](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/agents.md#run-modes)
writes them, and only a person runs `approve`.

## `settings.md`

```markdown
- Dossier folder: /home/me/dossiers
- Address shop/test: https://test.shop.example.com
- Screen reader at http://vm:5151: NVDA 2026.1, German program, English voice, default verbosity, desktop layout
```

- Read it before you ask for one of these. What the request says wins.
- After the user told or confirmed one, write it and say so in one line.
- A stored value is a default that may be out of date: show the ones you use in your next message, so
  the user can correct them. Don't ask about them one by one.
- **An address is test or production only as the user said** for that app and environment. One that
  isn't stored counts as production until they say, and a host in the app's `productionHosts` is
  production whatever is stored.
- Never store approvals, passwords, or anything in a URL that signs someone in.

## The transcript

A run that saves its report also saves its session's speech next to it, under the report's name with
`.speech.json` in place of `.md`. Write it right after `session end`, before the report, as long as
the bridge still has it:

```bash
client speech --session <id> --include-markers --json > '<run>.speech.json' || rm -f '<run>.speech.json'
```

- **Unchanged:** the command's output, every entry and marker, noise included. Don't edit, shorten or
  clean it: someone who judges or diffs it later must not get your reading of it.
- **`"truncated": true`:** keep it, and say in the report's *Environment doubts / not verified* (the
  explorative report: *Not verified*) that the transcript has a gap.
- **The command failed** (exit `2`–`4`, for example a session of an earlier bridge run): no file. Say
  why in the same section. A missing transcript doesn't stop the run.
- Both files stay and go together, with a `.judge.md` if
  [evaluate-as-blind-user](../evaluate-as-blind-user/SKILL.md) read the transcript. Never delete a run.
