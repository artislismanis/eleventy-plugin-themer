import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import nunjucks from 'nunjucks';
import { parseDocument, DomUtils } from 'htmlparser2';
import { describe, it, expect } from 'vitest';

import filters from '../../lib/filters.mjs';

const LAYOUTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../layouts');
const EVIL = '/a" onclick="x';

function listTemplates(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listTemplates(full);
    return entry.name.endsWith('.njk') ? [full] : [];
  });
}

function render(file, context) {
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(LAYOUTS), {
    autoescape: false,
  });
  for (const [name, fn] of Object.entries({
    ...filters,
    eleventyNavigation: (items) => items,
    eleventyNavigationBreadcrumb: (items) => items,
    getPreviousCollectionItem: (items) => items[0],
    getNextCollectionItem: (items) => items[0],
    filterTagList: (tags) => tags,
    dateToFormat: () => '',
    slugify: (s) => s,
    formatTag: (s) => s,
  })) {
    env.addFilter(name, fn);
  }
  const source = fs
    .readFileSync(path.join(LAYOUTS, file), 'utf8')
    .replace(/^---\n[\s\S]*?\n---\n/, '');
  return env.renderString(source, context);
}

function links(html) {
  return DomUtils.getElementsByTagName('a', parseDocument(html), true);
}

const navEntry = (url) => ({ url, title: 'T' });
const item = (url) => ({ url, data: { title: 'T' } });

const CASES = [
  ['base.njk', 'top menu', (url) => ({ site: {}, collections: { all: [navEntry(url)] } })],
  [
    'post.njk',
    'breadcrumb',
    (url) => ({
      eleventyNavigation: { key: 'k' },
      collections: { all: [navEntry(url)] },
      title: 'T',
    }),
  ],
  [
    'post.njk',
    'previous and next links',
    (url) => ({ collections: { posts: [item(url)] }, page: {}, tags: [] }),
  ],
  ['partials/content/postslist.njk', 'list of posts', (url) => ({ postslist: [item(url)] })],
  [
    'partials/footer/menu.njk',
    'footer menu',
    (url) => ({ collections: { all: [navEntry(url)] } }),
    null,
  ],
];

describe('URLs in href attributes', () => {
  describe.each(CASES)('%s %s', (file, _label, context) => {
    const hrefsFor = (url) =>
      links(render(file, context(url)))
        .filter((a) => !['/', '#main'].includes(a.attribs.href))
        .map((a) => ({ href: a.attribs.href, attribs: Object.keys(a.attribs) }));

    it('keeps a quote inside the href', () => {
      const found = hrefsFor(EVIL);
      expect(found.length).toBeGreaterThan(0);
      for (const { href, attribs } of found) {
        expect(attribs).not.toContain('onclick');
        expect(href).toBe(filters.safeUrl(EVIL));
      }
    });

    it('keeps a plain URL with an ampersand intact', () => {
      const found = hrefsFor('/a?a=1&b=2');
      expect(found.length).toBeGreaterThan(0);
      for (const { href } of found) expect(href).toBe('/a?a=1&b=2');
    });
  });

  it('puts escapeAttr straight after every safeUrl inside an attribute', () => {
    const missing = [];
    for (const file of listTemplates(LAYOUTS)) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        for (const m of line.matchAll(/="[^"]*\bsafeUrl\b(?!\s*\|\s*escapeAttr)[^"]*"/g)) {
          missing.push(`${path.relative(LAYOUTS, file)}:${i + 1} ${m[0]}`);
        }
      });
    }
    expect(missing).toEqual([]);
  });
});
