# Cursor flows

How the client's read position decides which speech a call sees. The cursor is the `seq` of the last
entry the client consumed, and calls look at the entries after it. The rules are in
[Test client → The cursor](../client.md#the-cursor). The requests behind a wait or a recording are in
the [live feed flows](sse.md#how-the-client-waits), what the Playwright fixture consumes before a
test in [A test with the Playwright fixture](playwright-server.md#a-test-with-the-playwright-fixture).

**Contents**

1. [A wait searches from the cursor](#a-wait-searches-from-the-cursor)
2. [Unconsumed speech satisfies a later wait](#unconsumed-speech-satisfies-a-later-wait)
3. [A recording consumes its speech](#a-recording-consumes-its-speech)
4. [A recording without speech, or without a pause](#a-recording-without-speech-or-without-a-pause)
5. [Mark, then since](#mark-then-since)
6. [Calls running at the same time](#calls-running-at-the-same-time)

## A wait searches from the cursor

The screen reader often speaks before the test starts waiting. The wait finds that speech, and moves
the cursor to the match, so the next wait only sees what came after it
([The cursor](../client.md#the-cursor)).

```mermaid
sequenceDiagram
    accTitle: A wait searches from the cursor
    accDescr: The cursor is at 40 and three phrases arrive as entries 41 to 43. A wait for the button finds entry 42, though it was said before the call, and moves the cursor there. The next wait searches after 42 and finds entry 43.
    participant T as Test
    participant C as Client library
    participant L as Speech log<br/>on the bridge
    participant SR as NVDA / JAWS<br/>+ socket voice

    Note over C: cursor = 40
    T->>T: page action: focus the Submit button
    SR->>L: seq 41 "Form"
    SR->>L: seq 42 "Submit, button"
    SR->>L: seq 43 "To activate, press space"
    T->>C: waitForOutput("Submit, button")
    C->>L: speech after 40
    L-->>C: seq 41, 42, 43
    C-->>T: seq 42, said before the call
    Note over C: cursor = 42
    T->>C: waitForOutput(/press space/)
    C->>L: speech after 42
    L-->>C: seq 43
    C-->>T: seq 43
    Note over C: cursor = 43
```

## Unconsumed speech satisfies a later wait

Speech that no call has consumed stays after the cursor, whatever caused it. After an action that
isn't recorded (`pressKeys`, Playwright input), a wait can pass on an earlier announcement. Record
the step instead ([Asserting on what a step said](../client.md#asserting-on-what-a-step-said)).

```mermaid
sequenceDiagram
    accTitle: Unconsumed speech satisfies a later wait
    accDescr: The page load is spoken as entry 41, but nothing consumes it. The test presses h and waits for a heading: the wait passes on entry 41, so the real answer to the key, no next heading, is never checked.
    participant T as Test
    participant C as Client library
    participant L as Speech log<br/>on the bridge
    participant SR as NVDA / JAWS<br/>+ socket voice

    Note over C: cursor = 40
    T->>T: page.goto(url)
    SR->>L: seq 41 "Heading level 1, Welcome"
    T->>C: pressKeys("h")
    Note over C: cursor = 40, pressKeys consumes nothing
    T->>C: waitForOutput(/heading/i)
    C->>L: speech after 40
    L-->>C: seq 41
    C-->>T: seq 41: passes on the page load speech
    Note over C: cursor = 41
    SR->>L: seq 42 "No next heading"
    Note over T: the answer to h was never checked
```

## A recording consumes its speech

`recordKeys`, `recordClick` and `record` return what a step said and move the cursor to the end of
it. A later wait doesn't match that speech, nor anything before it. `since` still reads it
([Asserting on what a step said](../client.md#asserting-on-what-a-step-said)).

```mermaid
sequenceDiagram
    accTitle: A recording consumes its speech
    accDescr: The test records the key h: the recording starts after the page load's speech and moves the cursor to its last entry, 43. A later wait therefore no longer finds the recorded text and times out, unless it names an earlier start with since.
    participant T as Test
    participant C as Client library
    participant L as Speech log<br/>on the bridge
    participant SR as NVDA / JAWS<br/>+ socket voice

    Note over C: cursor = 40
    SR->>L: seq 41 "Heading level 1, Welcome" (page load)
    T->>C: recordKeys("h")
    C->>L: send h, capture the speech
    Note over L: marker seq 42 "keys: h",<br/>startSeq = 42, the newest entry before the key
    SR->>L: seq 43 "Heading level 2, Contact"
    L-->>C: entries seq 43, startSeq 42
    C-->>T: entries seq 43
    Note over C: cursor = 43
    T->>T: page.keyboard.press("Tab")
    SR->>L: seq 44 "Send, button"
    T->>C: waitForOutput(/Contact/)
    C->>L: speech after 43
    L-->>C: seq 44, no match
    C-->>T: SpeechTimeoutError: seq 41 and 43 are behind the cursor
    T->>C: waitForOutput(/Contact/, since: 41)
    C->>L: speech after 41
    L-->>C: seq 43, 44
    C-->>T: seq 43
    Note over C: cursor stays 43, it doesn't move backwards
```

## A recording without speech, or without a pause

A recording in which nothing was said still moves the cursor to where it started: what came before
the step can't answer for it. A recording that fails because the speech didn't pause consumes
nothing ([The cursor](../client.md#the-cursor)).

```mermaid
sequenceDiagram
    accTitle: A recording without speech, or without a pause
    accDescr: If nothing is said after the key, the recording returns no entries and the cursor moves to the key's marker, 42. If the speech never pauses before the timeout, the recording throws an error with the entries so far and the cursor stays at 40.
    participant T as Test
    participant C as Client library
    participant L as Speech log<br/>on the bridge
    participant SR as NVDA / JAWS<br/>+ socket voice

    Note over C: cursor = 40
    SR->>L: seq 41 "Heading level 1, Welcome"
    T->>C: recordKeys("h")
    C->>L: send h, capture the speech
    Note over L: marker seq 42 "keys: h"
    alt nothing said within firstWithin
        L-->>C: no entries, startSeq 42
        C-->>T: entries empty
        Note over C: cursor = 42
    else speech goes on until timeout
        loop no pause of quietFor
            SR->>L: seq 43, 44, ...
        end
        L-->>C: status timeout, the entries so far
        C-->>T: SpeechTimeoutError with the entries
        Note over C: cursor = 40
    end
```

## Mark, then since

Where the action and the assertion are apart (another process, several actions), a marker names the
place to read from
([Asserting on what a step said](../client.md#asserting-on-what-a-step-said)).

```mermaid
sequenceDiagram
    accTitle: Mark, then since
    accDescr: The test sets a marker, entry 42, before it submits the form. The wait then searches after the marker, so it finds the new thank-you message in entry 43 and not the similar, earlier phrase in entry 41.
    participant T as Test
    participant C as Client library
    participant L as Speech log<br/>on the bridge
    participant SR as NVDA / JAWS<br/>+ socket voice

    Note over C: cursor = 40
    SR->>L: seq 41 "Thank you for visiting"
    T->>C: mark("submit")
    C->>L: add a marker
    L-->>C: seq 42 [marker] submit
    C-->>T: marker, seq 42
    Note over C: cursor = 40, mark doesn't move it
    T->>T: click Submit
    SR->>L: seq 43 "Thank you for your message"
    T->>C: waitForOutput(/Thank you/, since: 42)
    C->>L: speech after 42
    L-->>C: seq 43
    C-->>T: seq 43, not the earlier seq 41
    Note over C: cursor = 43
```

## Calls running at the same time

Each call reads the cursor when it is called. When it finishes, it only moves the cursor forward
(back only from a [clock that went back](../client.md#the-cursor)),
and not at all if `setCursor`, `clear` or `startSession` ran meanwhile
([The cursor](../client.md#the-cursor)).

```mermaid
sequenceDiagram
    accTitle: Calls running at the same time
    accDescr: Two waits start together at cursor 40 and each finds its own entry. The later entry finishes first and moves the cursor to 42, and the earlier one doesn't move it back. A cursor set to 50 while a wait runs stays at 50 when that wait finds entry 51.
    participant T as Test
    participant C as Client library
    participant L as Speech log<br/>on the bridge
    participant SR as NVDA / JAWS<br/>+ socket voice

    Note over C: cursor = 40
    par two waits, both search after 40
        T->>C: waitForOutput("Name")
    and
        T->>C: waitForOutput("Email")
    end
    SR->>L: seq 41 "Name"
    SR->>L: seq 42 "Email"
    Note over C,L: each wait reads on its own, so either can finish first
    L-->>C: seq 42 matches the second wait
    Note over C: cursor = 42
    L-->>C: seq 41 matches the first wait
    Note over C: cursor stays 42
    T->>C: waitForOutput("Saved")
    T->>C: setCursor(50)
    Note over C: cursor = 50, an explicit move
    SR->>L: seq 51 "Saved"
    L-->>C: seq 51
    C-->>T: seq 51
    Note over C: cursor stays 50, the explicit move wins
```
