# Compatibility promise

From 1.0.0 on, this page says what the version numbers promise. A package's version follows
[semver](https://semver.org): a change that breaks something listed under [Covered](#covered) is a
major version (`!` in the PR title, [releases](../implementation/development.md#releases)); minor
versions add, patch versions fix. Versions below 1.0.0 promised nothing, so the promise starts
with the 1.0.0 release, not before.

The bridge and the client are [versioned independently](http-api.md#versioning). Whether a client
works with a bridge depends only on the API version.

The **API version** (`1.45`, the `/api/v1` prefix) and the **package versions** (`1.0.0`) are
different numbers: the API major version changes only with a breaking change to the HTTP API, a
package's major version with a breaking change to anything it covers below.

## Covered

| Surface | What is promised | Home |
|---|---|---|
| HTTP API and live feed (SSE) | Paths, parameters, fields and [frozen answers](http-api.md#versioning) under `/api/v1`. A breaking change gets `/api/v2`, and the bridge may serve both for a while: how long is not promised. | [HTTP API](http-api.md#versioning) |
| Client library | The exports of both entry points of `@screenreader-speech-capture/client`, `.` and `./playwright`, their types, options and errors, and their [default times](#default-times) within limits | [Library reference](client-api.md) |
| Playwright fixture | The fixture `screenReader`, its members, and the options (`speechCapture…`) | [Test client](client.md) |
| CLI commands | Command names, flags, exit codes and the `--json` output (its schema per command) | [CLI reference](client-cli.md) |
| Bridge CLI | Flags (not its exit codes, [below](#not-covered)) | [Configuration](configuration.md) |
| Environment variables | `SR_SPEECH_*` and the client's | [Configuration](configuration.md) |
| Config files | The bridge's `config.json` and the client's `client.json`: their settings and meaning. An unknown setting is ignored, not an error. A changed default value is a minor version. New settings may be added. | [Configuration](configuration.md) |
| Markers | The `keys:`, `click:` and `focus:` markers that native input writes to the speech log | [Native input](native-input.md#markers-in-the-speech-log) |
| Node.js | The minimum version (24.13.1). Raising it is a major version. | [VM setup](vm-setup.md#requirements) |
| `@playwright/test` | The client's optional peer range (`>=1.62.0 <2`). Narrowing it is a major version; widening it isn't. | [Test client](client.md) |
| [Agent skills](#the-agent-skills) | Names, arguments and the CLI they use (below) | [Agents](agents.md#agent-skills) |

### What a minor version may add

A minor version may add members to the client's types: a field on what a call returns (such as a
recording or a walk step), a function on an interface the package implements (`ScreenReader`,
`SpeechCapture`), or an optional option. That is not a breaking change, though a hand-written object
that implements a whole interface, such as a fake in your tests, then no longer compiles until it has
the new member. Type a fake or a helper's parameter with only what it needs:
`Pick<ScreenReader, 'recordKeys' | 'keys'>`.

It may also add:

- **Fields in the `--json` output** of the client's CLI. Ignore fields you don't know, and don't check
  the output with a schema that forbids additional ones. Removing or renaming a field, changing its
  type, or leaving out one that was always there is a major version.
- **Values in the sets that say why something failed or which names exist.** Handle a value you don't
  know, for example with a `default` in a `switch`. Only these sets may grow:
  - `KeyWalkFailure` (`failure` of `walk --json`)
  - `BridgeErrorKind`
  - `ScreenReaderCommand`
  - `ConfigKey` (`key` of the `config` commands with `--json`)
  - the `type` of an [error object](client-cli.md#errors-with---json)
  - the `type` of an event of `tail --json`

  Every other set is frozen within a major version, above all those that say what the result was,
  such as `silent`, `no-speech`, `timeout` and `matched`. For the HTTP API,
  [its own list](http-api.md#versioning) applies.

### Default times

How long a call waits when you don't say may change in a minor version, in the client and in the HTTP
API; the release notes name it. One change is a major version: a **shorter** default for `firstWithin`
or `quietFor` (`firstWithinMs`, `quietForMs` in the HTTP API). A recording would then end earlier and
could miss late speech, so a check that something was *not* said would pass without a sign. A time you
set yourself stays as you set it.

## Not covered

These may change in any release:

- **The bridge's exit codes** (the client CLI's are covered): a change is a patch or minor version.
- **The bridge log** and every human-readable output: the text of CLI answers without `--json`,
  error messages (the error `code` is covered, its `message` is not), the wording of the
  [web UI](web-ui.md) and its layout. The UI is not an API: use the HTTP API.
- **Speech itself.** What NVDA or JAWS say depends on their versions, the browser and the page, not
  on this project.
- **The bundled Playwright version** (the default of `playwright.version`): a new minor version
  of Playwright is a fix, not a breaking change. A version you set yourself stays as you set it.
- **Playwright versions below 1.62.0** as `playwright.version`: they are
  [not supported](playwright-server.md#version), and any release may refuse them.
- **Planned features** marked as such in the docs.
- **Internals:** anything not exported, the layout of `dist/`, the hosted UI's `/ui` paths, and the
  bridge's log format.

## The agent skills

The skills are instructions to a language model, not an API, so what they find and write differs
from run to run. They are not in the npm package: they are installed as the Claude Code plugin
`screenreader-speech-capture` from this repo's marketplace, and the promise covers what you can
depend on:

- **Covered:** the marketplace and plugin names (`screenreader-testing`,
  `screenreader-speech-capture`), the names of the skills (`screenreader-audit`,
  `explorative-screenreader-test`, `write-playwright-tests`, `review-speech-transcript`), their
  arguments (the `argument-hint`), and the CLI commands and flags they call. The last follows from the
  CLI promise:
  a skill never needs a command that a compatible client lacks, and a change to a command that
  breaks a skill is a major version, with the skill changed in the same release.
- **Pinning:** the plugin has no version of its own; it is the state of this repo at the git ref
  you installed the marketplace from. To get one skill release, install the marketplace from a
  release tag of the client (`@screenreader-speech-capture/client@<version>`,
  [releases](../implementation/development.md#releases)) instead of the default branch, and update
  it on purpose. That fixes the version of `app-dossier` too, which the marketplace names exactly. Don't gate CI on what a skill reports, and don't parse its reports: both may change
  in any release.
- **The tests a skill writes** use only the covered client library and fixture, so they keep working
  across skill changes; what they check is up to the audit.
- **Not covered:** the wording of the instructions, the steps a skill takes, the layout of its
  reports, its descriptions and trigger phrases, and what it concludes. They improve in minor and
  patch versions.

The plugin `app-dossier`, which is installed along, is a separate package with its own version and not
covered here: neither its name, its skill `dossier-author` nor the [dossier](dossiers.md) format.

## What stops at 1.0.0

The [exceptions inside `/api/v1`](http-api.md#versioning) (a minor version that removed or changed
something, and a bridge that refused a client of a different release) were allowed because versions
below 1.0.0 promised nothing. From 1.0.0 they end: a change that does that is `/api/v2`. The list
stays as history.
