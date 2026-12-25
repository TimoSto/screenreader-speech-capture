# Report template

```
# Screen reader test: <task name>
Page: <url> | Screen reader: <NVDA/JAWS, version, program language, voice language, verbosity; "unknown" for what the user can't say> | Bridge: <url> | Session id: <id>
WCAG: <version the references use, 2.2 unless the user named another>
Dossier: <app/workflow, the folder's git commit if it has one; or none> | Environment: <name, test or production> | UI language: <tag, e.g. de>

Written by an AI agent from captured speech: one workflow, one screen reader. This is not a conformance
evaluation. Have a person with screen reader experience check the findings.

## Summary
<2-3 sentences: did the workflow work for a screen reader user? count of steps pass / fail / unclear / open / not run,
count of page findings per severity; count of possible support differences, and of the steps that fail only because of them>

## Steps
### 1. <action> — PASS | FAIL | UNCLEAR | OPEN | NOT RUN
- Input: <the move (route, or Tab route) and its `press <keys>` with the number of presses, or `fill` for typing; note a Playwright `click` used to get past a keyboard failure>
- Expected: <the announcement from the agreed plan> (<outcome it follows from, and the outcome's source>)
- Heard (seq 41-44; capture status, if captured: silent | no-speech | timeout): "<exact text from the bridge>"
- Evidence: <DOM/snapshot detail from the Playwright CLI, e.g. button has no accessible name>
- Findings: <F1, S1, or none>

## Page findings
<most severe first; "none" if there are none>

### F1. <what is wrong> — Critical | Serious | Moderate | Minor
- Steps: <step numbers, seq>
- WCAG: <number, name, level, e.g. 4.1.2 Name, Role, Value (A); or "no criterion identified">
- Impact: <what this means for the user>
- Fix: <likely cause and suggested fix>
- Decision: <saved runs only: open | accepted | rejected: why | edited: what>

## Possible support differences
<the markup passed the check, but the expected speech didn't come; most severe first; "none" if there are none>

### S1. <what wasn't announced> — Critical | Serious | Moderate | Minor
- Steps: <step numbers, seq; how often it was silent, e.g. 1 of 1>
- Markup check: <what was checked and the result, quoted from the snapshot or `eval`>
- WCAG: none cited; whether this screen reader and browser must be supported is the team's decision
- Impact: <what this means for the user>
- Fix: <a way to make it heard, if you know one; otherwise "cause unknown">
- Decision: <saved runs only: open | accepted | rejected: why | edited: what>

## Open questions
<gaps still unanswered, and the steps each one holds up; leave out if none>

## Dossier differences
<where the page and the dossier disagree, and what the user said; leave out if none>

## Environment doubts / not verified
<focus uncertainty, wording that depends on verbosity, noise ignored, anything unverified>
```

Keep the paragraph under the header ("Written by an AI agent …") in every report, in the report's language.

`OPEN`: the step ran, but its verdict waits for an answer. `NOT RUN`: say why.

## Severity

Rate what the finding or possible support difference does to the user in this workflow, whatever the WCAG
level says and whoever is the cause.

| Severity | The user |
|---|---|
| Critical | can't complete the workflow, or triggers something unintended without knowing. |
| Serious | can complete it only with much effort, guessing or a high risk of mistakes (an unnamed field, an error that isn't announced). |
| Moderate | is slowed down or confused, but finds the way (an odd focus order, a missing state that other speech makes up for). |
| Minor | is mildly bothered (duplicate or wordy speech). |

Environment doubts get no severity and no WCAG reference: they aren't findings.

## WCAG references

Common matches for what a screen reader run shows. Numbers and levels are the same in WCAG 2.1 and
2.2.

| Observed | Criterion |
|---|---|
| An image or icon control without a text alternative | 1.1.1 Non-text Content (A) |
| Headings, lists, tables, landmarks, label or required-field relations that aren't conveyed | 1.3.1 Info and Relationships (A) |
| Reading order changes the meaning | 1.3.2 Meaningful Sequence (A) |
| A control can't be reached or activated by keyboard | 2.1.1 Keyboard (A) |
| Focus can't leave a component | 2.1.2 No Keyboard Trap (A) |
| No way past repeated blocks: no skip link, no headings or landmarks to jump by | 2.4.1 Bypass Blocks (A) |
| Missing or misleading page title | 2.4.2 Page Titled (A) |
| Focus order breaks meaning or operation, focus lost after a dialog closes | 2.4.3 Focus Order (A) |
| A link's purpose isn't clear, even with its context | 2.4.4 Link Purpose (In Context) (A) |
| A heading or label doesn't describe its topic or purpose | 2.4.6 Headings and Labels (AA) |
| Focusing a component changes the context (moves focus, opens a window, submits) | 3.2.1 On Focus (A) |
| Changing a field's value changes the context, and the user wasn't told beforehand | 3.2.2 On Input (A) |
| An input error isn't identified or described in text | 3.3.1 Error Identification (A) |
| A field that needs input has no label or instruction | 3.3.2 Labels or Instructions (A) |
| A known correction isn't suggested | 3.3.3 Error Suggestion (AA) |
| A control's name, role, state or value is missing or wrong | 4.1.2 Name, Role, Value (A) |
| A status or error message appears without focus moving to it and isn't announced | 4.1.3 Status Messages (AA) |

Missing speech alone shows no failure: 4.1.2 and 4.1.3 are about the markup, so cite them only for a page
finding, never for a possible support difference.

Cite a criterion only when the captured speech and the evidence show that it fails, and name more
than one if several do. If none clearly fits, write "no criterion identified" instead of forcing a
number. The run covers one workflow with one screen reader, so the report is no conformance
statement, and it says nothing about visual criteria such as contrast or focus visibility.
