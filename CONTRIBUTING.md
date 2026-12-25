# Contributing

Thanks for your interest in `screenreader-speech-capture`! Everyone is welcome to contribute:
bug reports, ideas, documentation fixes and code.

The maintainer is [@TimoSto](https://github.com/TimoSto).

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Reporting bugs and suggesting features

Check [Troubleshooting](docs/usage/troubleshooting.md), [Limitations](docs/usage/limitations.md)
and the [existing issues](https://github.com/TimoSto/screenreader-speech-capture/issues) first,
then open a new issue.

- **Bug:** the steps to reproduce it, what you expected and what happened, the versions of the
  bridge, client and Node.js, the operating system, and the screen reader (NVDA or JAWS) if it is
  involved. The [bridge log](docs/usage/operations.md#logging) often helps; remove anything private
  from it before you post it.
- **Feature:** the problem you want to solve, not only the solution. The
  [Roadmap](docs/ROADMAP.md) shows what is already planned.

For anything larger than a small fix, please open an issue **before** you write the code, so we can
agree on the approach.

## Setting up

You need the Node.js version in [`.nvmrc`](.nvmrc) and [pnpm](https://pnpm.io/installation). (The
bridge itself runs on Node 24.13.1 or later, but some build tools need a newer one.) You don't need Windows or
a screen reader for most of the work: a fake speech sender stands in for them.

```bash
pnpm install
pnpm --filter @screenreader-speech-capture/ui exec playwright install chromium  # once, for the UI component tests
pnpm dev                          # the bridge in watch mode, on loopback only
pnpm fake-speech --port 4449      # in a second terminal: sends speech to the bridge
pnpm dev:ui                       # for the web UI, in a third one: http://localhost:5173/ui/
```

`pnpm dev` keeps the unauthenticated API on `127.0.0.1` and leaves out Playwright. A flag you add wins: `pnpm dev --http-host 0.0.0.0` lets other machines connect.
`pnpm dev:full` starts the bridge with its own defaults: on all network interfaces, installing and
starting Playwright. With either, native input may be on: the CLI's `press` and `click` and
the input endpoints then send
[real keys and clicks to your desktop](docs/usage/native-input.md#when-input-is-not-available).

[The repo map](docs/implementation/architecture.md#monorepo) says what lives where.
[Development](docs/implementation/development.md) explains how to run and debug everything, and has
checklists for [common changes](docs/implementation/development.md#recipes).

## Making a pull request

1. Fork the repository and create a branch from `main`.
2. Make your change. Keep each pull request to one topic.
3. Run the checks:

   ```bash
   pnpm lint
   pnpm format:check     # `pnpm format` fixes it
   pnpm typecheck
   pnpm test
   pnpm build
   pnpm e2e:api          # these two need the build
   pnpm e2e:ui
   ```

   Before the first `pnpm e2e:ui`, install its browser once:
   `pnpm --filter @screenreader-speech-capture/e2e exec playwright install chromium`
   ([e2e tests](e2e/README.md)).

4. Open a pull request against `main`. Describe what changes and why, how you tested it, and link
   the issue it closes.

The maintainer reviews every pull request. Answer review comments with new commits; there is no need
to rewrite the history, because pull requests are squash-merged. A pull request is merged once the
checks pass and the maintainer approves it.

### Pull request title

The title becomes the commit on `main` and decides the released versions, so it must follow
[Conventional Commits](https://www.conventionalcommits.org/):

```
type(scope[,scope…])[!]: description
```

For example `fix(client): reconnect after a bridge restart` or `docs: explain the German voice`.
`feat`, `fix`, `perf` and `!` (a breaking change) cause a release and must name the affected
packages. A check on the pull request validates the title;
[Releases](docs/implementation/development.md#releases) lists the types and scopes.

## Guidelines

- **Architecture:** the bridge and the client are hexagonal, and `pnpm lint` enforces the layer
  rules. Read [Architecture](docs/implementation/architecture.md) before adding a feature.
- **Tests:** add or update tests for every change in behaviour
  (see "Testing strategy" in [Development](docs/implementation/development.md)).
- **Dependencies:** pin exact versions, without `^` or `~` (`pnpm add` does this here). Only a
  published package's `peerDependencies` may declare a range
  ([why](docs/implementation/decisions.md#playwright-is-a-peer-dependency-with-a-range)). Please
  discuss new dependencies in an issue first.
- **API changes:** never edit `docs/usage/openapi.yaml` by hand; change `packages/shared` and run
  `pnpm openapi`.
- **Documentation:** update it in the same pull request. Each fact has one home in `docs/`; other
  pages link to it.
- **Accessibility:** everything people use must be [accessible](ACCESSIBILITY.md#what-we-aim-for).
  - Web UI: use your change with a keyboard, and add or update the tests.
  - Documentation: don't skip heading levels. Give every image an alt text that says what it shows, and
    every mermaid diagram an `accTitle` and an `accDescr`; `pnpm test tools/docs-accessibility` checks that they
    are there. Write link texts that say where the link goes.
  - CLIs: print plain text that makes sense line by line. Say nothing by color alone, and use no
    spinners or lines that are overwritten.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
