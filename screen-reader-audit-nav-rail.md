# Screen reader test: navigation rail

- **Date:** 2026-11-28
- **Page:** `http://192.168.122.177:5151/ui/`
- **Screen reader:** NVDA with German speech (inferred from the wording, version unknown)
- **Bridge:** 0.11.0
- **Session:** 1, "audit nav rail"
- **WCAG:** 2.2

## Summary

**Moving through the navigation rail with the keyboard works well; selecting Monitor does not.** It
announces no new page, and the window title still names the page you just left. Of 8 steps, 5
passed, 2 failed and 1 is unclear. There is 1 serious, 1 moderate and 2 minor findings.

## Steps

Sequence numbers are shortened: …2735 means 1795880272735.

| # | Action | Result | Heard |
|---|---|---|---|
| 1 | Load `/ui/` | **FAIL** (F2, F4) | Reads the page in a logical order (…2710–2733): "Speech Capture", "Bridge status Liste mit 2 Elementen", "Liste Ende", then the rail and main content. Recorded log rows are not read, as intended. |
| 2 | `Tab` through the rail | **PASS** | "Pages Navigation Sprungmarke Liste mit 3 Elementen Monitor Selbe Seite Link Aktuelle Seite" (…2735), "Settings Link" (…2736), "Setup Link" (…2737). The next `Tab` enters the main area: "…Sessions Region … Collapse sessions Schalter ausgeklappt" (…2738). |
| 3 | `Shift+Tab` back | **PASS** | Setup, Settings and Monitor in reverse order, with the navigation area announced on re-entry (…2741–2743). One more leaves the page for the browser toolbar. |
| 4 | `Enter` on Settings | **PASS** | "Settings Speech Capture" (…2771). The next `Tab` starts at "Monitor Link", then "Settings … Aktuelle Seite" (…2772–2773). |
| 5 | `Enter` on Setup | **PASS** | "Setup Speech Capture" (…2776). Setup is then read as the current page (…2779). |
| 6 | `Enter` on Monitor | **FAIL** (F1) | **Nothing**, both from Setup and from Settings (5 s wait each). The title then reads "Setup …" (…2783) or "Settings …" (…2790). In reading mode you only hear "Aktuelle Seite" (…2866). |
| 7 | `Enter` on the current item | **UNCLEAR** (F3) | Nothing; the next `Tab` says "Monitor" again (…2793). |
| 8 | `D`, `H`, `K`, arrow down | **PASS** (F4) | The rail is reachable as landmark "Pages". All three items read correctly with `K` and arrow down (…2819–2821, …2845–2849). |

In reading mode, selecting Settings announces the title, but reading continues from the rail
("Link Setup", …2856). This is usable, and `H` or `D` gets you to the content.

## Page findings

### F1. Selecting Monitor is silent and keeps the wrong page title — Serious

- **Steps:** 6; also step 1, where the title is only "Speech Capture".
- **WCAG:** 2.4.2 Page Titled (A)
- **Impact:** A blind user can't tell that anything happened. Asking for the title tells them they
  are still on Settings or Setup.
- **Cause:** `packages/ui/src/routes/+page.svelte` sets no `<title>`, unlike the Settings and Setup
  pages. The old title stays, so the route announcement doesn't change either.
- **Fix:** Add `<svelte:head><title>Monitor · Speech Capture</title></svelte:head>`.

### F2. Playwright and MCP status are announced as an empty list — Moderate

- **Steps:** 1 (…2713–2714); arrow down reads "Leer", meaning empty (…2818).
- **WCAG:** 1.3.1 Info and Relationships (A)
- **Impact:** Screen reader users don't hear whether these services are running.
- **Cause:** In `packages/ui/src/lib/components/StatusChips/StatusChips.svelte:12`, the text exists
  only as `aria-label` on the `<li>`, and everything inside is `aria-hidden`. NVDA did not read that
  label.
- **Fix:** Put the description inside the item as visually hidden text (`sr-only`).

### F3. Selecting the current page gives no feedback and resets focus — Minor

- **Steps:** 7
- **WCAG:** no criterion identified
- **Impact:** The user hears nothing and loses their place in the rail.

### F4. The initial output is wordy and doesn't name the page — Minor

- **Steps:** 1, 8
- **WCAG:** no criterion identified
- **No "Monitor" heading:** the level 1 heading is the session name, and a level 2 "Sessions" comes
  before it.
- **Heard twice:** "Nummernzeichen 1 audit nav rail Region", then "number 1 audit nav rail"
  (…2730–2731).
- **Session list:** "Session to show Liste" is repeated around a group name (…2722–2726).
- **Unclear wording:** an unnamed "Ergänzung" (complementary) landmark sits inside main, and the
  warning says "(aria-hidden)", which is developer jargon.

## Environment doubts / not verified

- **Stuck Shift key, probably a tooling bug:** after several injected `Shift+Tab` presses, plain
  `Tab` reached the page as `Shift+Tab` (confirmed by logging the page's key events). One `Shift`
  tap fixed it, and tapping after each later `Shift+Tab` prevented it. NVDA or the bridge's key
  injection is the suspected cause; neither is verified. Worth checking in the bridge.
- **Test setup:** the keyboard started in the browser toolbar, so the header text was clicked, `F6`
  pressed and the page reloaded.
- **Not tested:** opening the UI from another machine (where the log is readable), JAWS, the content
  of Settings and Setup, operating the session list, the initial output with no session running, and
  selecting Setup in reading mode.

No settings were changed. The ended test session stays in the bridge's buffer until it is cleared or
the bridge restarts, so it can be replayed in the web UI.
