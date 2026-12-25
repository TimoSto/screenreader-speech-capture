# Report template

The report is saved locally and stays there: it holds speech and addresses. `dossier-author` may start
a dossier from it later, so keep the section names.

```
# Explorative screen reader test: <page>
Page: <url> | Screen reader: <NVDA/JAWS, version, program language, voice language, verbosity> | Bridge: <url> | Session id: <id>
Dossier: <folder, app/page, the folder's git commit if it has one; or "none (URL-only run)"> | Environment: <name, test or production, or "unknown"> | UI language: <tag, e.g. de>
Depth: <look | fill, and who allowed it>

Written by an AI agent from captured speech and screenshots: one exploration, one screen reader. This is
not a conformance evaluation. Have a person with screen reader experience check what it observed.

## Outline
<what each walk captured, in order, with seq ranges: landmarks, headings, form fields, Tab stops;
then what the screenshot shows that wasn't announced>

## Tasks
<every task from the list: explored, left out by the user, not allowed by the depth, or given up (where, why)>

## Task logs
### <n>. <task>
<numbered steps: the move with its keys and number of presses, or the action, what was visible afterwards, the captured speech (quoted, seq);
where the task stopped and why>

## Proposed workflows
<with a dossier: the file name of each draft and its task; the files hold the text.
URL-only run: each proposal in full, as the workflow file below>

## Observed
<numbered; each: what was announced (quoted, seq), the step, what is visible instead, a tentative judgement
from the judging criteria, and the proposal it went into. "none" if none>

## Created data
<every record created or changed, and where it is; "none" if none>

## Open points
<pages reached that have no file, outcomes that weren't clear, a task whose result was only seen
in the tree; with a dossier, also written to questions.md>

## Decisions
<what you decided where the user gave no answer, and why; "none" if none>

## Not verified
<focus uncertainty, walks stopped at 40, anything a reader of a transcript can't judge (timing, pitch)>
```

Keep the paragraph under the header ("Written by an AI agent …") in every report, in the report's language.

## Proposals

Each proposal is a workflow in the dossier format (run `app-dossier format` and read "Workflow"):

```markdown
---
page: <the start page's file name>
draft: true
read-only: true            # only if the task changed nothing
apps: [<app>]              # only if the task led into other apps of the dossier
---

# <Task, as a goal>

Proposed by an explorative screen reader run on <date>. Unconfirmed: check the steps and the pass
criteria, then delete `draft: true`.

## Steps

1. Jump to the heading "New member" (route: next heading) and on to "Name" (route: Tab). The field is
   empty and required (source: visible UI).
2. Activate "Save" with the name empty. The message "Enter a name" appears under the field, nothing
   is saved (source: visible UI). Nobody must miss this message.

## Pass criteria

- The person learns why nothing was saved.
```

- **Outcomes come from the screenshot** (source: visible UI): what is visible after each step, also
  where the focus outline is. Speech never goes into the file, and neither do the accessibility tree or
  `document.activeElement`: those only tell you where to look.
- **What you observed** becomes a "Nobody must miss …" on the step it belongs to, in terms of what
  happens: "Nobody must miss this message", not "the message isn't announced".
- **Routes** are the moves that got you there, as moves, not keys (`route: heading level 2`). Where
  `Tab` got there too, and the step is in a form, add `Tab route: Tab`.
- **Structure:** if the page file has no `## Structure`, put the outline you captured, where the screenshot
  confirms it, into `questions.md` as a proposal for it: the page file is not yours to change.
- **Names** are the visible labels. Where only the tree gave a name, describe the control by its look
  and put the name into `questions.md`.
- **In the dossier's `uiLanguage`.** A run in another UI language writes the primary text of each
  label from the glossary of its language (the row whose translation is what you saw). A label without
  a row is quoted as you saw it, and `questions.md` gets an entry asking for its primary text and its
  glossary row. Never translate it yourself.
- **The file name** is the task in kebab-case, and it must be new: never overwrite or change an
  existing workflow, draft or not.
- **No data, no addresses:** say "an open order", not its number; leave the test data you typed out,
  or describe its kind ("a name").
- A URL-only run puts the same text into the report's *Proposed workflows* only.
