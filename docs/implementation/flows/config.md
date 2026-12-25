# Config flows

Sequence diagram of a configuration change through the hexagon: the HTTP adapter and
`ConfigService`. The user-facing rules are in
[Configuration → Changing settings](../../usage/configuration.md#changing-settings).

**Contents**

1. [Loading the config at startup](#loading-the-config-at-startup)
2. [PUT /config through the layers](#put-config-through-the-layers)

## Loading the config at startup

Precedence and the rules of a start are in
[Configuration](../../usage/configuration.md). There is no log while the config is loaded, since the
log is set up from it, so the warnings are returned and written afterwards.

```mermaid
sequenceDiagram
    accTitle: Loading the config at startup
    accDescr: The bootstrap service reads the config file, checks it together with the flags and variables, and returns the merged config with its warnings, or an error. Once the log is open, saved hosts that can't be listened on are replaced by the default.
    participant S as startup-config.ts<br/>(composition)
    participant B as ConfigBootstrapService
    participant F as FsConfigStore<br/>(config.json)
    participant H as ListenHostCheck

    S->>B: load(flags and variables)
    B->>F: read
    Note over B: check file and flags,<br/>defaults < file < flags,<br/>ports must differ
    B-->>S: config and warnings (or ConfigError)
    Note over S: open the log, write the warnings
    S->>B: useUsableHosts(loaded)
    B->>H: can a saved host be listened on?
    H-->>B: the problem, if there is one
    B-->>S: config, with the default for an unusable saved host
```

`--save-config` uses the same service (`save`) without starting the bridge.

## PUT /config through the layers

(At start, a saved host that can't be bound is replaced by its default for that run, with a
warning: [Decisions](../decisions.md#a-saved-host-that-cannot-be-bound-falls-back-to-its-default).)

Updates, and reads of the saved view, run one at a time (a queue in `ConfigService`); such a read
refreshes `saved` from the file. Each update reads the config file again and
saves on top of it, so edits made meanwhile stay; an invalid file refuses the save. A changed host
is checked by listening on it (`HostCheck`). The file is saved first, so a write error changes
nothing. The configuration in use never changes while the bridge runs: `ConfigService` keeps a
second one, `saved` (defaults, the file and what flags pin), which `PUT` answers with
([Decisions](../decisions.md#settings-apply-on-the-next-start),
[Decisions](../decisions.md#a-save-starts-from-the-file-as-it-is-now)).

```mermaid
sequenceDiagram
    accTitle: PUT /config through the layers
    accDescr: The route hands the patch to the config service, which loads the current file, validates the patch, merges it, checks the ports and a changed host, saves the file and logs the change for the next start. An unusable file answers 409, an invalid value 400, and neither changes anything.
    participant C as Client
    participant R as config-routes<br/>(adapters/in/http)
    participant CS as ConfigService
    participant F as FsConfigStore<br/>(config.json)

    C->>R: PUT /api/v1/config {"buffer": {...}, "tcp": {"port": 4450}}
    R->>CS: update(patch) (queued)
    CS->>F: load() (the file as it is now, invalid → 409)
    CS->>CS: validatePatch (invalid → 400, nothing changed)
    CS->>CS: saved = mergeConfig(next start, patch), assertDistinctPorts
    CS->>CS: HostCheck: listen on a changed host (fails → 400)
    CS->>F: save(file settings + patch)
    CS->>CS: log "tcp.port: 4449 → 4450 on the next start"
    CS-->>R: saved config
    R-->>C: 200
```
