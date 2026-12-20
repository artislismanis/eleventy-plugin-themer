# @eleventy-plugin-themer/build-vite

## 0.6.0

### Minor Changes

- [#134](https://github.com/artislismanis/eleventy-plugin-themer/pull/134) [`aeaa061`](https://github.com/artislismanis/eleventy-plugin-themer/commit/aeaa06107d94e79859f51e84f9fe19d3700c773e) Thanks [@artislismanis](https://github.com/artislismanis)! - Links in the base theme keep their colours in a production build. `purgeCSS` no longer drops the `a[href]` rules, and `criticalCSS` keeps them in the inlined CSS. The dark `linkHover` is `#be8090` and the `#` link beside a heading is a little stronger, so every link reaches 4.5 to 1 contrast.

  Light mode changes too. Links go from blue to near black, visited links go grey and the nav loses its underlines. A site whose CSS sets only `a { color }` now gets the visited and hover colours of the theme. It can set its own in `theme.config.mjs`.

  `build-vite` adds a `criticalCSS` option, `allowRulePatterns`. It takes regular expressions as strings so a theme can set it in `theme.json`. Theme and site lists join, with the theme first.

### Patch Changes

- [#138](https://github.com/artislismanis/eleventy-plugin-themer/pull/138) [`d7a6448`](https://github.com/artislismanis/eleventy-plugin-themer/commit/d7a64488531717d3a25db88bc331921dbcd04bed) Thanks [@artislismanis](https://github.com/artislismanis)! - The HTML minifier no longer writes escaped quotes back as bare quotes. A quote in a URL could add an attribute such as `onclick` to a link once `minifyHTML` ran. A page with quotes in its description no longer fails to minify.

  Update `build-vite` and `theme-base` together. A minified build needs both for this fix.

- [#139](https://github.com/artislismanis/eleventy-plugin-themer/pull/139) [`0ea2b28`](https://github.com/artislismanis/eleventy-plugin-themer/commit/0ea2b287d7f142ac29a83fbbf183f827cc1db104) Thanks [@artislismanis](https://github.com/artislismanis)! - A site now wins over the theme for options in `optimizations`. Before, the theme won when neither side set a `safelist`. When one side set a `safelist`, the theme options outside it were lost. Themes that set options besides `safelist` now see them reach the optimisation.

## 0.5.3

### Patch Changes

- [#133](https://github.com/artislismanis/eleventy-plugin-themer/pull/133) [`572fb2f`](https://github.com/artislismanis/eleventy-plugin-themer/commit/572fb2fd424999ccadc76ffb16909fb1add80846) Thanks [@artislismanis](https://github.com/artislismanis)! - This release raises the Node floor of `build-vite` from 22 to 22.12. On Node 22.0 to 22.11, upgrade Node first. The startup check warns on those versions.

  It also updates PurgeCSS to 9 and `glob` to 15. PurgeCSS 9 keeps some rules that 8 removed, such as `:host` and `:where(.used):hover`. It drops the `@property` rules of variables that nothing uses, which 8 kept.

- [#126](https://github.com/artislismanis/eleventy-plugin-themer/pull/126) [`ff6d102`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ff6d102c4221998aa92ce78ed7899fd736f70071) Thanks [@artislismanis](https://github.com/artislismanis)! - Fix the install step and the Beasties name in the README.

- [#127](https://github.com/artislismanis/eleventy-plugin-themer/pull/127) [`3e6b60a`](https://github.com/artislismanis/eleventy-plugin-themer/commit/3e6b60acfa0bcc60d07e5d5e219ce0f7a706989f) Thanks [@artislismanis](https://github.com/artislismanis)! - Pages built with `criticalCSS` now paint in the right theme from the first frame. `build-vite` keeps the `data-theme` rules in the inlined CSS, and `theme-base` sets `data-theme` from an inline script in the `<head>`. A site or theme with its own `base.njk` must add that early script itself.

## 0.5.1

### Patch Changes

- Updated dependencies [[`dbcdd3a`](https://github.com/artislismanis/eleventy-plugin-themer/commit/dbcdd3ab6baf4a652ba53d4fe3e21563d165a0e8)]:
  - @eleventy-plugin-themer/core@0.5.1

## 0.5.0

### Minor Changes

- [#38](https://github.com/artislismanis/eleventy-plugin-themer/pull/38) [`82d6f87`](https://github.com/artislismanis/eleventy-plugin-themer/commit/82d6f872d5b3e37e0ccd623574ee6f0dc39739a7) Thanks [@artislismanis](https://github.com/artislismanis)! - Support Vite 8 and `@11ty/eleventy-plugin-vite` 8.

  Peer ranges widen to `vite: ^5 || ^6 || ^7 || ^8` and
  `@11ty/eleventy-plugin-vite: ^7 || ^8` — additive, so Vite 5–7 consumers are
  unaffected.

  Vite 8 replaces Rollup with Rolldown, which validates `rollupOptions.input`
  keys more strictly than Rollup did. Feature entries were keyed as
  `/<name>.js` to mirror the dev-server URL that the `feature-serve` plugin
  handles, and Rolldown rejects that with
  `INVALID_OPTION: Invalid substitution "/<name>.js" for placeholder "[name]"`.
  Entry keys are now the plain feature name; `entryFileNames` already stripped
  the prefix, so **emitted filenames are unchanged** (`<name>.<hash>.js`) and
  dev-server URL handling is untouched.

## 0.4.3

### Patch Changes

- [#21](https://github.com/artislismanis/eleventy-plugin-themer/pull/21) [`c7e8cdc`](https://github.com/artislismanis/eleventy-plugin-themer/commit/c7e8cdc9c3b43938900bbd2c7e1e26cf44403a92) Thanks [@artislismanis](https://github.com/artislismanis)! - build-vite: default Beasties `criticalCSS` to `pruneSource: false`. Beasties under-detects some rules (`:root` custom-property bridges, id/element/`:has()` selectors) and would delete them from the linked stylesheet without inlining them, silently dropping styles in production (e.g. a customised light palette reverting to theme defaults). Consumers can still opt back in via `optimizations.criticalCSS.pruneSource`.

  core: add first-class `wordmark` (`{ text, accent? }`) and `tagline` (`boolean | string`) fields to `siteBrandingSchema`, so themes can render a styled text logo without relying on the non-strict passthrough.

- Updated dependencies [[`c7e8cdc`](https://github.com/artislismanis/eleventy-plugin-themer/commit/c7e8cdc9c3b43938900bbd2c7e1e26cf44403a92)]:
  - @eleventy-plugin-themer/core@0.4.3

## 0.4.1

### Patch Changes

- [#16](https://github.com/artislismanis/eleventy-plugin-themer/pull/16) [`63b162d`](https://github.com/artislismanis/eleventy-plugin-themer/commit/63b162d28ae83cfc36e8666a14754becba17fde0) Thanks [@artislismanis](https://github.com/artislismanis)! - Replace the deprecated `critters` dependency with its maintained drop-in fork `beasties` for critical-CSS inlining. No API or behaviour change; removes the npm deprecation warning consumers saw on install.

## 0.4.0

### Minor Changes

- [#14](https://github.com/artislismanis/eleventy-plugin-themer/pull/14) [`c1ca815`](https://github.com/artislismanis/eleventy-plugin-themer/commit/c1ca81597da5c4af4c10919a95c4552af60b5e16) Thanks [@artislismanis](https://github.com/artislismanis)! - Template contract v1: a versioned framework↔theme template API.
  - core: `contractVersion` handshake (`THEMER_CONTRACT_VERSION` / `MIN_SUPPORTED_CONTRACT_VERSION`); framework-owned `siteDataSchema` (social/analytics/branding/comments/features) + `capabilitiesSchema` + `siteCapabilityWarnings`; site-data validation preprocessor (hard-fail on shape, warn on theme-unsupported capability); `SOCIAL_PLATFORMS` table + `socialUrl` filter; `defineSiteData()`; minimum-spec conformance (required `base.njk`). Normative spec at `docs/spec/template-contract.md`.
  - theme-base: declares `contractVersion` + `capabilities`; reads theme-agnostic data from the `site` global; drops the duplicated `socialPlatforms` table and the `socialUrl` filter (now in core); social text fallback.
  - build-vite: tracks the core dep range; no behavioural change.

  Linked group → all three release together as 0.4.0.

### Patch Changes

- Updated dependencies [[`c1ca815`](https://github.com/artislismanis/eleventy-plugin-themer/commit/c1ca81597da5c4af4c10919a95c4552af60b5e16)]:
  - @eleventy-plugin-themer/core@0.4.0

## 0.3.0

### Patch Changes

- [#12](https://github.com/artislismanis/eleventy-plugin-themer/pull/12) [`4b968dc`](https://github.com/artislismanis/eleventy-plugin-themer/commit/4b968dc08b329ec22c80a24cf7dd8a2798a15176) Thanks [@artislismanis](https://github.com/artislismanis)! - Run the `validateLinks` optimization last, regardless of the order keys appear in the consumer's `optimizations` config. Previously, declaring `validateLinks` before `preserveNonHtml` caused false "broken link" failures for links pointing at restored non-HTML files (e.g. `/feed.xml`, `/sitemap.xml`), because validation ran before those files were put back into the output.

## 0.1.0

### Minor Changes

- [#6](https://github.com/artislismanis/eleventy-plugin-themer/pull/6) [`ce76b07`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ce76b0748182348964479f3d26474bc871e3e9f4) Thanks [@artislismanis](https://github.com/artislismanis)! - User `content/_data/theme.js` `codeHighlighting` overrides (e.g. `prismTheme`, `diffHighlight`) now reach the build. Previously the Vite prism plugin read the theme's `theme.json` defaults directly, so a consumer's chosen Prism theme had no effect on the bundled CSS (and an invalid value couldn't be caught). The core plugin now stashes the merged theme config (`theme.json` defaults + `theme.js`) on the shared themer context, and the build adapter uses it when configuring the prism plugin.

- [#2](https://github.com/artislismanis/eleventy-plugin-themer/pull/2) [`ed23317`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ed23317100ef0c3116e2c0ee2631fb4cff98eb85) Thanks [@artislismanis](https://github.com/artislismanis)! - Initial pre-release (0.1.0) of the Eleventy theme framework.

  **Pre-stable signal:** while on 0.x, breaking changes may land in any minor bump. 1.0.0 will commit to standard SemVer.

  ### Core (`@eleventy-plugin-themer/core`)
  - Build-agnostic cascade system for Eleventy themes
  - Public API: `eleventyPluginThemer`, `resolveThemeMetadata`, `getAvailableFeatures`, `resolveResource`, `resolveFeatureEntryPath`, `getThemeRoot`, `buildPaths`, `resolveOverridePaths`, `DEFAULT_ASSET_ENTRIES`
  - Schema helpers: `themeConfigSchema`, `featuresFrontMatterSchema`, `formatZodIssues` (zod-based runtime validation with strict-key rejection and prototype-pollution guards)
  - Subpath: `./logger` (public), `./internal/safe-keys` (cross-package internal — not part of SemVer surface)
  - Layered cascade: data, config, assets, template engine, override resolution

  ### Build adapter (`@eleventy-plugin-themer/build-vite`)
  - Vite integration via `eleventyPluginThemerVite()` with auto-import, `@theme` alias, SCSS preprocessor config
  - Production optimisations: PurgeCSS, Critical CSS, HTML minification, link validation, non-HTML preservation
  - Three-layer build-hint merge (plugin defaults + theme + consumer)
  - Integration sanity check: validates Node, Vite, and `@11ty/eleventy-plugin-vite` versions against declared peer ranges; emits a single banner on success or actionable warnings on mismatch. Never throws. Opt-out via `skipIntegrationCheck: true`.
  - Individual optimisation plugins exported for custom pipelines

  ### Reference theme (`@eleventy-plugin-themer/theme-base`)
  - Blog-shaped reference implementation with cascade-aware layouts, partials, styles, and features
  - `code-highlighting` feature (Prism with config-driven theme selection)
  - Hero / content-grid / content-box shortcodes
  - Built-in escape filters: `escapeHtml`, `escapeAttr`, `escapeCssValue`, `escapeJsString`, `safeUrl`, `socialUrl`
  - `safeUrl()` uses a strict scheme allowlist (`http`, `https`, `mailto`, `tel`, plus relative URLs); strips control / zero-width / bidi-override chars; rejects `https:\\evil.com` backslash-authority forms; blocks percent-encoded CR/LF in `mailto:`/`tel:`

- [#6](https://github.com/artislismanis/eleventy-plugin-themer/pull/6) [`ce76b07`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ce76b0748182348964479f3d26474bc871e3e9f4) Thanks [@artislismanis](https://github.com/artislismanis)! - Layout overrides now work: a file at `overrides/layouts/<name>.njk` shadows the same-named theme layout referenced via `layout:`. Eleventy resolves top-level layouts from a single includes directory (the theme's), so the core plugin now registers a layout alias for each override file pointing at its path relative to the theme layouts dir. This is OS-neutral (no symlinks/temp dirs) and reads the live file each build, so override edits hot-reload. Adding a brand-new override layout file mid-`--serve` session still needs a restart (aliases are registered once at config time). Partial overrides (via the template loader) are unchanged. Replaces the previous `theme.json#layouts` alias path, which resolved to absolute paths Eleventy rejected.

- [#6](https://github.com/artislismanis/eleventy-plugin-themer/pull/6) [`ce76b07`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ce76b0748182348964479f3d26474bc871e3e9f4) Thanks [@artislismanis](https://github.com/artislismanis)! - Unknown `features` in page front matter now fail the build with a clear `Invalid feature. Available: …` message, validated per page. The core plugin registers an Eleventy preprocessor for this; a `_data/eleventyDataSchema.js` (e.g. the `themerDataSchema` re-export) only validates the global data object, so it never saw per-page front matter and an unknown feature previously surfaced as a cryptic downstream Vite "Failed to resolve /<name>.js" error.

- [#5](https://github.com/artislismanis/eleventy-plugin-themer/pull/5) [`19c4029`](https://github.com/artislismanis/eleventy-plugin-themer/commit/19c4029f91822852263523cc811c0910b2fcb8ce) Thanks [@artislismanis](https://github.com/artislismanis)! - **Pre-1.0 API tightening.** Trimmed the public surface ahead of the first stable release; removed exports that were either internal plumbing leaking out or escape hatches no consumer used.

  ### Core (`@eleventy-plugin-themer/core`)

  Moved the following from the main entry to the new `@eleventy-plugin-themer/core/internal/api` subpath (cross-package internal — not part of SemVer surface):
  - `getThemerContext`, `getThemerDir`, `setThemerContext`
  - `getThemeRoot`
  - `resolveResource`
  - `getAvailableFeatures`

  End users on the standard `createThemerProject` / `eleventyPluginThemer` / `themerDataSchema` flow are unaffected. Adapter authors and tests that imported these names will need to switch to the `internal/api` subpath; that subpath is documented as cross-package only and may change without a changelog entry.

  `resolveThemeMetadata` is now memoized per `(projectRoot, themeName)` for the lifetime of the Node process, so repeated calls (e.g. `eleventy.config.mjs` and `postcss.config.mjs` each instantiating `createThemerProject`) collapse to a single set of disk reads.

  ### Build adapter (`@eleventy-plugin-themer/build-vite`)

  Removed the following public exports from the main entry; they were never wired up by the standard consumer pattern (`eleventyPluginThemerVite`) and were carrying surface area without paying for it:
  - `createThemeViteConfig`
  - Individual optimisation plugins: `themeAutoImportPlugin`, `featureServePlugin`, `purgeCSSFiles`, `generateCriticalCSS`, `minifyHTML`, `validateLinks`, `preserveNonHtmlFiles`
  - `getFeatureEntries`
  - `KNOWN_OPTIMIZATIONS`

  The `./plugins` and `./plugins/*` subpath exports are gone from `package.json`; the modules still exist internally but are no longer addressable from outside the package.

- [#3](https://github.com/artislismanis/eleventy-plugin-themer/pull/3) [`7d56d51`](https://github.com/artislismanis/eleventy-plugin-themer/commit/7d56d512003ce068c9650ad1b2be3744fb1e1d78) Thanks [@artislismanis](https://github.com/artislismanis)! - API consolidation: `eleventyPluginThemer` works via `addPlugin` (use `getThemerDir` helper for dir config when applicable; direct call still required when `dir` must be in the config-function return). New `themerDataSchema` helper as a drop-in `eleventyDataSchema` validator. Auto-watch override directories from inside the plugin. Theme-declared PostCSS plugins via `build.postcss` in `theme.json` and a new `createPostcssConfig` helper (subpath: `@eleventy-plugin-themer/build-vite/postcss`). Internal: shared cascade context between core and vite (`getThemerContext`), extracted `loadModuleFromPath` helper, deduped safelist merge via `mergeStringArrays`, centralized vitest base config, JSDoc typedefs at `@eleventy-plugin-themer/core/types`.

  **Stricter validation (breaking for misconfigured projects):** `eleventyPluginThemerVite` now throws when `eleventyPluginThemer` was not registered first (previously warned and re-resolved); register order is required. It also throws on unknown `optimizations` keys (previously silently ignored), so typos like `purgeCS` fail fast with the valid set listed.

### Patch Changes

- Updated dependencies [[`ce76b07`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ce76b0748182348964479f3d26474bc871e3e9f4), [`ed23317`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ed23317100ef0c3116e2c0ee2631fb4cff98eb85), [`ce76b07`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ce76b0748182348964479f3d26474bc871e3e9f4), [`ce76b07`](https://github.com/artislismanis/eleventy-plugin-themer/commit/ce76b0748182348964479f3d26474bc871e3e9f4), [`19c4029`](https://github.com/artislismanis/eleventy-plugin-themer/commit/19c4029f91822852263523cc811c0910b2fcb8ce), [`7d56d51`](https://github.com/artislismanis/eleventy-plugin-themer/commit/7d56d512003ce068c9650ad1b2be3744fb1e1d78)]:
  - @eleventy-plugin-themer/core@0.1.0
