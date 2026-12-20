# Review instructions

Other people build their sites on these npm packages. A hole that lets a value run as code, or a release that breaks a site with no warning, is always Important.

- Each dynamic value in a template goes through the right filter for its place. The table is in `AGENTS.md`.
- A recursive merge or copy skips `UNSAFE_KEYS`.
- The cascade, feature discovery and validation stay in core. Look for a second copy in an adapter or a theme.
- A change to a public name, an option, a layout or a partial needs a changeset that says so.
- A change to a package with no changeset never reaches npm.
- A change to the build must hold in a real build, so look for a case in `e2e/`.
- Leave what is under "Design Decisions" in `AGENTS.md` alone.
- A claim about behaviour needs a file and a line as proof.
- Skip lockfiles, changelogs, version bumps and anything CI checks.
- Style and naming are a Nit. Report five of those at most.
