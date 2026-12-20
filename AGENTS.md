# eleventy-plugin-themer

A monorepo with a theme framework for Eleventy, in three npm packages. The READMEs hold the reference, so read the one for the package you change:

- [`packages/core`](packages/core/README.md): the framework. The [template contract](packages/core/docs/spec/template-contract.md) says what a theme must provide.
- [`packages/build/vite`](packages/build/vite/README.md): the Vite adapter.
- [`packages/themes/base`](packages/themes/base/README.md): the base theme.

The [root README](README.md) has the architecture, the development setup and the steps to publish.

## Commands

```bash
npm run lint              # ESLint, Stylelint and the Prettier check
npm run lint:fix          # fix what can be fixed
npm test                  # unit tests of all three packages
npx vitest run packages/core                  # one package
npx vitest run packages/core/__tests__/cascade/resolver.test.mjs   # one file
npm run test:e2e          # real builds of the sites in e2e/fixtures
npm run test:e2e:browser  # browser checks, needs Playwright Chromium
```

## Where code belongs

| Question | Package |
| --- | --- |
| How are themes structured, found or overridden? | Core |
| How does this reach one build tool? | Build adapter |
| How does content look? | Theme |

- Core knows nothing about build tools. It owns the cascade, feature discovery and validation.
- An adapter translates what core gives it. It must not redo the cascade, discover features or validate a theme.
- A theme is data. It declares its features in `theme.json` and holds no framework logic.
- Site data (social, analytics, comments, branding) belongs in the site's `content/_data/site.mjs`, not in `theme.json#config`.
- Tests follow the same split. An adapter test mocks core, and does not test the cascade again.

## Conventions

- `.mjs` for library code, `.js` for scripts that run in the browser, `.test.mjs` in `__tests__/` for tests.
- Name files in `kebab-case`, and constants in `UPPER_SNAKE_CASE`.
- A public name says what it does, not which tool does it: `configureTemplateEngine()`, not `configureNunjucks()`. The same goes for classes, such as `ThemeAwareLoader`.
- Pass `themeMetadata` and let core take what it needs. Put optional context in an options object, not in more positional parameters.
- An error names the thing and the path that failed. Pass the original on as `{ cause }`.
- Test for prototype pollution with `Object.hasOwn(result, 'constructor')`. `result.constructor === undefined` looks up the prototype chain.

## Security

### Merges

Any recursive merge or copy must skip `UNSAFE_KEYS`, or it opens the door to prototype pollution. Never define the set again:

- Inside core, import it by relative path from `lib/internal/safe-keys.mjs`.
- Elsewhere, import it from `@eleventy-plugin-themer/core/internal/safe-keys`.

### Templates

Nunjucks runs with `autoescape: false`, so each dynamic value needs a filter from `packages/themes/base/lib/filters.mjs`:

| Context | Filter |
| --- | --- |
| HTML content | `escapeHtml` |
| HTML attribute | `escapeAttr` |
| CSS value | `escapeCssValue` |
| JS string | `escapeJsString` |
| `href` or `src` | `safeUrl`, then `escapeAttr` |

- `safeUrl` checks the scheme and does not escape quotes, so it needs `escapeAttr` after it.
- `socialUrl` only expands an account into a URL. It checks nothing: `{{ social | socialUrl | safeUrl | escapeAttr }}`.

Keep these as they are:

