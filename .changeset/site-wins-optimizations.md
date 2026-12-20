---
'@eleventy-plugin-themer/build-vite': patch
---

A site now wins over the theme for options in `optimizations`. Before, the theme won when neither side set a `safelist`. When one side set a `safelist`, the theme options outside it were lost. Themes that set options besides `safelist` now see them reach the optimisation.
