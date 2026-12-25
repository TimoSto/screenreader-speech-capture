# App dossiers

An **app dossier** is what tests and agents need to know about one app: its environments, what a run must not
do, its pages and the workflows to test. The dossiers of all apps live in one **dossier folder**
([why](../implementation/decisions.md#one-folder-holds-all-app-dossiers)).

Dossiers aren't tied to screen readers, so they have a [package of their own](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/README.md),
`app-dossier`, which the screen reader skills [bring along](agents.md#agent-skills). It is the home of:

- the [format](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/references/dossier-format.md), which `app-dossier format` prints too;
- [the folder](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/README.md#the-dossier-folder), how to share it and what never goes into it;
- the skill [`dossier-author`](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/README.md#write-a-dossier), which writes a dossier with you;
- the [validator](#validate).

[`examples/dossier/`](../../examples/dossier) is a folder with three apps and three shared notes.

## What the screen reader skills do with it

- `screenreader-audit` [runs its workflows](agents.md#testing-from-a-dossier).
- `explorative-screenreader-test` [adds draft workflows](agents.md#exploring-by-ear-explorative-screenreader-test).
- `write-playwright-tests` takes names, data and the setup from it.
- `review-speech-transcript` compares the captured speech with the workflow.

A step in a dossier says what happens, not how it sounds. The audit
[derives](../implementation/decisions.md#a-dossier-says-what-happens-not-how-it-sounds) from it what must be
announced, for the screen reader and language of the run, and maps a step's `route` to the keys of NVDA or JAWS.
Without a route, the run reads and finds with browse mode keys and reaches controls with `Tab`.

Reports and open questions of a workflow across apps are filed under the app the workflow is in.

If the folder is a git clone, skills don't pull, but say when it is behind its remote.

## What stays local

The skills keep these outside the dossier folder, in the user's state folder (`~/.local/state`, on Windows
`%LOCALAPPDATA%`). The first two are in `app-dossier/settings.md`, which `dossier-author` uses too, the others in
`screenreader-speech-capture/skills/`:

| What | How |
|---|---|
| Path of the dossier folder | A path given in a request wins. Without one, a skill asks once. Having no dossier folder is a valid setup. |
| Base URLs | Per app and environment, asked once. The user confirms the environment an address belongs to. An address that isn't stored counts as production. |
| Screen reader | NVDA or JAWS, its language and verbosity, per bridge. Each report records them. |
| Runs | One report per run, per app and workflow (an explorative run's under `explore`), its transcript next to it (the session's speech and markers, unedited, as `<date-time>.speech.json`), and a log of which findings were accepted, rejected or edited. |

*(planned, [M6](../ROADMAP.md#m6-agents-))* The client's [config file](client.md#bridge-url) holds
these settings, and old reports are pruned with their transcripts (the last 5 per workflow, the latest accepted one and pinned ones are kept).

## Validate

```bash
npx app-dossier validate <path-to-the-folder>
```

It needs no bridge and no VM, so CI can run it on every change. What it checks, its output and its exit codes:
[Validate a folder](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/README.md#validate-a-folder).
