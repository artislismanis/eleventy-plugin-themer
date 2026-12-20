---
'@eleventy-plugin-themer/theme-base': patch
---

Seven links in the layouts now pass their URL through `escapeAttr` after `safeUrl`. A quote in a URL can no longer add an attribute to the link. Sites with copied layouts must add `| escapeAttr` after `safeUrl` in their own `href` values.

An author who wrote `&amp;` by hand in a navigation `url` must now write a plain `&`. The template now escapes it.

Update `build-vite` and `theme-base` together. A minified build needs both for this fix.
