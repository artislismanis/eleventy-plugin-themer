---
'@eleventy-plugin-themer/build-vite': minor
---

`minifyHTML` uses `@swc/html` in place of `html-minifier-terser`, which has high advisories and no fix.

If your site passes `minifyHTML: { ... }`, run a build and read the warnings that name an option. Remove that option, or change its value. The README lists what works.

A page with `<!-- htmlmin:ignore -->` stays as written, with a warning. The new minifier can't skip part of a page. Take out both markers to minify it all.

A page cut off inside a tag, comment, script or style fails the build. With `criticalCSS` on, that step can mend the page first.

This release also drops `terser` from what gets installed. If your Vite options set `minify: 'terser'`, install it in your site.
