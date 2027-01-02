# Documentation

[Roadmap](ROADMAP.md): milestones, what works today and what is still design.

## Usage

For people who set up the VM, write tests or run agents against the bridge. New here? Read
[VM setup](usage/vm-setup.md), [Test client](usage/client.md),
[Writing robust tests](usage/writing-tests.md) and [Troubleshooting](usage/troubleshooting.md), in
that order; the [Glossary](usage/glossary.md) explains the terms.

| Doc | What it covers |
|---|---|
| [VM setup](usage/vm-setup.md) | Setup checklist, getting a Windows VM, requirements and what is verified, installing the bridge, socket voice, NVDA / JAWS setup, preparing and running the VM |
| [Speech capture](usage/speech-capture.md) | What the socket voice sends, the buffer, sessions |
| [Compatibility promise](usage/compatibility.md) | What the versions promise from 1.0.0: what is covered (API, client, CLI, config, skills) and what isn't |
| [HTTP API](usage/http-api.md) | Data model, endpoints, errors, versioning ([OpenAPI](usage/openapi.yaml)) |
| [Test client](usage/client.md) | Guide: setting up a test project, the cursor, which call to use, Playwright fixture and its options, CI, migrating |
| [Library reference](usage/client-api.md) | Every function and its options, times, cancelling, errors |
| [CLI reference](usage/client-cli.md) | Commands, exit codes, `--json` output |
| [Writing robust tests](usage/writing-tests.md) | Recording steps, page load, browse and focus mode, assertions that survive wording changes, flaky runs |
| [NVDA and JAWS](usage/nvda-and-jaws.md) | Why one test rarely passes with both, and where JAWS speaks, moves or waits differently from NVDA, recorded: their words in English and German, page load, say all, keys, lists, tables |
| [Example tests](../examples/playwright) | A runnable Playwright project with the fixture |
| [Example page with bugs](../examples/inaccessible-checkout) | A checkout that passes axe and can't be used with a screen reader, with tests that show it |
| [WCAG criteria](usage/wcag.md) | Which success criteria the speech gives evidence for, and what else to check |
| [Native input](usage/native-input.md) | Real clicks and key presses: when Playwright input isn't enough |
| [Remote Playwright](usage/playwright-server.md) | The Playwright server run by the bridge |
| [Agents](usage/agents.md) | Setup, reaching a local dev server, the agent loop with the CLI, the agent skills (subagents planned) |
| [App dossiers](usage/dossiers.md) | What the skills know about an app, how they use it, and what stays on your machine |
| [Web UI](usage/web-ui.md) | Sessions, live log, settings (partly planned), setup page, actions (planned) |
| [Configuration](usage/configuration.md) | CLI flags, environment variables, config file |
| [Operations](usage/operations.md) | Startup, shutdown, crash recovery, logging |
| [Troubleshooting](usage/troubleshooting.md) | Common problems and fixes |
| [Limitations](usage/limitations.md) | What this project can't do |
| [Comparison with other tools](usage/comparison.md) | When NVDA's Speech Viewer, Assistive-Webdriver or Guidepup fits better, and how they differ |
| [Security](usage/security.md) | Risks of the open ports |
| [Glossary](usage/glossary.md) | The terms these docs use: seq, cursor, session, marker, … |

### Usage flows

Sequence diagrams of the use cases, each file with its own contents list.

| Flows | What they show |
|---|---|
| [HTTP](usage/flows/http.md) | Reading, waiting, sessions, markers, clear, config, errors, version check |
| [Live feed (SSE)](usage/flows/sse.md) | Subscribe, reconnect (also across restarts), session / clear events, how the client waits |
| [Cursor](usage/flows/cursor.md) | Which speech a wait or recording sees: the trap of unconsumed speech, `mark` and `since`, concurrent calls |
| [Truncation](usage/flows/truncation.md) | Speech dropped from the full buffer: errors, flags and events in the API, library and CLI |
| [Playwright](usage/flows/playwright-server.md) | Tests through the Playwright server, the fixture step by step, `503` |
| [Native input](usage/flows/native-input.md) | Foreground window, screen reader commands, input not available |
| [Agents](usage/flows/agents.md) | Preflight, the CLI agent loop, recovering from a silent step, `tail` |

## Implementation

For contributors: how the bridge and client are built and why.

| Doc | What it covers |
|---|---|
| [Architecture](implementation/architecture.md) | Repo map, hexagonal bridge and client, UI structure, shared contract, error path, runtime model (queues, backpressure, bounds) |
| [TCP capture](implementation/tcp-capture.md) | Listener, framing and decoding, from line to speech entry |
| [text-to-socket-engine internals](implementation/text-to-socket-engine/README.md) | Source walkthrough of the third-party SAPI voice: COM server, voice registration, speak and TCP redirect, build, quirks |
| [Web UI design](implementation/web-ui-design/DESIGN.md) | Visual and interaction spec of the web UI, with screenshots |
| [Decisions](implementation/decisions.md) | Choices that rarely change and why, grouped by area, with the PR of each |
| [Development](implementation/development.md) | Building, testing without Windows, recipes (endpoint, CLI command, setting), debugging, CI and releases |
| [Simplification candidates](implementation/simplification-candidates.md) | Backlog of parts to drop or simplify, and why |

### Implementation flows

| Flows | What they show |
|---|---|
| [Capture](implementation/flows/capture.md) | Socket voice → parser → speech log → readers |
| [SSE replay](implementation/flows/sse-replay.md) | Subscribe before reading, pacing and backpressure, entries dropped during a replay |
| [Native input](implementation/flows/input.md) | The input queue, a key press with capture, bringing a window to the front |
| [Lifecycle](implementation/flows/lifecycle.md) | Startup order and shutdown |
| [Config](implementation/flows/config.md) | `PUT /config` through the layers |
| [Child services](implementation/flows/child-services.md) | Install, spawn, crash restarts with backoff, giving up |
| [Web UI](implementation/flows/web-ui.md) | Mounting the SvelteKit BFF, a page request through the bridge, the setup check |
