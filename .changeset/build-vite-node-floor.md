---
'@eleventy-plugin-themer/build-vite': patch
---

This release raises the Node floor of `build-vite` from 22 to 22.12. On Node 22.0 to 22.11, upgrade Node first. The startup check warns on those versions.

It also updates PurgeCSS to 9 and `glob` to 15. PurgeCSS 9 keeps some rules that 8 removed, such as `:host` and `:where(.used):hover`. It drops the `@property` rules of variables that nothing uses, which 8 kept.
