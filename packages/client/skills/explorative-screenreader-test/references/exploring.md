# Exploring by ear

`client` is short for `screenreader-speech-capture-client`.

## Depth

The run has one of two depths. Nothing enforces them yet, so hold to them as hard limits.

| Depth | You may |
|---|---|
| **look** | move and read with any key; open and close what only changes the view (menus, tabs, disclosures, comboboxes, dialogs, date pickers) and follow a task to the pages it
leads to ([where the task leads](#where-the-task-leads)). Close what you opened with `Escape` or the same control. Never type, submit, save, upload or delete. |
| **fill** | also type test data, pick options and submit or save, including invalid data on purpose to hear the errors. |

**In every depth:** an action in the `destructive` list of the app or of a shared note it uses, or one whose label deletes, sends to
people, pays or orders, needs a yes in the conversation each time, right before you trigger it. Name
the action and what it will affect. A sign-in page gets no input at all ([logins](../../references/logins.md)).

### Which depth

The run is **look** unless all of these hold, then it may be **fill**:

- the address belongs to an environment that the dossier marks `test`: the
  [local settings](../../references/local-data.md) store it for that environment, or the user said so
  in this run (store it, as local data says); or, in a URL-only run, the user said in this run that it
  is a test system (store that too);
- the host isn't in the `productionHosts` of the app or of a shared note it uses;
- the user said yes to this run's message below.

**The message**, one per run, before anything is typed: the address and its environment, the
`destructive` list (or that a URL-only run has none, so every commit is asked), that this run will type
test data and submit forms, and what kind of data it will create. A yes holds for this run only; store
nothing of it.

Without that yes, the run is **look**, and you say so in one line.

### Test data

Make it up and make it plainly fake: `Test Explorer`, addresses at `example.com`, `+1 555 0100`. Never
use real people's data, also not from the page. Note every record you create or change, with where it is
(the list, the page), for the report's *Created data*, as the page showed it. Whether it is stored
for good is not yours to check; leave it to whoever cleans up.

## The outline

Start from the top of the page in browse mode (JAWS: virtual cursor), `Control+Home` after the page has
loaded. Walk one key at a time with [`client walk`](../../references/speech.md), and keep each step's
`seq` and text (the title is one `press`):

1. **Title**, `Insert+T`: the first thing someone checks on a new page.
2. **Landmarks**, the landmark key.
3. **Headings**, `h`.
4. **Tables and lists**, `t` and `l`, if the screenshot shows any; in a table, one row and one column
   with table navigation, to hear the headers.
5. **Form fields**, the form field key.
6. **Tab**, through the focusable elements. `Control+Home` moves the reading position, not the page's
   focus, and the first `Tab` can skip the first control. So start on a freshly loaded page (`browser_navigate` to the same address, wait for silence, `Control`),
and check
   that the first stop is the first control the screenshot shows; if not, `Shift+Tab` back to it and
   note that.

A walk ends when the speech repeats its first stop, after 40 presses, when the screen reader says
there is no next one (NVDA "no next …"; JAWS wraps to the top), or when `Tab` leaves the page for the
browser's own controls (a tab strip, a toolbar button: the window stays the same).

- **A letter key, NVDA:** `walk h --until 'no next heading' --max 40 --expect mcp --json`, with the words of
  [its program language](../../references/screen-reader-phrasing.md). `end-not-reached` then means
  the page has more than 40.
- **A letter key, JAWS**, which says no end: `walk h --max 40 --expect mcp --json`, and cut the steps where they repeat.
- **`Tab`:** `walk Tab --max 10 --expect mcp --json`, again only while the last steps are still on the page and new. A
  walk doesn't stop by itself at the browser's controls.

After `Tab` left the page,
[focus the page](../../references/focus.md#focus-the-page) again before the next walk. On a long page, stop each walk at 40 and
say so.

**Long speech.** After a page load or a jump within the page (a skip link, a link to a heading), the
screen reader may read on through the whole content, and a capture times out with hundreds of entries.
Read only what the step needs (`client speech --since mark:<label> --limit 10 --json`), then press
`Control` to stop it before the next key.

Then compare with the screenshot: a region, heading or control that is visible but wasn't heard, or was
heard under another name, goes into the report's *Observed*.

## Tasks

A task is something a person comes to this page to do, named from the outline: "filter the list",
"create an order", "change the delivery address", "read the return deadline".

- One task per goal; an error path ("submit the form empty") is a task of its own.
- Leave out a task that an existing workflow of the page covers, drafts included.
- For each task, say in the list whether it changes data and whether this run's depth allows it.
- Leave the app's general navigation, other sites, downloads and sign-out out of the list.

## Exploring a task

Do the task by keyboard, as an experienced screen reader user would: jump to the part of the page the
task needs by heading, landmark, table or find, as the outline showed it
([moves](../../references/screen-reader-keys.md#moves)), and use `Tab` within a form or a group of
controls. A jump of several presses is one [`walk … --until`](../../references/speech.md). Where you jumped, also note whether `Tab` gets there, without walking the whole page. For
each step:

1. Set a marker named after the task and step (`client mark t2-s3`).
2. **Move and read** with `press … --capture`; **activate** and **type** as
   [pressing keys and reading speech](../../references/speech.md) says, with a marker before, so late
   speech is caught.
3. After every step whose outcome may go into a proposal, take a screenshot (`browser_take_screenshot`
   without a `filename`: the bridge's browser saves on the VM, and a path on your side is refused):
   **what happened** comes from what is visible, never from the speech or the tree. That includes where
   focus is after a `Tab`: the focus outline in the screenshot. Note the step for the report's *Task
   logs*: the move with its keys and number of presses, what is visible afterwards, the speech heard
   (with `seq`).
   `browser_type` fills a field at once, so no typing echo is heard: `no-speech` after it is expected,
   not a finding.
4. Keep going until the task's goal is reached or the depth stops you. Note where it stopped you.

**Before `Enter` or `Space`**, know which control gets it. In browse mode (JAWS: virtual cursor) it is
the one the screen reader last read, which `document.activeElement` may not show, as quick keys move
the reading position, not always the page's focus. `Tab` then goes on from the page's focus. Near an
action you must not trigger, reach the control with `Tab`, so that the capture and
`document.activeElement` both name it, and check both.

### Where the task leads

Follow the task to the pages its own actions lead to: the detail page after saving, the next step of a
wizard, a link in the page's content that the task needs. Don't follow the **general navigation**: what
every page of the site or app has, such as the header and its menus, a side navigation of the app,
breadcrumbs, the footer, and settings like text size or language. A page you reach that has no file in
the dossier is noted for `questions.md`, or in a URL-only run for the report. Name it by the link or
button that leads there and what it is ("the Quick Reference, from the Summary's first link"), never by
its address.

If the task leads into **another app** that has a folder in the dossier, read its `app.md` and notes before your
next key: [its restrictions now hold too](../../references/dossier-format.md#workflows-across-apps), and on one
that is in production or that the dossier doesn't know, you only look. The proposal names the app in `apps`.

### When it fails

When the keyboard can't reach or operate a control, try once more another way (`Tab` instead of a
quick key, browse mode instead of focus mode), then note it in *Observed*. If it fails a second time at
the same place, give up this task and go on with the next one. You may click to get past a control
that only fails for the keyboard, to see the rest of the task: say so.

### What you heard that matters

Note in *Observed* anything that a person relying on speech would miss or misunderstand: a control
heard without its name, role or state; a change, message or error that wasn't announced; focus that
went nowhere sensible; speech that doesn't match the screen. Give a tentative judgement by
[the judging criteria](../../references/judging.md). These are notes for a later audit, not findings:
you have no plan to judge against.
