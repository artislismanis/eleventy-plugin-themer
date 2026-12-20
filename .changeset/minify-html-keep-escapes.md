---
'@eleventy-plugin-themer/build-vite': patch
---

The HTML minifier no longer writes escaped quotes back as bare quotes. A quote in a URL could add an attribute such as `onclick` to a link once `minifyHTML` ran. A page with quotes in its description no longer fails to minify.

Update `build-vite` and `theme-base` together. A minified build needs both for this fix.