- `safeUrl` strips control and zero-width characters before it reads the scheme, then checks an allowlist. A blocklist lets through `vbscript:`, `file:` and disguised schemes.
- `escapeJsString` escapes U+2028 and U+2029.
- `escapeCssValue` strips `;`, `\` and `/* … */`, so a value can't add a declaration.

## How the parts connect

- `eleventyPluginThemer` finds the features once and stores the cascade context on `eleventyConfig`. The Vite adapter reads it from there, and throws when core was not registered first. Keep that error, as a silent fallback would hide a wrong setup.
- `themeConfigSchema` and the Vite `optimizations` option both reject unknown keys. A new optimisation goes in `PLUGIN_REGISTRY` in `utils/plugin-orchestrator.mjs`.
- `mergeThemeBuildHints` and `createPostcssConfig` put the theme first and append the user's values, for the `safelist` lists, `allowRulePatterns` and the PostCSS plugin list only. Every other option, lists included, is a plain value: the user wins and options only the theme sets pass through.
- `deepMergeConfig` works another way: an array from the user replaces the one from the theme, and `null` clears a value.
- `eleventyPluginThemer()` calls `configureCascade()` to set up the cascade. Keep that call when you change how the plugin starts.
- `getFeaturePathsForBuild` throws when it gets no `Map`. Don't add a fallback.
- Keep the named helpers of `eleventyPluginThemerVite` and `createThemeViteConfig` private to their files.
- `deepMergeViteConfig()` goes deep only into `resolve`, `css`, `build` and `server`. To add a key, change the function and its tests.
- `featuresFrontMatterSchema` sets its message through the `error` callback. Zod 4 ignores `errorMap`, which drops the list of features from the message.
- Add no internal helper to `cascade/index.mjs`. Import it from its own module, and share it with another package through `lib/internal/api.mjs`.

## Public API and versions

- Public means the main entry of each package, and each subpath in its `exports` with no `internal/` in it. Anything under `internal/` can change in any release.
- The names of layouts, partials and SCSS files in the base theme are part of the contract. To rename one is a breaking change.
- Each change to a package needs a changeset (`npx changeset`). While the version is 0.x, choose `minor` for a breaking change or a new feature, and `patch` for a fix.

## Design Decisions (Intentional, Do Not "Fix")

The following look like duplication or friction at first glance but are deliberate. Reverting any of them re-creates a real problem — file an issue first if you think a change is warranted.

1. **Two `deepMerge` implementations** — `core/lib/cascade/config.mjs:deepMergeConfig` and `build-vite/utils/merge-config.mjs:deepMergeViteConfig` have different semantics by design. Config merge is generic deep merge with null-clearing; the Vite variant is shallow with explicit deep keys (`resolve`, `css`, `build.rollupOptions.input`, `server`) chosen to match Vite's config shape. Unifying them would force one or the other to grow special cases. Keep separate.

2. **`loadModuleFromPath` thin (3 callers)** — `eleventyPluginThemer` calls it for the filter overrides, the shortcode overrides and the user theme config. Inlining trades two-line readability for divergence risk on the dynamic-import + extension-iteration pattern. Keep extracted.

3. **Theme-base owns escape functions, not core** — `safeUrl`, `escapeHtml`, etc. live in `packages/themes/base/lib/escape.mjs` because themes own rendering and therefore own the escaping strategy. Moving them to core would couple core to a rendering choice (Nunjucks autoescape: false). Themes that adopt a different rendering model can ship their own.

4. **Direct-call vs `addPlugin` for `dir`** — Eleventy defers `addPlugin` execution until *after* the config function returns, so consumers needing `dir` in their return value must call `eleventyPluginThemer` directly. This is an Eleventy lifecycle constraint, not a plugin design flaw. Both invocation styles populate the shared context identically.

5. **PostCSS config can't read the themer context** — `postcss.config.mjs` is loaded synchronously at module import time, before Eleventy's async config function runs. `createPostcssConfig` therefore re-reads `theme.json` via `resolveThemeMetadata`. The cost is one static-file read per build; not worth a side-channel.

6. **Dev-time config is not shared with consumers** — ESLint, Stylelint, Prettier, and Vitest configs in this repo are for **this repo's** development only. Consumer projects (e.g. `eleventy-starter`) own their dev tooling independently. Do not add a `@eleventy-plugin-themer/configs` package or similar shared-tooling export, and do not flag duplicated dev configs across repos as a DRY violation. Apparent overlap with consumer repos is fine — runtime APIs are the only intentional coupling.
