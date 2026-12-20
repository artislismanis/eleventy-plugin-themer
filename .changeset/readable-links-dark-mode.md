---
'@eleventy-plugin-themer/build-vite': patch
'@eleventy-plugin-themer/theme-base': patch
---

Links in the base theme now keep their colours in a production build. `theme-base` stops `purgeCSS` from dropping the `a[href]` rules and keeps them in the inlined CSS. The dark `linkHover` is now `#be8090` and the `#` link beside a heading is a little stronger, so both reach a 4.5 to 1 contrast. `build-vite` adds a `criticalCSS` option, `allowRulePatterns`, that takes regular expressions as strings so a theme can set it in `theme.json`.
