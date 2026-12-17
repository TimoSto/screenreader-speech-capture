# The dossier format

The validator has the last word. Full description:
<https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/dossiers.md>.

```
shared/<note>.md                  used by several apps
apps/<app>/app.md                 required
apps/<app>/pages/<page>.md
apps/<app>/workflows/<name>.md
apps/<app>/questions.md           no front matter
apps/<app>/labels/<lang>.md       glossary of one more UI language
```

Names of apps, pages, workflows, notes and environments are lowercase kebab-case. Nothing else goes
into these folders: no images, no reports.

## What an app is

An app has its own purpose, and people open it and test it on its own; an entry of its own in an app menu is a
good sign. A detail view or a step inside one is a page. A **platform**, whose apps share a sign-in and a
layout, is not an app: each of its apps gets a folder, what they share is a note each of them `uses`, and a
task that leads through several is a [workflow across apps](#workflows-across-apps).

## Front matter

Unknown fields are errors. Leave out what you don't know.

| File | Required | Optional |
|---|---|---|
| `app.md` | `dossier: 1`, `environments:` (name → `test` or `production`) | `uiLanguage` (a language tag, `en`: the language the files quote; required for glossaries), `uses: [note]`, `productionHosts: [host]`, `destructive: [action]`, `loginPaths: [/login]` (where the user signs in, relative to the base URL) |
| page | – (no front matter needed) | `path: /cart`, relative to the base URL |
| workflow | `page:` (a file name in `pages/`, without `.md`) | `read-only: true` if it changes no data, `notes: [note]`, `apps: [app]` ([across apps](#workflows-across-apps)), `draft: true` ([drafts](#drafts)) |
| shared note | `dossier: 1` | `loginHosts:` (host → what it is, `sso.example: company sign-in`) for a sign-in, `productionHosts` and `destructive` as in `app.md`: they add to those of every app that uses the note |
| glossary | `dossier: 1` | – |

`destructive` lists the actions no test may trigger without approval, in the words of the UI. A
missing one can cost real data, so ask for it rather than guess. Only list an environment or a
production host the user named. If the sign-in path differs per language, list each one
(`[/login, /de/login]`): they are matched as written.

## Page

Describe what a user should get, not the markup. Useful headings for a page with more than a few
controls: structure, controls, what changes and who must not miss it, start state and test data, known
and accepted. Leave out what a shared note says.

**`## Structure`** is the map a screen reader user finds the way by, so every page has one. Take it
from what the screenshot shows (sizes, boxes, bars), a spec or the user, never from the tree:

- the page title;
- the heading outline with the levels it should have, as an indented list;
- the regions (a top bar, a search, a navigation, the main content, a sidebar) and what each holds;
- skip links and where they lead;
- for each table its caption or heading, its column headers and the column that names a row;
- where each workflow starts ("Extending starts at the heading 'Current loans'").

Where the screenshot leaves it open (bold text above a group: a heading or not, and which level? a box:
a region?), propose an answer from how the page looks and let the user decide. They may also want a
heading or region the page doesn't show today: write it as their requirement (source: user). The
structure says what should be there; whether a screen reader can jump to it is the audit's to find.

Name a control by its visible label and where it is. Where that doesn't settle which element is meant
(an icon without text, two "Save" buttons, a label that differs from the name in the tree), add a
**locator** that is made to last, a test id or an id someone wrote by hand:

```markdown
- A pencil icon in each row, a button named "Edit" and the member's name.
  Locator: `[data-testid="edit-member"]`.
```

A locator says which element is meant, never what it is called. Leave it out if there is only a
generated id (`:r3:`, `mui-1042`), a class or a position: an XPath breaks with the next layout change
and then points at the wrong control. Say where the control is instead. Workflows use the control's
name from the page file and don't repeat the locator.

What a repeated control must make clear, write as an outcome: "the person can tell which book each
'Extend' belongs to, by `Tab` and by table navigation", not the name it should have, unless a spec or
the user demands one.

## Workflow

Needs a `## Steps` section with a numbered list. Each step is one action and its **outcome**: what is
there or what has changed afterwards, with the source.

```markdown
3. Activate "Save" with the name empty. The message "Enter a name" appears under the field, nothing is
   saved, and the person goes on in the field (source: visible UI, user).
4. Jump to the table "Members" (route: next table) and down its "Name" column to the new member
   (route: table navigation). Its row shows the role (source: visible UI).
```

- **Say how a person gets there** when a step moves to something: `(route: …)`, the move an
  experienced screen reader user makes, never keys. Moves: next heading or a heading level, a
  landmark or region, the table and table navigation (down a column, along a row), a list, find a
  text, an element list, a skip link, a first letter in a list, reading on, the next or previous
  control (`Tab`). "Jump to the heading "Current
  loans" (route: heading level 2)." Where reaching it by `Tab` matters too (a form, a person new to
  screen readers), add `Tab route: …`. The run maps moves to keys.
- **Say where the person continues** after a step that ends away from where it started (a row is gone,
  a dialog closed, the page updated, a form was rejected), and the known place they would jump back to.
  After a rejected form: where focus goes, and how each error is found if it doesn't (an error
  summary with links to the fields, the field with its message).
- **Say what happens, not how it sounds.** "The language links disappear", not "collapsed is announced".
  The audit knows that names, roles, states and changes must be announced, and derives it.
- **Mark what matters** where the outcome doesn't show it: "Nobody must miss this message: it is gone
  after 4 seconds."
- **A required announcement or wording** goes in only if a spec or the user demands it, as such:
  "Required: the remaining time is announced every minute (source: spec 'Booking', 3.2)." It wins over
  the general rules.
- **Source** is one of: visible UI, spec (name it), user, or a shared note. The accessibility tree is
  none.
- An outcome nobody saw or confirmed stays out of the steps; put it in `questions.md`.
- One workflow per goal. An error path that starts differently is its own workflow.

### Setup and reset

A workflow that needs certain data to start, or leaves some behind, gets a `## Setup and reset` section
before `## Steps`:

```markdown
## Setup and reset

- **Needs:** a member without a role; nobody else edits the members meanwhile (source: user).
- **Set up:** "Add member" with a new name (source: visible UI), or `POST /api/members` as an
  administrator (source: spec "Members API").
- **Reset:** delete that member with the pencil icon's "Delete" (source: visible UI).
```

- **Needs** is the state before step 1, also what must not be there, and whether the run needs the system
  for itself.
- **Set up** says how to get there: in the UI, through an API or a script, or who can do it.
- **Reset** undoes what the workflow leaves behind, and only that: never records the run didn't create. If it
  isn't needed or isn't possible, say why ("orders are deleted every night").
- An API is its method and path, without the address, plus the kind of account. No credentials, no record
  ids.
- Leave out a line nobody could answer and ask it in `questions.md`. What holds for the whole app belongs in
  `app.md`.
- A `read-only` workflow may have **Needs**, but nothing to set up or reset: those change data.
- The section allows nothing. Setting up and resetting need the same yes as a step that changes data, and
  an action in `destructive` needs its own.

### Pass criteria

The `## Pass criteria` section says what must be true for the whole workflow, as what the person can do or learns
("learns why nothing was sent"), not as what is heard or announced.

### Workflows across apps

A workflow lives in the app it starts in and names the others it enters: `apps: [tasks]`.

- **What restricts a run** is everything that any of these says: the `app.md` of the workflow's app and of each
  app in `apps`, and the shared notes those apps use or the workflow names. The lists (`destructive`,
  `productionHosts`, `loginPaths`, `loginHosts`) are combined and hold from the first step to the last,
  whichever app the page belongs to. One app in production makes the whole run read-only.
- The apps need an environment of the same name; a run uses that one in all of them.
- A step that enters another app says so and links the page there, as below. The app's name gets no quotation
  marks: they are for the texts of the UI.
- Each page is described in its own app. A page the workflow only passes through gets a short file there.
- The steps quote every app in the same `uiLanguage`.
- Where one app is enough, stop at its border: what the other app does is tested there.

```markdown
2. Activate the tile "Tasks". The page ["My tasks"](../../tasks/pages/my-tasks.md) of the app tasks opens
   (source: visible UI).
```

### Drafts

`draft: true` marks a workflow a skill proposed and nobody has checked yet. `screenreader-audit` runs a
draft only when the user names it. A person accepts it by deleting the line; `draft: false` is an error.

## Glossaries

An app whose UI can switch languages keeps one dossier. The files quote the `uiLanguage`, and each
other language gets a glossary, `labels/<lang>.md`, named by its language tag (`de`, `pt-BR`):

```markdown
---
dossier: 1
---

| en | de | where |
|---|---|---|
| Save | Speichern | |
| Save | Übernehmen | edit-member |
| Missing value for "year" [0010019] | Für "Jahr" fehlt ein Wert [0010019] | |
| Standard | same | |
| Delete all | | |

## Switching

The path starts with `/de` (`/de/cart`).

## Formats

Dates as 14.12.2026, decimal comma.
```

- The columns are `uiLanguage`, this language and `where`. `where` is empty (the whole app) or a page,
  a workflow or `shared/<note>`: it tells two identical primary texts apart.
- One row per quoted text, also those of the shared notes the app uses. A message with a value in it
  is one row, written with the value from the steps.
- `same`: the text is the same in this language (a name from the app's configuration, test data).
  An empty cell: nobody knows it yet. Ask about it in `questions.md`; never translate from memory.
- `## Switching` is required: how a run gets the app into this language. `## Formats` is for number and
  date rules.
- Every `destructive` action, also of the notes the app uses, needs a row with a translation, or the folder
  is invalid.
- A workflow across apps finds each text in the glossary of the app that shows it. Don't copy the row.
- The validator warns about a quoted text in `## Steps` without a row and about a row whose text no file
  of the app uses any more. When you rename a primary text, change its rows in every glossary too.

How a run applies them: [the UI language of a run](ui-language.md).

## Questions

One list item per open question, concrete enough to answer without you: which page or workflow,
what you saw, what depends on it, and who could know ("nobody named yet" if you don't know). Remove an entry once it is answered and its
answer is in the files.
