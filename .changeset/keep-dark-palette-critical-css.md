---
'@eleventy-plugin-themer/build-vite': patch
'@eleventy-plugin-themer/theme-base': patch
---

Pages built with `criticalCSS` now paint in the right theme from the first frame. `build-vite` keeps the `data-theme` rules in the inlined CSS, and `theme-base` sets `data-theme` from an inline script in the `<head>`. A site or theme with its own `base.njk` must add that early script itself.
