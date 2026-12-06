import raw from '../release.config.json' with { type: 'json' };

/** A published package. Its scope in commit titles decides when and how it is released. */
export interface ReleasePackage {
  /** Scope in commit titles, e.g. `bridge` in `feat(bridge): …`. */
  scope: string;
  /** npm name; tags are `<name>@<version>`. */
  name: string;
  /** Package directory, relative to the repo root. */
  dir: string;
  /** More directories built into this package only (the bridge ships `packages/ui`). */
  extraDirs?: string[];
  /**
   * Stable versions npm refuses because they were published once and then removed. A release that
   * would get one takes the next free patch instead.
   */
  unusableVersions?: string[];
}

export interface ReleaseConfig {
  /** Publishing from this branch releases stable versions; other branches publish previews. */
  mainBranch: string;
  packages: ReleasePackage[];
  /** Directories bundled into every package (a change there may affect any of them). */
  sharedDirs: string[];
  /** Scopes that are allowed but never release anything on their own. */
  otherScopes: string[];
  /**
   * Scopes of tooling that ships in no package. A `fix`/`feat` title naming only these needs no
   * package and releases nothing.
   */
  unshippedScopes: string[];
}

export const config: ReleaseConfig = raw;
