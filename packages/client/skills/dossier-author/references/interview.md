# Interview guide

Be relentless about what matters for a test and quick about the rest. `SKILL.md` says when the
interview is done.

## How to ask

- **One question per message**, with a suggested answer the user can accept with "yes". Long lists
  get half-answers.
- Start with what other answers hang on: who uses the page and for what, then the workflows, then
  each workflow's steps, then details.
- Keep a message short enough to answer at a glance: one decision, not a bundle of suggestions to wave
  through.
- Refer to what you both can see: "the red line under 'Amount'", not "the aria-live region". Ask about
  the page, not about speech: "would someone be in trouble if they missed 'Role saved'?", not "what
  should be announced?".
- Follow up on anything vague. "Just the normal flow": say the steps you think that means and ask
  what is missing. "It should be accessible": ask what someone must be able to find out or do here.
- "I don't know" is an answer. Put the question in `questions.md`, with who could know it, and go on.
  Don't ask it again in other words.
- Every few questions, say what is still open, so the user can see the end.
- If the user wants to stop, write what is settled and put the rest in `questions.md`.

## Facts and decisions

Facts you look up on the page, in the specs or in the dossier, and state them so the user can correct
you. Decisions are the user's, even where the answer looks obvious: what is worth testing, what
counts as correct, what a test may do. If you need an action that changes something to learn a fact,
ask for that action.

## Topics

- **Purpose:** who uses the page, for what, how often? What comes before and after it?
- **Workflows:** what do people come here to do? Which of these must never break? For each: start
  state, end, the usual path, and the errors worth testing (empty required field, invalid value,
  nothing found, server error).
- **What matters:** which changes must nobody miss: an error, a total that changes, a message that fades?
  What is an icon or a repeated button called, so it can be told apart?
- **Where to continue:** only where several answers make sense: after a row is removed, after a step
  that closes a part of the page. Shortcuts the page offers. The way back, if the page or app has a
  back button of its own.
- **Requirements:** does a spec demand a wording, or something to be announced?
- **Restrictions:** what must a test never trigger? Who would get an email, what costs money, what
  can't be undone?
- **Test data:** which account type or records, can a run be repeated, how is it reset?
- **Known and accepted:** what is odd but stays, so a test doesn't report it each time?
- **Scope:** what on this page belongs to others or isn't worth testing?
