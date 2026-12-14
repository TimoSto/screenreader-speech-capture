# The run guard

In Claude Code, the skills' hooks pass every Bash, Write, Edit and Playwright MCP call through the
run guard of the client. It enforces, it doesn't advise: a denied call says why
(`Run guard: …`). Never work around a denial (another tool, a script, letter by letter): tell the
user what was denied and why, and go on with the steps that don't need it. Full rules:
<https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/agents.md#run-modes>.

`client` is short for `screenreader-speech-capture-client`.

## Declare the run

Before the first call that touches the page, as a command of its own (no `&&`, no pipe: the hook adds
the session to it, and refuses it otherwise):

```bash
client guard declare '<base URL>' --mode <read-only|test-data> --json
client guard declare '<base URL>' --mode <…> --dossier '<folder>' --app <app> --environment <env> [--workflow <name>] --json
```

- **`--mode test-data`** only if the run types, picks, uploads or submits test data; otherwise
  `read-only`. Your skill says which.
- **The answer's `mode`** is what the run gets: the lower of what you asked for and what the guard
  allows. `read-only` with a `reason` you didn't ask for:
  - `… has no approval`: only a person allows test data on an address. Tell the user to run
    `screenreader-speech-capture-client approve <origin>` **in their own terminal**, not through you,
    and wait for their word; then declare again. Never run `approve` yourself.
  - production, a host in `productionHosts`, a workflow marked `read-only`: the steps that type stay
    `NOT RUN` (say why). Don't ask for an approval: none lifts it.
- **`"guarded": false`**: no hook saw the declaration (the skill runs without its hooks, or in
  another agent). Say once that nothing enforces the rules here and they are requests; type nothing
  the user hasn't allowed.

## While it runs

- The guard knows the page from Playwright MCP's answers. After a native key or click that may have
  opened another page, take a snapshot before you type.
- To the guard, `walk <key>` is `press <key>`.
- Text goes through `browser_type`, never through `press` with several letters: the guard denies
  that, and on a sign-in page or in a password field it denies typing altogether. The one exception
  is a search in the screen reader's own find dialog, one key per call, as
  [typing into the find dialog](screen-reader-keys.md#typing-into-the-find-dialog) says; never on a
  sign-in page.
- Never write, edit or name the approvals file (`approvals.json`).

## End the run

`client guard end --json`, as a command of its own, when the run is done or stopped early.
