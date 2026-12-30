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

The base theme needs more packages. Its [installation command](../../themes/base/README.md#installation) lists them all.

## Usage

```js
// eleventy.config.mjs
import path from 'path';
import { fileURLToPath } from 'url';

import eleventyNavigation from '@11ty/eleventy-navigation';
import syntaxHighlight from '@11ty/eleventy-plugin-syntaxhighlight';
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

  // The base theme needs both
  eleventyConfig.addPlugin(eleventyNavigation);
  eleventyConfig.addPlugin(syntaxHighlight);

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

`true` turns on ten of the rewrites in [`htmlnano`](https://htmlnano.netlify.app/modules). Pass an object to change any option.

| Option                        | Default              | What it does, and why it is safe                                                                                           |
| ----------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `collapseWhitespace`          | `'conservative'`     | Leaves one space in text, and none in the `<head>`. It skips `<pre>`, `<textarea>`, scripts and styles. `'all'` drops more |
| `removeComments`              | `'safe'`             | Comments don't render. Conditional comments stay, and so do those that start with `!` or `#`. `'all'` keeps none           |
| `minifyJs`                    | `{}`                 | Shortens inline scripts and event handlers, and keeps what they do. Takes an object of `terser` settings                   |
| `minifyJson`                  | `true`               | Shortens JSON in scripts. The value it holds is the same                                                                   |
| `minifyCharacterReferences`   | `true`               | Shortens entities. It never writes a bare `<` in text                                                                      |
| `collapseAttributeWhitespace` | `true`               | Drops spaces that don't count, in `class`, `style`, URLs and event handlers. `title`, `alt` and `value` stay               |
| `collapseBooleanAttributes`   | `{ amphtml: false }` | Writes `disabled="disabled"` as `disabled`, which means the same                                                           |
| `removeEmptyAttributes`       | `true`               | Drops an empty `class`, `id` and the like, which do nothing                                                                |
| `removeAttributeQuotes`       | `true`               | Drops quotes only where the value reads the same without them                                                              |
| `normalizeDoctype`            | `'html5'`            | Shortens the HTML5 doctype only, so the browser keeps its mode. `true` shortens older ones too                             |

By default, `removeComments` also keeps `noindex` and `sse` comments, and those that start with `more`.

The other seven are off. Some of them change placeholders such as `{{name}}`. Set one to `true` to turn it on:

| Option                       | What it does                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `sortAttributesWithLists`    | Sorts `class` and the like                                                    |
| `deduplicateAttributeValues` | Drops a class listed twice                                                    |
| `normalizeAttributeValues`   | Lower case for values such as `method="POST"`. Drops a value that isn't valid |
| `minifyAttributes`           | Drops spaces in the `content` of a `<meta>` and the like                      |
| `removeRedundantAttributes`  | Drops attributes that repeat the default, such as `type` on scripts           |
| `sortAttributes`             | Sorts attributes by name                                                      |
| `removeOptionalTags`         | Drops tags such as `<body>` and `</p>`                                        |

The minifier does not change CSS in `<style>` or script templates such as `text/x-template`. The rewrites above apply inside `<svg>` too, but nothing shortens its paths.

#### Names from `html-minifier-terser`

These old names work. Where you set the old and the new name, the new one counts.

| Old name                     | Same as                   |
| ---------------------------- | ------------------------- |
| `minifyJS`                   | `minifyJs`                |
| `sortClassName`              | `sortAttributesWithLists` |
| `useShortDoctype`            | `normalizeDoctype`        |
| `conservativeCollapse: true` | The default               |
| `minifyCSS: false`           | The default               |

An old name that is also in the tables of options works too, such as `removeComments: false`.

These old names do nothing, and the build warns that each one is not supported: `caseSensitive`, `collapseInlineTagWhitespace`, `continueOnParseError`, `customAttrAssign`, `customAttrCollapse`, `customAttrSurround`, `customEventAttributes`, `decodeEntities`, `html5`, `ignoreCustomComments`, `ignoreCustomFragments`, `includeAutoGeneratedTags`, `keepClosingSlash`, `maxLineLength`, `minifyCSS`, `minifyURLs`, `noNewlinesBeforeTagClose`, `preserveLineBreaks`, `preventAttributesEscaping`, `processConditionalComments`, `processScripts`, `quoteCharacter`, `removeEmptyElements`, `removeScriptTypeAttributes`, `removeStyleLinkTypeAttributes`, `removeTagWhitespace` and `trimCustomFragments`.

Any other unknown name gives the same warning.

A value can fail to carry over too. Examples are `conservativeCollapse: false` and a function for `minifyJS`. The build then warns about the value and uses the default.

#### Some pages stay as written or fail the build

- A page with `<!-- htmlmin:ignore -->` stays as written, with a warning. The minifier can't skip part of a page.
- A page cut off inside a tag, comment, script or style fails the build. Its file stays as it was.
- A page that holds only comments fails the build too, unless one stays.
- A page with `<?php ... ?>`, `<?xml ... ?>`, `<![if ...]>`, `<!x>` or `</>` fails the build. So does a stray end tag straight after a bare `<`. The minifier would drop these. The text left behind can turn into a live tag. The same markup is fine as text in a script, comment or attribute.
- With `criticalCSS` on, that step reads the page first. It can mend the page or drop the markup, and the build then passes.
- Two kinds of page keep all their JavaScript and JSON as written, whatever you set. One has a `<script>` inside `<svg>` or `<math>`. The other has a `<script>` or event handler inside `<noscript>`. Minifying there can turn text into a live tag.

### What shrinks CSS

A production build runs these steps.

| Step                                            | What it shrinks                                                                         | How to get it                                                                                                                                                      |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`cssnano`](https://cssnano.github.io/cssnano/) | CSS files and `<style>` tags. Also `style` attributes that use `url()` or `image-set()` | A theme such as the base theme lists it in `build.postcss`. Your `postcss.config.mjs` exports the result of `createPostcssConfig` from `./postcss` in this package |
| Vite                                            | CSS files and `<style>` tags                                                            | On by default. Vite 8 uses `lightningcss` for it                                                                                                                   |
| `purgeCSS`                                      | CSS files                                                                               | Turn the option on. It drops rules the site does not use                                                                                                           |
| `criticalCSS`                                   | `<style>` tags                                                                          | Turn the option on. It also drops rules the page does not use                                                                                                      |
| `minifyHTML`                                    | Spaces at the ends of `style` attributes                                                | Turn the option on. It keeps the CSS inside as written                                                                                                             |

### How `optimizations` merges with `theme.json#build`

A theme can declare build hints in its `theme.json` under `build.*` (`build.purgeCSS`, `build.criticalCSS` and `build.postcss`). These are merged with the consumer's `optimizations` config at plugin init by `mergeThemeBuildHints`:

- **Joined lists** (`purgeCSS.safelist.standard`, `safelist.deep`, `safelist.greedy` and `criticalCSS.allowRulePatterns`): theme entries come **first**, user entries **append** (deduped). Theme entries cannot be silently shadowed by a user typo, and greedy patterns the theme relies on stay at the head of the array.
- **Every other option** (including lists such as `allowRules`): user values **win**. Options that only the theme sets pass through. Setting `purgeCSS: true` enables the optimisation with the theme's hints as they are.
- **Booleans / primitives**: user value replaces.
- **PostCSS plugins** (`build.postcss.plugins`) follow the same rule: theme-declared plugins run first, user-supplied plugins append. Override a theme plugin by re-declaring an entry with the same `package` name in your project's `postcss.config.mjs`.

Disabling a theme-provided optimisation entirely: set the toggle to `false` in `optimizations` (e.g. `purgeCSS: false`).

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
