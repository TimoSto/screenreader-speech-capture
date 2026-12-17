# App dossiers

An **app dossier** is what the screen reader skills know about one app: its environments, what a run
must not do, its pages and the workflows to test. The dossiers of all apps live in one **dossier
folder**: a plain directory is enough, and [there are several ways to share it](#sharing-the-folder)
([why](../implementation/decisions.md#one-folder-holds-all-app-dossiers)).

The skill [`dossier-author`](agents.md#writing-dossiers-dossier-author) writes one with you, and the
[validator](#validate) checks it. `screenreader-audit` [runs its workflows](agents.md#testing-from-a-dossier).

[`examples/dossier/`](../../examples/dossier) is a folder with three apps and three shared notes.

## Layout

```
shared/<note>.md                  used by several apps: a component, the sign-in, the shell layout
apps/<app>/app.md                 environments, restrictions, the notes the app uses
apps/<app>/pages/<page>.md        a page of the app
apps/<app>/workflows/<name>.md    a workflow to test
apps/<app>/questions.md           what is still open (no front matter)
apps/<app>/labels/<lang>.md       the texts of one more UI language (a glossary)
```

Apps, pages, workflows, notes and environments have lowercase kebab-case names (`date-picker`).
Other files at the root, such as a `README.md`, and files that aren't markdown are not part of a
dossier.

### What an app is

An app has its own purpose, and people open it and test it on its own. The apps of a **platform**, which
share a sign-in and a layout and lead to each other, are each an app; the platform is none
([why](../implementation/decisions.md#a-platform-is-several-apps)):

```
shared/shell.md          the layout: header, app menu, "Log out"
apps/dashboard/          the start page, with a workflow that goes on into tasks
apps/documents/
apps/tasks/
```

An entry of its own in the app menu is a good sign of an app. A detail view or a step inside one is a page.
What the apps share is a [shared note](#shared-notes) each of them `uses`; a task that leads through several
is a [workflow across apps](#workflows-across-apps).

## Format

Each file is markdown. What a program reads is in the YAML front matter between two `---` lines; the
rest is prose for people and agents. Only a few fields are required. What a dossier doesn't say, a
skill asks about and notes in `questions.md`.

### `app.md`

```yaml
---
dossier: 1
environments:
  test: test
  live: production
uiLanguage: en
uses: [company-sso, shell]
productionHosts: [shop.example.com]
destructive: [Place order]
loginPaths: [/login]
---
```

| Field | Required | Meaning |
|---|---|---|
| `dossier` | yes | The version of the format, `1`. |
| `environments` | yes | At least one name, each `test` or `production`. The addresses are [local](#what-stays-local). |
| `uiLanguage` | no | The language the files quote the UI in, as a language tag (`en`). Required for [glossaries](#glossaries). |
| `uses` | no | The [shared notes](#shared-notes) that apply to the app. |
| `productionHosts` | no | Hosts (`shop.example.com`, with a port if needed) that are never a test system. |
| `destructive` | no | Actions a run must not trigger without the user's approval, in the words of the UI. |
| `loginPaths` | no | Paths under the base URL where the user signs in (`/login`). A skill stops there and the user signs in ([safety](agents.md#safety)). If the path differs per UI language, list each (`[/login, /de/login]`). |

### Pages

The prose says what is on the page. `path` (`/cart`) is optional and relative to the environment's
base URL, so the same files work on every system.

Every page gets a **`## Structure`** section: the map a screen reader user finds the way by. It lists
the page title, the heading outline with its levels, the regions and what they hold, skip links, each
table's column headers and the column that names a row, and where each workflow starts. It comes from
what a sighted person sees, a spec or the team, never from the accessibility tree, so a wrong outline
on the page shows up as a finding instead of becoming the expectation.

For a page with more than a few controls, these headings help too. Nothing checks them:

- each control with its name, what it does and its start state;
- what changes on the page, and what nobody must miss;
- the start state and test data, and how to get back to it, where that holds for every workflow on the
  page ([what one workflow needs](#setup-and-reset) goes into the workflow);
- what is known and accepted, so it isn't reported again.

Describe what is there and what happens, not the markup. Name a control by its visible label and its place.
Where that is ambiguous (an icon without text, two buttons with the same label), add a locator that is
made to last: ``Locator: `[data-testid="edit-member"]` ``. It says which element is meant, not what it
is called. No XPaths and no generated ids: they break with the next layout change or build.
[`returns.md`](../../examples/dossier/apps/shop/pages/returns.md) is a detailed example.

### Workflows

| Field | Required | Meaning |
|---|---|---|
| `page` | yes | The page the workflow starts on: the name of a file in `pages/`. |
| `read-only` | no | `true` if the workflow changes no data. Default `false`. |
| `notes` | no | Shared notes it needs besides those the app uses. |
| `apps` | no | The other apps it enters ([workflows across apps](#workflows-across-apps)). |
| `draft` | no | `true` for a workflow a skill [proposed](agents.md#exploring-by-ear-explorative-screenreader-test) and nobody has checked yet. The audit runs a draft only when you name it. Delete the line to accept it; `false` is an error. |

The body needs a `## Steps` section with a numbered list.

**Each step says what happens, not how it sounds**: an action and its outcome, with the source (visible
UI, spec, a shared note or a person, never the DOM). `Activate "Hide Options". The language links
disappear.` The audit [derives](../implementation/decisions.md#a-dossier-says-what-happens-not-how-it-sounds)
from it what must be announced, for the screen reader and language of the run. Say in the dossier what no
rule can supply:

- **how a person gets there**, for a step that moves to something: `(route: …)`, the move an
  experienced screen reader user makes (a heading or its level, a landmark, the table and table
  navigation, a list, finding a text, an element list, a skip link, a first letter in a list), not
  keys: the run maps moves to the keys of NVDA or JAWS. `Tab route: …` adds the way by `Tab` where
  that matters too. Without a route, the run reads and finds with browse mode keys and reaches
  controls with `Tab`;
- where the person continues after a step that ends elsewhere (a row is gone, a dialog closed, a form
  was rejected), and how they find each error when focus doesn't go there;
- what a repeated button must make clear (which row it belongs to), and what an icon is called;
- which changes nobody must miss;
- an announcement or wording that a spec or the team demands, marked as required. It wins over the
  rules.

#### Setup and reset

A workflow that needs certain data to start, or leaves some behind, says so in an optional
`## Setup and reset` section before its steps, so that a test can run more than once:

```markdown
## Setup and reset

- **Needs:** one product in the cart (source: user).
- **Set up:** add any product on its own page with "Add to cart" (source: visible UI).
- **Reset:** not needed, the test system deletes all orders every night (source: user).
```

- **Needs:** the state before step 1, also what must not be there ("no order is open"), and whether the
  run needs the system for itself.
- **Set up:** how to get there: in the UI, through an API or a script, or who can do it.
- **Reset:** how to undo what the workflow leaves behind, or why that isn't needed. It touches only what
  the run created.

Name an API by its method and path, without the address, and say which kind of account it takes, never
its credentials. What holds for the whole app (a nightly reset) stays in `app.md`. Setting up and
resetting change data like any step: the section
[allows nothing](../implementation/decisions.md#a-dossier-says-how-to-set-up-and-reset-it-doesnt-allow-it).
A `read-only` workflow may need data, but doesn't create or reset any.
Nothing checks this section.

#### Workflows across apps

A workflow lives in the app it starts in and names the others it enters:

```yaml
---
page: dashboard
apps: [tasks]
---
```

- **All restrictions apply together**, for the whole run: each app's `destructive`, `productionHosts` and
  `loginPaths`, and those of the shared notes the apps use or the workflow names. If one of the apps is in production, the run is
  read-only.
- The apps need an environment of the same name, and the run uses that one in all of them.
- A step that enters another app says so, with a link to the page there:
  `Activate the tile "Tasks". The page ["My tasks"](../../tasks/pages/my-tasks.md) of the app tasks opens.`
- The steps quote every app in the same `uiLanguage`. In another language, a text's translation comes from the
  glossary of the app that shows it.
- Reports and open questions are filed under the app the workflow is in.

[`look-into-the-cart.md`](../../examples/dossier/apps/intranet/workflows/look-into-the-cart.md) goes from one
app to another and back.

### Shared notes

One kind of file for what several apps have in common: a component of the design system, the
company sign-in, the shell layout most apps sit in. Besides `dossier: 1`, its front matter can hold
restrictions, which add to those of every app that uses the note:

```yaml
---
dossier: 1
loginHosts:
  login.company.example: cloud sign-in
  sso.company.local: on-premises sign-in
productionHosts: [apps.company.example]
destructive: [Log out]
---
```

| Field | Required | Meaning |
|---|---|---|
| `dossier` | yes | The version of the format, `1`. |
| `loginHosts` | no | Where the user signs in, with what each host is. A skill stops there and the user signs in ([safety](agents.md#safety)), whichever host a deployment signs in on. |
| `productionHosts` | no | As in [`app.md`](#appmd): hosts that are never a test system. |
| `destructive` | no | As in [`app.md`](#appmd): for what the note describes, such as "Log out" in the layout. |

A note can't
list other notes, and an app doesn't inherit anything from another app. Test the shell's own
workflows in a folder of its own under `apps/`.

### Glossaries

An app whose UI can switch languages keeps one dossier
([why](../implementation/decisions.md#one-dossier-for-every-ui-language)). The files quote the
`uiLanguage`; each other language gets a glossary, `labels/<lang>.md`, named by its language tag
(`de`, `pt-BR`). Its front matter is `dossier: 1`, and its first table maps each quoted text:

```markdown
| en | de | where |
|---|---|---|
| Save | Speichern | |
| Save | Übernehmen | edit-member |
| Standard | same | |
| Delete all | | |

## Switching

The path starts with `/de`.
```

- `where` is empty (the whole app) or names a page, a workflow or `shared/<note>`, so two identical
  primary texts can differ. The texts of the shared notes the app uses, their
  `destructive` actions too, go into the app's glossary.
- `same`: the text is the same in this language (a configured name, test data). An empty cell: not
  known yet, with an entry in `questions.md`. Nothing is translated at run time.
- `## Switching` (required) says how a run gets the app into the language; `## Formats` (optional)
  holds number and date rules.

A run names its UI language, or the skill asks for it, and records it in the report. A language with
no glossary stops the run before the first step. [`w3c-wai`](../../examples/dossier/apps/w3c-wai) has a
French glossary.

## Sharing the folder

Nothing depends on how the folder gets to people. Skills write drafts and open questions straight
into it.

| Way | What to know |
|---|---|
| Only on your machine | A directory you write by hand or let the skills fill. |
| git repo | History and review: `git diff` shows your changes, a merge request shares them, and CI can [validate](#validate) each one. Recommended for a team. |
| Network share or synced folder | Everyone sees an edit at once, also a skill's draft, with no review. Work on a copy to keep changes to yourself. |
| Copy or zip | Simple, but the copies drift apart. |

## What never goes into the folder

- **Passwords, one-time codes and other secrets.** Signing in is the user's job.
- **Base URLs.** They differ between people.
- **Permissions.** A dossier can restrict a run, never loosen it: a permission in a file others can
  change would act on everyone who uses it ([why](../implementation/decisions.md#a-dossier-restricts-a-run-only-the-user-loosens-it)).
- **Reports and transcripts.** They can hold names and account data.

The validator refuses front matter fields named after the first three and a `runs/` folder. **It
can't find a secret written in the prose**: review what you merge.

## What stays local

The skills keep these outside the dossier folder, in `screenreader-speech-capture/skills/` in the user's
state folder (`~/.local/state`, on Windows `%LOCALAPPDATA%`):

| What | How |
|---|---|
| Path of the dossier folder | A path given in a request wins. Without one, a skill asks once. Having no dossier folder is a valid setup. |
| Base URLs | Per app and environment, asked once. The user confirms the environment an address belongs to. An address that isn't stored counts as production. |
| Screen reader | NVDA or JAWS, its language and verbosity, per bridge. Each report records them. |
| Runs | One report per run, per app and workflow (an explorative run's under `explore`), its transcript next to it (the session's speech and markers, unedited, as `<date-time>.speech.json`), and a log of which findings were accepted, rejected or edited. |

*(planned, [M6](../ROADMAP.md#m6-agents-))* The client's [config file](client.md#bridge-url) holds
these settings, and old reports are pruned with their transcripts (the last 5 per workflow, the latest accepted one and pinned ones are kept).

If the folder is a git clone, skills don't pull, but say when it is behind its remote.

## Validate

```bash
npx app-dossier validate <path-to-the-folder>
```

The command is a [package of its own](https://github.com/TimoSto/dev-skills/tree/main/plugins/app-dossier)
([why](../implementation/decisions.md#dossiers-are-checked-by-a-package-of-their-own)). The agent skills bring
it [along](agents.md#agent-skill). It needs no bridge and no VM, so CI can run it on every change.

It prints one line per problem (`<file>: <what is wrong>`) and per warning (`warning: <file>: …`), then a
count, or that the folder is valid. It exits `0` if the folder is valid, `1` if not and `3` if it can't be
read. With `--json` it prints
`{ status, root, apps, notes, problems: [{ file, message }], warnings: [{ file, message }] }`: `status` is
`valid` or `invalid`, and `file` is relative to `root`.

It checks the required fields and their values, that there are no unknown fields (a typo in
`destructive` would silently drop a restriction), that `uses`, `notes`, `page` and `apps` name something
that exists, that the apps of a workflow have an environment name in common, and that the folders hold
only what the [layout](#layout) names. Symbolic links are refused.
Markdown links in the prose are not checked.

For [glossaries](#glossaries) it checks that `uiLanguage` is set and a language tag, the table's header,
that no text is listed twice for the same place, that `where` names something, that `## Switching`
is there, and that every `destructive` action, also of the notes the app uses, has a
translation. It **warns**, without making the folder invalid, about a quoted text in a workflow's
`## Steps` with no row in any glossary of its apps (quotes in
`(source: …)` don't count) and about a row whose text no file of the app uses any more.
