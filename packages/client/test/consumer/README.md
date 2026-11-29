# Consumer check

What a test project sees of the published client. The CI job `peer-range` copies this folder,
installs the packed client with the oldest and the current `@playwright/test` it accepts, type-checks
the tests and lists them (no bridge, no browser). It is not part of this package's own type check.
