# @eleventy-plugin-themer/build-vite

Vite integration with production optimizations for Eleventy themes built with `@eleventy-plugin-themer/core`.

## Features

- **Auto-Import** - Automatically imports theme styles and scripts into user entry points
- **Feature Discovery** - Discovers and bundles theme features as Vite entry points
- **PurgeCSS** - Removes unused CSS from production builds
- **Critical CSS** - Inlines critical CSS and async loads the rest (via Beasties)
- **HTML Minification** - Minifies HTML output
- **Link Validation** - Validates internal links and images after build
- **Non-HTML Preservation** - Preserves files like RSS feeds and sitemaps
- **Dev Server** - Serves feature scripts during development with HMR

## Installation

```bash
npm install -D @eleventy-plugin-themer/build-vite @11ty/eleventy-plugin-vite
```

## Usage

```js
// eleventy.config.mjs
import { eleventyPluginThemer } from '@eleventy-plugin-themer/core';
import { eleventyPluginThemerVite } from '@eleventy-plugin-themer/build-vite';

const THEME_NAME = '@eleventy-plugin-themer/theme-base';

export default async function (eleventyConfig) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  // Register core theme plugin (direct call so we can spread `dir` into the return value)
  const { dir } = await eleventyPluginThemer(eleventyConfig, {
    theme: THEME_NAME,
    projectRoot: __dirname,
    input: 'content',
    output: '_site',
  });

  // Register Vite plugin with optimizations
  await eleventyPluginThemerVite(eleventyConfig, {
    theme: THEME_NAME,
    projectRoot: __dirname,
    optimizations: {
      purgeCSS: true,
      criticalCSS: true,
      minifyHTML: true,
      validateLinks: true,
      preserveNonHtml: {
        extensions: ['xml', 'txt', 'xsl'],
      },
    },
  });

  return { dir };
}
```

## API

### `eleventyPluginThemerVite(eleventyConfig, options)`

Eleventy plugin that wraps `@11ty/eleventy-plugin-vite` with theme-aware configuration.

**Options:**

- `theme` (string, required) - Theme package name
- `projectRoot` (string, required) - Project root path
- `scriptsEntry` (string) - Main scripts entry point (default: `'overrides/scripts/main.js'`)
- `tempFolderName` (string) - Vite temp folder name (default: `'.11ty-vite'`)
- `overridePaths` (Object) - Override paths configuration
- `viteOptions` (Object) - Additional Vite options to merge with theme defaults
- `optimizations` (Object) - Production optimization toggles:
  - `purgeCSS` (boolean | Object) - Remove unused CSS
  - `criticalCSS` (boolean | Object) - Inline critical CSS. Rules that match `data-theme` are always kept. An `allowRules` array you pass adds to that default. `allowRulePatterns` is an array of regular expressions as strings, for a theme to set in `theme.json`. Each one keeps the rules it matches
  - `minifyHTML` (boolean | Object) - Minify HTML output
  - `validateLinks` (boolean | Object) - Validate internal links
  - `preserveNonHtml` (Object) - Preserve non-HTML files. Provide `{ extensions: ['xml', 'txt'] }`

### `minifyHTML` options

