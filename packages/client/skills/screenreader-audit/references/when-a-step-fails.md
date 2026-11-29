# When a step fails

Exit `1` is a result, exit `2` and `3` come with an
[error object](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client.md#errors-with---json).
"Repeat" never means pressing `Enter` or `Space` again blindly: the first press may have worked.
`client` is short for `screenreader-speech-capture-client`; the checks are in
[preflight](preflight.md).

| What the CLI says | Likely cause | Next step |
|---|---|---|
| `press` / `click`, exit `2`, with `"inputMayHaveBeenSent": true`, or an HTTP `5xx` | No successful answer: some or all of the input may have arrived. | Don't send it again blindly. Read `speech --since` the step's marker, check where focus is (`press Insert+Tab --capture`), and repeat only what didn't happen, if that is harmless. |
| `--capture`: `"status": "no-speech"` | The keys went to another window (a dialog, a new window) or to the browser itself, the speech is late, or the page says nothing. | Read `speech --since` the step's marker, or the answer's `startSeq`, then [focus the page](../SKILL.md#focus-the-page) and check where focus is. Repeat the key only if that is harmless (a repeated `Tab` moves on, a repeated `Enter` may submit twice); for slow steps raise `--first-within`. |
| A page load is silent, or the speech names the browser's menu, toolbar, tabs or address bar | Keyboard focus is outside the page. Not a page finding. | [Focus the page](../SKILL.md#focus-the-page); repeat a load from `about:blank` as described there. Still outside: stop and report. |
| `--capture`: `"status": "timeout"`, exit `1` | Speech didn't pause: a live region, a ticking timer, speech still trailing from the previous step. | Judge what was said (it is in `entries`); next time add `--settle 500` or raise `--quiet-for` / `--timeout`. |
| `speech` after a step: nothing, or less than expected | The announcement hadn't arrived yet. | `wait` for the expected text, or `wait-silence --since` the step's marker with a longer `--first-within` / `--quiet-for`, then read again ("Late speech is not silence" in `SKILL.md`). |
| `wait-silence`: `"status": "no-speech"`, exit `0` | Nothing was said in `--first-within` after the marker: the speech is later still, the action didn't happen, or the page says nothing. | Check that the action happened, then wait once more with a longer `--first-within` before calling it a finding. |
| `wait`: `"status": "timeout"`, exit `1` | The text was said differently, or not at all. | Read the `entries` seen; stderr hints at `--normalize` when only case or spaces differ. |
| `client focus`: `NOT_FOUND`, exit `2` | Playwright MCP hasn't opened its browser yet, or the MCP tools aren't the bridge's. | Navigate with MCP first. Still `NOT_FOUND`: recheck [preflight check 4](preflight.md). |
| `client focus`: `INPUT_DISABLED`, exit `2`, but `input.native.available` is `true` | This bridge can't bring windows to the front. | Use the [click fallback](click-fallback.md). |
| `FOCUS_FAILED`, or `INPUT_DISABLED` from `press`, exit `2` | A locked desktop, or no native input on this bridge. | Stop and report: an agent can't fix it. |
| `--since mark:…`: exit `3` | No such marker in the current session (never set, set before `session start`, cleared, or someone else started a session). | Check `session.current.id` (next rows); if it is yours, mark again and repeat the step if that is harmless. |
| `session start` warns that it ended another client's session | Someone else uses the screen reader. | Stop and tell the user: two clients can't share it. |
| An entry's `sessionId`, or `session.current.id`, isn't your session's `id` | Someone else started or ended a session. Another CLI on your machine causes no warning unless it has its own `SR_SPEECH_CLIENT_NAME`. | Stop and tell the user. Don't end their session: always end yours by its id. |
| An error that ends in "update the bridge", exit `2` | The bridge is older than this command needs. | Stop and show the user the message. If it says the input was sent, don't repeat the key. |
| A login page appears | The session expired, or the flow needs another sign-in step. | Hand over to the user ([logins](logins.md)); never sign in yourself. |
| After a `Shift+Tab`, a plain `Tab` moves backwards | `Shift` stayed down on the VM (seen once with NVDA; cause unknown). | `press Shift` once, then check with `press Tab --capture` and `document.activeElement` that focus moves forward. Report it as an environment doubt, not a page finding. |
| `Shift+Tab` moves forward | `Shift` didn't take effect (seen with NVDA; cause unknown, and `press Shift` didn't help). | In browse mode, with focus not on a field or a widget that handles keys itself ([modes](screen-reader-keys.md#browse-mode-and-focus-mode)): `press Control+Home`, then `Tab` to the element, and check where focus is. Report it as an environment doubt; the backward order stays unverified. |
| A page load is read from the middle of the page | Probably the screen reader resumed where an earlier visit to the same URL, such as the rehearsal, left off (seen once with NVDA). | If the user agrees and the page ignores it, repeat the load from `about:blank` with an added query parameter. Say so in the report. |
| A letter key is spoken as typed, appears in a field or changes a selection | Focus mode (JAWS: forms mode). | Leave it ([screen reader keys](screen-reader-keys.md#browse-mode-and-focus-mode)) and restore what the letter changed. |
| `BridgeUnreachableError`, exit `2` | The bridge isn't running, a wrong URL, or the connection was lost during the call. From `wait` or `wait-silence` it says nothing about the page: it is neither a timeout nor silence. | `status --wait-ready`, then `config get url`. Once the bridge is back, check the session (previous rows), and repeat the step only if that is harmless. |
