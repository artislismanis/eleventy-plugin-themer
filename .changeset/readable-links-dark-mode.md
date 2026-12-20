---
'@eleventy-plugin-themer/build-vite': patch
'@eleventy-plugin-themer/theme-base': patch
---

Links in the base theme keep their colours in a production build. `purgeCSS` no longer drops the `a[href]` rules, and `criticalCSS` keeps them in the inlined CSS. The dark `linkHover` is `#be8090` and the `#` link beside a heading is a little stronger, so every link reaches 4.5 to 1 contrast.

Light mode changes too. Links go from blue to near black, visited links go grey and the nav loses its underlines. A site whose CSS sets only `a { color }` now gets the visited and hover colours of the theme. It can set its own in `theme.config.mjs`.

`build-vite` adds a `criticalCSS` option, `allowRulePatterns`. It takes regular expressions as strings so a theme can set it in `theme.json`. Theme and site lists join, with the theme first.
