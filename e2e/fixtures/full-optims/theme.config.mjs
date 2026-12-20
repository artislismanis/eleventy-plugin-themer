import { defineThemeConfig } from '@eleventy-plugin-themer/core';

// Data overrides validated against theme.json#config (strict top-level keys).
export default defineThemeConfig({
  colors: {
    light: { link: '#112234', linkHover: '#445567', linkVisited: '#778890' },
    dark: { link: '#ddeef0', linkHover: '#ccddef', linkVisited: '#bbccde' },
  },
  themeToggle: { defaultTheme: 'dark', showToggle: true },
  codeHighlighting: { prismTheme: 'prism-okaidia', diffHighlight: true },
  footer: { copyright: '© {year} {site.title}', showPoweredBy: true, showGitSha: false },
});
