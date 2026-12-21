---
name: verify
description: Try a change for real before you commit it. Use after any change to a template, filter, shortcode, the cascade or the Vite options, when the tests pass and you still have not read the built pages.
---

# Verify a change

Passing tests do not prove the built pages are right. Build a small site and read what it writes. No browser and no outside data are needed. The sites in `e2e/fixtures` are the test data.

## 1. Pick the fixture

- `minimal`: layouts, partials and the cascade.
- `overrides`: filters and shortcodes.
- `full-optims`: the Vite options.
- `drafts`: draft pages.

## 2. Build it by hand

From a fresh clone, run `npm ci` once. Then, with `<name>` the fixture:

```bash
cd e2e/fixtures/<name>
ln -sfn ../../../node_modules node_modules
rm -rf _site .11ty-vite
npx eleventy
```

The `node_modules` link is needed because core finds the theme at `<fixture>/node_modules/<theme>`. Both `node_modules` and `_site` are ignored by git.

## 3. Read the pages

Open the files in `_site`, such as `_site/index.html`. Read the HTML that the changed part wrote. A green exit code is not enough. Check that the output is what you meant.

## 4. Break it on purpose

Pick one input that must fail. The `broken*` fixtures show how. For example, `e2e/fixtures/broken-theme-key` holds an unknown key in `theme.config.mjs`. Build it as in step 2. The build must exit non-zero and the error must name the key and the path of the file.

## 5. Run the suites

```bash
npm test
npm run test:e2e
npm run lint
```

## 6. Report

Say which fixture you built, which page you read and what the failing case printed.
