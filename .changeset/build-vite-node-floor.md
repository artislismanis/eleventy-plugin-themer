---
'@eleventy-plugin-themer/build-vite': patch
---

Update PurgeCSS to 9 and `glob` to 15. `build-vite` needs Node 22.12 or later, and its startup check warns on anything older. PurgeCSS 9 keeps some rules that 8 removed, such as `:host` and `:where(.used):hover`. It drops the `@property` rules of variables that nothing uses.
