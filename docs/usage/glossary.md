# Glossary

The terms these docs use, each with a link to where it is explained.

| Term | Meaning |
|---|---|
| Bridge | This project's program on the Windows VM. It records the speech and offers the HTTP API, the web UI and the Playwright server ([VM setup](vm-setup.md)). |
| Socket voice | `text-to-socket-engine`, a SAPI 5 voice that produces no audio and sends each phrase to the bridge's TCP port instead ([Socket voice setup](vm-setup.md#socket-voice-setup)). |
| Speech entry | One phrase the screen reader sent to speech (one SAPI `Speak` call), with its `seq`, text and time ([Data model](http-api.md#data-model)). |
| Utterance | The text of one speech entry: what the screen reader sent as one piece ([Single utterances](client.md#single-utterances)). |
| `seq` | The number of an entry. It keeps rising, also across bridge restarts, so it serves as a position in the speech ([Data model](http-api.md#data-model)). |
| Buffer | The bridge's in-memory list of entries, capped at `buffer.maxEntries`; the oldest are dropped when it is full ([Buffer](speech-capture.md#buffer)). |
| Truncated | Some of the speech a call asked for is gone: dropped from the full buffer, or from before a restart ([Truncation flows](flows/truncation.md)). |
| Session | A named range of the speech, such as one test. Only one is current at a time; the fixture starts one per test ([Sessions](speech-capture.md#sessions)). |
| Run label | A `run` name that groups the sessions of one test run ([Run label](client.md#run-label)). |
| Marker | An entry you insert yourself (`mark('step-2')`), to read or wait from that point later with `since` ([Functions](client-api.md#functions)). |
| Cursor | A client's read position: the `seq` of the last entry it consumed. Waits and reads start after it ([The cursor](client.md#the-cursor)). |
| Recording | The speech one step caused, from `record`, `recordKeys`, `recordClick`, `gotoAndListen`, `recordNavigation` or the CLI's `--capture` ([Which call to use](client.md#which-call-to-use)). |
| Native input | Real OS key presses and clicks on the VM, which the screen reader sees, unlike Playwright's input ([Native input](native-input.md)). |
| Foreground window | The window that gets the keys. The screen reader reads it, so the test browser must be in front ([Bringing the browser to the front](native-input.md#bringing-the-browser-to-the-front)). |
| Browse mode / focus mode | The screen reader's two ways to handle a web page: its own cursor and letter commands, or keys going to the page (JAWS: virtual cursor / forms mode) ([Writing robust tests](writing-tests.md#know-which-mode-the-screen-reader-is-in)). |
| API version | The version of the bridge's HTTP API (`1.x`), separate from the package versions. Client and bridge need the same major version ([Versioning](http-api.md#versioning)). |
| Ready | The bridge finished starting: its child services run or have failed. It says nothing about the screen reader ([Startup](operations.md#startup)). |