`true` uses the defaults. An object changes them, with these names from [`@swc/html`](https://github.com/swc-project/swc/tree/main/packages/html):

| Option                              | Default   | Notes                                                                                |
| ----------------------------------- | --------- | ------------------------------------------------------------------------------------ |
| `collapseWhitespaces`               | `'smart'` | Or `'none'`, `'conservative'`, `'advanced-conservative'`, `'all'`, `'only-metadata'` |
| `minifyJs`                          | `true`    | Inline scripts. Takes an object of settings too                                      |
| `minifyCss`                         | `true`    | Inline styles. Takes an object too                                                   |
| `minifyJson`                        | `false`   | `true` sorts the keys of JSON data                                                   |
| `removeComments`                    | `true`    |                                                                                      |
| `preserveComments`                  |           | Comments to keep, as regular expressions in strings                                  |
| `minifyConditionalComments`         | `false`   | `true` minifies the HTML inside `<!--[if IE]>`                                       |
| `removeEmptyAttributes`             | `true`    |                                                                                      |
| `removeRedundantAttributes`         | `'smart'` | Or `'none'`, `'all'`                                                                 |
| `collapseBooleanAttributes`         | `true`    |                                                                                      |
| `normalizeAttributes`               | `true`    |                                                                                      |
| `sortAttributes`                    | `false`   |                                                                                      |
| `sortSpaceSeparatedAttributeValues` | `true`    | Sorts `class` and the like                                                           |
| `tagOmission`                       | `false`   | `true` drops optional tags                                                           |
| `quotes`                            | `false`   | `true` quotes each attribute value                                                   |
| `forceSetHtml5Doctype`              | `false`   |                                                                                      |
| `scriptingEnabled`                  | `true`    | Keeps what is inside `<noscript>` as written                                         |
| `minifyAdditionalScriptsContent`    |           | Pairs of a script type and a minifier                                                |
| `minifyAdditionalAttributes`        |           | Pairs of an attribute name and a minifier                                            |

A minifier in those pairs is `'html'`, `'css'`, `'json'`, `'js-script'` or `'js-module'`.

Four `html-minifier-terser` names work as before: `removeComments`, `removeEmptyAttributes`, `collapseBooleanAttributes` and `sortAttributes`. So do these:

| Old name                          | Same as                               |
| --------------------------------- | ------------------------------------- |
| `collapseWhitespace: false`       | `collapseWhitespaces: 'none'`         |
| `conservativeCollapse: true`      | `collapseWhitespaces: 'conservative'` |
| `minifyJS`                        | `minifyJs`                            |
| `minifyCSS`                       | `minifyCss`                           |
| `removeOptionalTags`              | `tagOmission`                         |
| `removeRedundantAttributes: true` | `removeRedundantAttributes: 'smart'`  |
| `removeAttributeQuotes: false`    | `quotes: true`                        |
| `sortClassName`                   | `sortSpaceSeparatedAttributeValues`   |
| `useShortDoctype`                 | `forceSetHtml5Doctype`                |
| `processConditionalComments`      | `minifyConditionalComments`           |
| `ignoreCustomComments`            | `preserveComments`                    |

Where you set both names, the new one counts. A name in neither table gives a warning and does nothing.

You also get a warning for a value that can't carry over, and the default applies. A function or an object of terser settings gets this warning. So does a regular expression with a flag or a lookahead in `ignoreCustomComments`.

A page cut off inside a tag, comment, script or style fails the build. With `criticalCSS` on, that step can mend the page first. Other faults in the HTML give a warning, but a missing doctype gives none.

A part of a page gains no `<html>`, `<head>` or `<body>`. Some pages get gentler settings, to keep them reading as written:

- `<dialog>`, `<font>`, `<ruby>` or `<slot>` turns `collapseWhitespaces: 'smart'` into `'conservative'`.
- A `<style>` inside `<svg>` or `<math>` keeps the inline CSS of the page as written.
- A `<script>` in either one keeps the inline JavaScript as written. So does `javascript:` in any attribute.

Two kinds of page stay as written. Each gets a warning with its path:

- A page where minifying would change its elements or text, or add an attribute. Spaces and inline code don't count.
- A page with `<!-- htmlmin:ignore -->`. The minifier can't skip part of a page.

`collapseWhitespaces: 'smart'` drops the space between block tags. Where your CSS makes those inline, set it to `'conservative'`.

### How `optimizations` merges with `theme.json#build`

A theme can declare build hints in its `theme.json` under `build.*` (`build.purgeCSS`, `build.criticalCSS` and `build.postcss`). These are merged with the consumer's `optimizations` config at plugin init by `mergeThemeBuildHints`:

- **Joined lists** (`purgeCSS.safelist.standard`, `safelist.deep`, `safelist.greedy` and `criticalCSS.allowRulePatterns`): theme entries come **first**, user entries **append** (deduped). Theme entries cannot be silently shadowed by a user typo, and greedy patterns the theme relies on stay at the head of the array.
- **Every other option** (including lists such as `allowRules`): user values **win**. Options that only the theme sets pass through. Setting `purgeCSS: true` enables the optimisation with the theme's hints as they are.
- **Booleans / primitives**: user value replaces.
- **PostCSS plugins** (`build.postcss.plugins`) follow the same rule: theme-declared plugins run first, user-supplied plugins append. Override a theme plugin by re-declaring an entry with the same `package` name in your project's `postcss.config.mjs`.

Disabling a theme-provided optimisation entirely: set the toggle to `false` in `optimizations` (e.g. `purgeCSS: false`).

### `getFeatureEntries(projectRoot, themeMetadata, opts?)`

Returns Vite entry points for the main script and all discovered features. Used internally by `eleventyPluginThemerVite`, but available for advanced use cases.

```js
import { getFeatureEntries } from '@eleventy-plugin-themer/build-vite';
import { metadata } from '@eleventy-plugin-themer/theme-base';

const input = getFeatureEntries(__dirname, metadata, {
  resolvedOverridePaths, // optional; auto-resolved if absent
  discoveredFeatures, // optional Map; avoids redundant FS scan
});
```

If you've already called `getAvailableFeatures()` at plugin init, pass the resulting Map as `opts.discoveredFeatures` to skip a duplicate filesystem scan.

### Individual Plugins

Optimization plugins can be imported individually for custom build pipelines:

```js
import {
  purgeCSSFiles,
  generateCriticalCSS,
  minifyHTML,
  validateLinks,
  preserveNonHtmlFiles,
} from '@eleventy-plugin-themer/build-vite';
```

All follow the signature `(outputDir, options) => Promise<void>` and throw on failure.

## Integration check

`eleventyPluginThemerVite` runs a one-shot sanity check at plugin init that compares your environment against the package's declared peer ranges:

- Node version vs `engines.node` (>=22.12.0)
- `vite` peer version vs the supported major(s)
- `@11ty/eleventy-plugin-vite` peer version vs the supported major(s)

On a healthy environment you'll see one line on startup:

```text
[themer/build-vite 0.1.0] integration check: OK
```

On mismatch you get actionable warnings. The check **never throws** — a corrupt manifest or unreadable peer is logged and skipped so it can't take down your build. Opt out with `skipIntegrationCheck: true` if you're running a custom build flow.

## Logging

Set `THEME_LOG_LEVEL` environment variable to control output verbosity:

```bash
THEME_LOG_LEVEL=silent npx eleventy  # No theme output
THEME_LOG_LEVEL=error npx eleventy   # Errors only
THEME_LOG_LEVEL=warn npx eleventy    # Errors + warnings
THEME_LOG_LEVEL=info npx eleventy    # Default
THEME_LOG_LEVEL=debug npx eleventy   # Verbose
```

## License

MIT
