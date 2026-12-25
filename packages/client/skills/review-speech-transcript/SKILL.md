---
name: review-speech-transcript
description: |-
  An AI model reviews the text of a saved screen reader transcript (NVDA or JAWS speech from a run of screenreader-audit, explorative-screenreader-test or a Playwright speech test) for missing names, roles and states, redundant or very long announcements, an order that doesn't match the workflow, and what nobody must miss but never came. Runs in a fresh subagent without the conversation, so it doesn't just agree with the tester, and needs no VM. Use when someone wants a second opinion on a run's speech, to judge, review or evaluate a transcript or a .speech.json, to compare a run's speech with an earlier run, or to review a run like a blind user would.

  Skip for running or repeating a test (screenreader-audit), exploring a page (explorative-screenreader-test), writing tests (write-playwright-tests), and questions about how speech sounds: timing, pitch and voice need a person listening.
argument-hint: '[app/workflow [date] | transcript file | session id] [compare to <run>]'
context: fork
agent: screenreader-speech-capture:transcript-reviewer
background: false
allowed-tools: Read, Glob, Grep, Bash(screenreader-speech-capture-client --version:*), Bash(screenreader-speech-capture-client speech:*), Bash(screenreader-speech-capture-client session list:*)
hooks:
  Stop:
    - hooks:
        - type: command
          command: node
          args: ['${CLAUDE_PLUGIN_ROOT}/scripts/notify.mjs']
          async: true
          timeout: 15
  PermissionRequest:
    - hooks:
        - type: command
          command: node
          args: ['${CLAUDE_PLUGIN_ROOT}/scripts/notify.mjs']
          async: true
          timeout: 15
---

# Reviewing a speech transcript

You get the speech of one run. Judge what someone using this screen reader by speech, without seeing
the screen, would likely miss or stumble over. This is a situation, not a persona: write as a reviewer,
in the third person, never as a blind person.

If `$ARGUMENTS` asks for a review as or like a blind user, start your answer with one sentence: this is
an AI's review of a transcript and doesn't replace testing with blind people. Then do the review.

You run in a fresh context: you don't know the conversation that started you, only what
`$ARGUMENTS` says. You touch no VM and no browser. `client` is short for
`screenreader-speech-capture-client`.

## What you can and can't judge

A model reading text can judge what was said, in which order, and how much. It can't judge how it
sounded. So you may claim:

- a missing name, role, state or value; a control that is only "button" or "link";
- an announcement that repeats itself or is very long for what it says;
- focus that is trapped: the same stops again and again;
- with a workflow, an order that doesn't match its steps, or a step's element that never appears. Without
  one, never claim that an element was skipped: the transcript can't show it;
- something the workflow says nobody must miss, that never appears;
- differences from an earlier run, when the user names one.

Never claim anything about timing, pauses, speed, pitch, the voice, pronunciation, language switches
or how it feels: say a person has to listen for that, and put it under *What this can't judge*. Rate
every finding **likely issue** or **worth a listen**, never "fails": you didn't hear the run, and the
page may be fine.

## Step 1: Find the transcript

Take the first that `$ARGUMENTS` gives:

1. **A saved run:** `app/workflow`, optionally a date, or `app/explore`. The runs are in the skills'
   local folder ([local data](../references/local-data.md)): the newest
   `runs/<app>/<workflow>/<date-time>.speech.json`, or the one of the named date.
2. **A file:** a `.speech.json` (the output of `client speech --include-markers --json`), or a
   Playwright `speech-transcript` attachment: plain text, one line per entry, markers as
   `[marker] …` (`[error marker]` for a failed test).
3. **A session id** the bridge still has: `client speech --session <id> --include-markers --json`.
   Read it once and don't save it.

Nothing given: list the five newest `*.speech.json` under `runs/` with their app, workflow and date,
ask once which one, and stop if there's no answer. No file found: say where you looked and stop.

`"truncated": true` (or an `[incomplete: …]` line) means the transcript has a gap at its start. Judge
what is there and say so.

## Step 2: Read what you may use

- **The run's report**, the `.md` with the same name: its **first four lines only** (title, page,
  screen reader, dossier). The screen reader, its program language and verbosity decide the words; the
  dossier line names the workflow. Never read on: the steps and findings are the tester's reading.
- **The workflow file**, when the header names a dossier: the dossier folder is in the
  [dossier settings](../references/local-data.md#the-dossier-settings); the file is
  `apps/<app>/workflows/<workflow>.md`. Its steps, what happens, and what nobody must
  miss are the intended flow; with `apps`, it goes on into those apps. Without one, judge the order only by the transcript and say that it
  wasn't checked against a flow.
- **The glossary**, when the header's UI language is not the app's `uiLanguage`:
  `apps/<app>/labels/<lang>.md`, and that of each app in the workflow's `apps`. The workflow quotes the primary language; the transcript speaks the
  run's. Match the two only through its rows. A text without a row is unknown: say so, and don't
  translate it yourself.
- **The screen reader's words:** the file for its program language from
  [screen reader phrasing](../references/screen-reader-phrasing.md).
- **An earlier run**, only when the user names one ("compare to …"): its `.speech.json` and the first
  four lines of its report. Different screen reader, program language or verbosity: say the comparison
  is unreliable, and compare anyway.

## Step 3: Split it into actions

Markers separate the actions: the tester's step markers, `keys: …` for native keys, `click: …`,
`focus: …`. Everything spoken after a marker, up to the next one, is what that action caused (late
speech can spill into the next one: say so when it looks like it). Number the actions in order and
quote by `seq` (a file without `seq`: by line number).

## Step 4: Judge each action

Use the checks of [judging a step](../references/judging.md#judging), on the text only:

- Name, role and state or value: all there, in the screen reader's words?
- Noise: the window or tab title, the bridge console, the screen reader's own help texts and key echo
  are not the page. Mention them, don't count them as findings.
- Repetition and length: the same text twice in one action, or an announcement much longer than what
  it tells.
- Order: against the workflow's steps, with elements of a step that never appear; only with a workflow.
- Trapped focus: the same stops again and again.
- What nobody must miss (from the workflow): appears in the action where it happens, or never.
- Silence after an action that should say something: worth a listen, not more. Speech may have come
  late or been cut off.

With an earlier run: list what was said differently per action, text only, without `seq`.

## Step 5: Report

Fill [the report template](references/report-template.md). Every finding quotes the speech with its
`seq`. The template's *What this can't judge* section is always there, unchanged in substance.

- **A saved run:** write it next to the transcript, as `<date-time>.judge.md`. If that file exists, add
  `-2`, `-3`: never overwrite. Never write into the dossier folder, and write no other file.
- **A file elsewhere, or a session id:** answer with the report, write nothing.

End with the report's path, or the report itself, and the count of likely issues.
