# App dossiers

An **app dossier** is what the screen reader skills know about one app: its environments, what a run
must not do, its pages and the workflows to test. The dossiers of all apps live in one **company
dossier repo**, a git repo that people clone, extend locally or change through merge requests
([why](../implementation/decisions.md#one-company-repo-holds-the-app-dossiers)).

The format and the [validator](#validate) exist. No skill reads or writes a dossier yet
*(planned, [M6](../ROADMAP.md#m6-agents-))*.

[`examples/dossier/`](../../examples/dossier) is a repo with two apps and three shared notes.

## Layout

```
shared/<note>.md                  used by several apps: a component, the sign-in, the shell layout
apps/<app>/app.md                 environments, restrictions, the notes the app uses
apps/<app>/pages/<page>.md        a page of the app
apps/<app>/workflows/<name>.md    a workflow to test
apps/<app>/questions.md           what is still open (no front matter)
```

Apps, pages, workflows, notes and environments have lowercase kebab-case names (`date-picker`).
Other files at the root, such as a `README.md`, and files that aren't markdown are not part of a
dossier.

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
---
```

| Field | Required | Meaning |
|---|---|---|
| `dossier` | yes | The version of the format, `1`. |
| `environments` | yes | At least one name, each `test` or `production`. The addresses are [local](#what-stays-local). |
| `uiLanguage` | no | The language of the app's user interface. |
| `uses` | no | The [shared notes](#shared-notes) that apply to the app. |
| `productionHosts` | no | Hosts (`shop.example.com`, with a port if needed) that are never a test system. |
| `destructive` | no | Actions a run must not trigger without the user's approval, in the words of the UI. |

### Pages

The prose says what is on the page. `path` (`/cart`) is optional and relative to the environment's
base URL, so the same files work on every system.

For a page with more than a few controls, these headings help. Nothing checks them:

- the page title and landmarks, and the heading outline;
- each control with its expected name, role and state;
- what is announced when something changes;
- the start state and test data, and how to get back to it;
- what is known and accepted, so it isn't reported again.

Describe what a user should get, not the markup.
[`returns.md`](../../examples/dossier/apps/shop/pages/returns.md) is a detailed example.

### Workflows

| Field | Required | Meaning |
|---|---|---|
| `page` | yes | The page the workflow starts on: the name of a file in `pages/`. |
| `read-only` | no | `true` if the workflow changes no data. Default `false`. |
| `notes` | no | Shared notes it needs besides those the app uses. |

The body needs a `## Steps` section with a numbered list.

**Write expected announcements by meaning**: the name, role and state, and the message the UI shows,
with where the expectation comes from (visible UI, spec or a person), never from the DOM. Screen
readers, their languages and their verbosity differ between people. An exact wording is optional;
say which screen reader and language it was heard in.

### Shared notes

One kind of file for what several apps have in common: a component of the design system, the
company sign-in, the shell layout most apps sit in. Its front matter is `dossier: 1`. A note can't
list other notes, and an app doesn't inherit anything from another app. Test the shell's own
workflows in a folder of its own under `apps/`.

## What never goes into the repo

- **Passwords, one-time codes and other secrets.** Signing in is the user's job.
- **Base URLs.** They differ between people.
- **Approvals.** The repo can restrict a run, never loosen it: a permission in a file anyone can
  change would act on every clone ([why](../implementation/decisions.md#a-dossier-restricts-a-run-only-the-user-loosens-it)).
- **Reports and transcripts.** They can hold names and account data.

The validator refuses front matter fields named after the first three and a `runs/` folder. **It
can't find a secret written in the prose**: review what you merge.

## What stays local

*(planned, [M6](../ROADMAP.md#m6-agents-))* Each person keeps these outside the clone:

| What | How |
|---|---|
| Path of the clone | In the client's [config file](client.md#bridge-url); a path given in a request wins. Without one, a skill asks once. No dossier repo is a valid setup. |
| Base URLs | Per app and environment, asked once. The user confirms the environment an address belongs to. An address that isn't assigned counts as production. |
| Screen reader | NVDA or JAWS, its language and verbosity. Each run records them. |
| Approvals | What the user allows beyond the dossier, asked again when the dossier's restrictions change. |
| Runs | Reports and findings, per app and workflow. Kept: the last 5 per workflow (configurable), the latest accepted one and pinned ones. A small log says which findings were accepted, rejected or edited. |

Skills write drafts and open questions into the clone, so `git diff` shows what could go into a
merge request. They don't pull, but say when the clone is behind.

## Validate

```bash
npx @screenreader-speech-capture/client dossier validate <path-to-the-repo>
```

It needs no bridge and no VM, so the dossier repo's CI can run it on every merge request. It lists
every problem and exits `1` if there is one, `3` if the folder can't be read
([output](client-cli.md#command-output)).

It checks the required fields and their values, that there are no unknown fields (a typo in
`destructive` would silently drop a restriction), that `uses`, `notes` and `page` name files that
exist, and that the folders hold only what the [layout](#layout) names. Symbolic links are refused.
Markdown links in the prose are not checked.
