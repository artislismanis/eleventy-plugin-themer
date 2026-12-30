/**
 * Production optimizations (§15, §17) on the full-optims fixture.
 *
 * Built once by global-setup with NODE_ENV=production so cssnano and template
 * caching paths run. Covers minifyHTML, criticalCSS, PurgeCSS (+ site safelist
 * merge), hashed bundles, and the data override (prism theme / default theme).
 */

import fs from 'fs';
import path from 'path';
import vm from 'vm';

import { describe, it, expect, beforeAll } from 'vitest';

import { readPage } from '../../packages/build/vite/__tests__/helpers/read-page.mjs';
import { fixtureSite, unminifiedSite } from '../helpers/buildFixture.mjs';
import { walkHtml, readFile, parsePage, listDir } from '../helpers/html.mjs';

const site = fixtureSite('full-optims');

function cssText() {
  const dir = path.join(site, 'assets', 'css');
  const files = listDir(dir).filter((f) => f.endsWith('.css'));
  return files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
}

describe('minifyHTML', () => {
  it('strips inter-tag whitespace on every page', () => {
    const failures = walkHtml(site).filter((p) => {
      const html = readFile(p);
      return /<!doctype html>\s*\n/i.test(html) || /<\/head>\s*\n\s*<body/i.test(html);
    });
    expect(failures).toEqual([]);
  });

  it('minifies the inline JavaScript of every page', () => {
    const failures = walkHtml(site).filter((p) =>
      parsePage(p)
        .querySelectorAll('script:not([src])')
        .some((el) => /\n|\/\*/.test(el.innerHTML.trim())),
    );
    expect(failures).toEqual([]);
  });

  it('keeps the elements, visible text and inline CSS of every page', () => {
    const pages = walkHtml(site).map((p) => path.relative(site, p));
    expect(pages.length).toBeGreaterThan(3);
    const stylesOf = (html) => html.match(/(?<=<style[^>]*>)[^]*?(?=<\/style>)/g);
    for (const name of pages) {
      const [before, after] = [unminifiedSite, site].map((dir) => readFile(path.join(dir, name)));
      const { elements, text } = readPage(before);
      expect(after.length, name).toBeLessThan(before.length);
      expect(readPage(after), name).toMatchObject({ elements, text });
      expect(stylesOf(after), name).toEqual(stylesOf(before));
    }
  });

  it('keeps text, entities, pre, textarea and inline scripts reading as written', () => {
    const file = path.join(site, 'minify-cases', 'index.html');
    const html = readFile(file);
    expect(html).toMatch(/<p id=entities>&amp;amp; &amp;copy; a(\u00a0|&nbsp;){2}b<\/p>/);
    expect(html).toContain('<b>one</b> <i>two</i> <span> three </span>');
    expect(html).toContain('<pre>\n\n  first line is blank</pre>');
    expect(html).toMatch(/<textarea [^>]*>\n\nsecond line<\/textarea>/);

    const script = parsePage(file).querySelector('#minify-cases script').innerHTML;
    const document = { documentElement: { dataset: {} } };
    vm.runInNewContext(script, { document });
    expect(document.documentElement.dataset.minifyCases).toBe('</script>|a  b|&amp;');
  });
});

