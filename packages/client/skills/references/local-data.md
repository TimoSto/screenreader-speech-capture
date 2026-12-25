# What stays on this machine

The dossier folder is shared. What is personal or holds speech stays here, in the skills' local folder:

| System | Folder |
|---|---|
| Linux, macOS | `$XDG_STATE_HOME/screenreader-speech-capture/skills/`, by default under `~/.local/state` |
| Windows | `%LOCALAPPDATA%\screenreader-speech-capture\skills\` |

Ask the shell where it is, as the variable can point elsewhere:
`echo "${XDG_STATE_HOME:-$HOME/.local/state}"`, in PowerShell `$env:LOCALAPPDATA`.

```
settings.md                             the screen reader setup
runs/<app>/<workflow>/<date-time>.md    one report per run, as 2026-05-04-1412.md
runs/<app>/<workflow>/<date-time>.speech.json   its transcript, as 2026-05-04-1412.speech.json
runs/<app>/<workflow>/<date-time>.judge.md      review-speech-transcript's review of it
runs/<app>/explore/<date-time>.md       an explorative run; without a dossier, the host for <app>
runs/log.md                             one line per decision on a finding
```

## `settings.md`

```markdown
- Screen reader at http://vm:5151: NVDA 2026.1, German program, English voice, default verbosity, desktop layout
```

- Read it, and the [dossier settings](#the-dossier-settings), before you ask for something they hold. What the
  request says wins.
- After the user told or confirmed one, write it and say so in one line.
- A stored value is a default that may be out of date: show the ones you use in your next message, so
  the user can correct them. Don't ask about them one by one.
- Never store approvals, passwords, or anything in a URL that signs someone in.

## The dossier settings

The dossier folder and the addresses are in a file shared with the skill `dossier-author`: `app-dossier/settings.md`,
in the folder that holds `screenreader-speech-capture/` (by default `~/.local/state/app-dossier/settings.md`, on
Windows `%LOCALAPPDATA%\app-dossier\settings.md`):

```markdown
- Dossier folder: /home/me/dossiers
- Address shop/test: https://test.shop.example.com
```

- Read and write it like the settings above.
- **The file doesn't exist:** these lines used to be in the `settings.md` above. Use the ones you find there, show
  them in your next message, and copy them into the new file once the user agrees. Leave the old ones; from then
  on only the new file counts.
- **An address is test or production only as the user said** for that app and environment. One that
  isn't stored counts as production until they say, and a host in the app's `productionHosts` is
  production whatever is stored.
- **An app without an address** whose shared layout or sign-in note another app uses too: suggest that app's
  address for the environment of the same name, and store it once the user confirmed it for this app.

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
  [review-speech-transcript](../review-speech-transcript/SKILL.md) read the transcript. Never delete a run.
