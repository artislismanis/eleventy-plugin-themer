import fs from 'fs';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseDocument, DomUtils } from 'htmlparser2';

import { minifyHTML } from '../../plugins/minify-html.mjs';

const EVIL = '/a" onclick="x';

let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minify-html-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

async function minifyPage(html) {
  const file = path.join(dir, 'index.html');
  fs.writeFileSync(file, html);
  await minifyHTML(dir);
  return fs.readFileSync(file, 'utf-8');
}

describe('minifyHTML', () => {
  it('keeps a quote in a URL inside the href', async () => {
    const out = await minifyPage(
      `<!doctype html><html><head><title>t</title></head><body><a href="${EVIL.replace(/"/g, '&quot;')}">x</a></body></html>`,
    );
    const [a] = DomUtils.getElementsByTagName('a', parseDocument(out));
    expect(a.attribs.onclick).toBeUndefined();
    expect(a.attribs.href).toBe(EVIL);
  });

  it('keeps a plain ampersand in a URL', async () => {
    const out = await minifyPage(
      '<!doctype html><html><head><title>t</title></head><body><a href="/a?x=1&amp;y=2">x</a></body></html>',
    );
    const [a] = DomUtils.getElementsByTagName('a', parseDocument(out));
    expect(a.attribs.href).toBe('/a?x=1&y=2');
  });
});