describe('criticalCSS', () => {
  it('inlines a <style> block in the homepage head', () => {
    const head = parsePage(path.join(site, 'index.html')).querySelector('head');
    expect(head.querySelector('style')).not.toBeNull();
  });

  it('keeps the dark palette rules in the inlined CSS', () => {
    const style = parsePage(path.join(site, 'index.html')).querySelector('head style').text;
    expect(style).toMatch(/:root\[data-theme=["']?dark["']?\]\{[^}]*--color-/);
    expect(style).toMatch(/:root:not\(\[data-theme=["']?light["']?\]\)\{[^}]*--color-/);
  });
});

describe('early theme script', () => {
  it('is in the head of the built page after minifyHTML', () => {
    const head = parsePage(path.join(site, 'index.html')).querySelector('head');
    const inline = head.querySelectorAll('script:not([src])').map((s) => s.text);
    expect(
      inline.some(
        (t) => /localStorage\.getItem\(["']theme["']\)/.test(t) && t.includes('dataset.theme'),
      ),
    ).toBe(true);
  });
});

describe('hashed bundles', () => {
  it('emits hashed main JS and CSS', () => {
    expect(
      listDir(path.join(site, 'assets', 'scripts')).some((f) =>
        /^main\.[A-Za-z0-9_-]{6,}\.js$/.test(f),
      ),
    ).toBe(true);
    expect(
      listDir(path.join(site, 'assets', 'css')).some((f) => /\.[A-Za-z0-9_-]{6,}\.css$/.test(f)),
    ).toBe(true);
  });
});

describe('PurgeCSS', () => {
  let css;
  beforeAll(() => {
    css = cssText();
  });

  it('removes an unused, non-safelisted class', () => {
    expect(css).not.toContain('e2e-purge-me');
  });

  it('keeps an unused class matched by the site safelist', () => {
    expect(css).toContain('e2e-keep-me');
  });
});

describe('cssnano (production)', () => {
  it('produced comment-free, whitespace-minimized CSS', () => {
    const css = cssText();
    expect(css.length).toBeGreaterThan(0);
    expect(css).not.toMatch(/\/\*[\s\S]*?\*\//); // comments discarded
    expect(css).not.toMatch(/\n\s{2,}/); // no multi-space indentation
  });
});

describe('data override (content/_data/theme.js)', () => {
  it('applies the overridden default theme to <html>', () => {
    const html = readFile(path.join(site, 'index.html'));
    expect(/data-default-theme=["']?dark/i.test(html)).toBe(true);
  });

  it('bundles the Prism theme chosen in theme.js (codeHighlighting reaches the build)', () => {
    // theme.js sets prismTheme 'prism-okaidia' (bg #272822); the default is
    // 'prism-tomorrow'. Presence proves the merged config reached the build.
    expect(cssText()).toContain('#272822');
  });
});

describe('link rules in a production build', () => {
  const RULES = [
    /:where\(a\[href\]\)\{color:var\(--color-link\)\}/,
    /:where\(a\[href\]\):visited\{color:var\(--color-link-visited\)\}/,
    /:where\(a\[href\]\)(:hover|:active),:where\(a\[href\]\)(:hover|:active)\{color:var\(--color-link-hover\)\}/,
  ];

  it('keeps the rest, visited and hover rules in the linked stylesheet', () => {
    const css = cssText();
    for (const rule of RULES) expect(css).toMatch(rule);
  });

  it('keeps the same three rules in the inlined <style> of every page', () => {
    const failures = walkHtml(site)
      .filter((p) => parsePage(p).querySelector('head style'))
      .filter((p) => {
        const style = parsePage(p).querySelector('head style').text;
        return RULES.some((rule) => !rule.test(style));
      });
    expect(failures).toEqual([]);
  });
});

describe('site link colours (theme.config.mjs)', () => {
  const SET = {
    '--theme-light-link': '#112234',
    '--theme-light-link-hover': '#445567',
    '--theme-light-link-visited': '#778890',
    '--theme-dark-link': '#ddeef0',
    '--theme-dark-link-hover': '#ccddef',
    '--theme-dark-link-visited': '#bbccde',
  };

  it('puts the colours the site sets in the built page', () => {
    const html = readFile(path.join(site, 'index.html'));
    for (const [name, value] of Object.entries(SET)) expect(html).toContain(`${name}:${value}`);
  });

  it('keeps the rules that use those colours in the built CSS', () => {
    const css = cssText();
    for (const name of ['link', 'link-hover', 'link-visited']) {
      expect(css).toContain(`--color-${name}:var(--theme-light-${name},`);
      expect(css).toContain(`--color-${name}:var(--theme-dark-${name},`);
    }
  });
});
