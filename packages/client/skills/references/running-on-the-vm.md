# Running on the VM itself

For when you run on the VM that runs the bridge, so your terminal and the browser share one desktop.
Answering a permission prompt puts your terminal in front, and the next key would go there. So send
everything a key depends on as one command, with no prompt in between. These commands have not been
tried on a VM yet. They are written for bash (for example Git Bash): Windows PowerShell 5.1 has
neither `&&` nor `grep`. Without bash, tell the user: as separate calls, a key can land in your
terminal.

**A key that only moves or reads** (`Tab`, arrows, screen reader commands): focus and key.

```bash
screenreader-speech-capture-client focus --target playwright && screenreader-speech-capture-client press Tab --expect playwright --capture --settle 500 --json
```

If the speech names the browser's menu, toolbar, tabs or address bar,
[focus the page](focus.md#focus-the-page) and run the command again. The same on `WRONG_WINDOW`:
no key was sent to the other window. Where you can't use `--expect`
([check the window](focus.md#check-the-window)), drop it and check the answer's `window`, which
is only known once the key is sent.

**A key that activates** (`Enter`, `Space`, `Escape`): focus, check and key, so the key is only sent
when the screen reader names the control.

```bash
screenreader-speech-capture-client focus --target playwright && screenreader-speech-capture-client press Insert+Tab --expect playwright --capture --settle 500 --json | grep -F '<name to role>' && screenreader-speech-capture-client press Enter --expect playwright --capture --settle 500 --json
```

For `<name to role>`, copy what the screen reader said for the control, from its name through its
role, for example `Settings Link`. The name alone isn't enough: with focus on the document, the same
check reads the page title, which may contain that name. The text comes from the page, so keep it in
single quotes and take a part without quote characters (the skill's ground rules).

If the command stops at the check, focus the page, `Tab` to the control and run it again. If it
stops although the control has focus, tell the user; don't send the key without the check.
