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
- **Other apps:** does a workflow go on into another app and back? Is it worth testing as one, or does each app
  test its part? What must a test not trigger over there?
- **What matters:** which changes must nobody miss: an error, a total that changes, a message that fades?
  What is an icon or a repeated button called, so it can be told apart?
- **Getting around:** how a person finds each place a workflow needs. Screen reader users rarely tab
  through a page: they jump by heading, landmark or table, find a text, or pick from a list of links
  or headings. Propose the move from the structure you saw ("the table is under the heading 'Current
  loans': people would jump there, then go down the 'Title' column?") and let the user confirm; most
  users are sighted and won't know the moves. Ask whether a person new to screen readers would `Tab`
  there instead, and whether that matters. Shortcuts the page offers. The way back, if the page or app
  has a back button of its own.
- **Where to continue:** after every step that ends away from where it started: a row is removed, a
  part of the page closes, a dialog closes, the page updates, a form is rejected. Where does the person
  go on, and which known place (a heading, a region) would they jump back to?
- **Errors:** after a rejected form, where does focus go? If not to the error, how does someone find
  each one: an error summary, links from it to the fields, the field with its message?
- **Requirements:** does a spec demand a wording, or something to be announced?
- **Restrictions:** what must a test never trigger? Who would get an email, what costs money, what
  can't be undone?
- **Test data:** which account type or records? For each workflow that needs data or changes some: how does
  a test get to the start state (in the UI, through an API, a script, a person), and how is what it leaves
  behind undone? Can it run twice in a row? Does it disturb others who use the system at the same time?
- **Known and accepted:** what is odd but stays, so a test doesn't report it each time?
- **Scope:** what on this page belongs to others or isn't worth testing?
