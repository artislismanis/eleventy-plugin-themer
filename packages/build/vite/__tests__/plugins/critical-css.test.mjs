import fs from 'fs';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { generateCriticalCSS } from '../../plugins/critical-css.mjs';

const CSS = `
:root { --bg: #fff; }
@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { --bg: #111; } }
:root[data-theme='dark'] { --bg: #000; }
.used { color: red; }
.unused-thing { color: blue; }
[data-other] { color: green; }
`;

const HTML = `<!doctype html><html><head><link rel="stylesheet" href="/style.css"></head><body><p class="used">hi</p></body></html>`;

let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'critical-css-'));
  fs.writeFileSync(path.join(dir, 'style.css'), CSS);
  fs.writeFileSync(path.join(dir, 'index.html'), HTML);
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

async function inlined(options) {
  await generateCriticalCSS(dir, options);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  return html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
}

describe('generateCriticalCSS', () => {
  it('keeps the light and both dark :root rules by default', async () => {
    const css = await inlined();
    expect(css).toMatch(/:root\{--bg:\s*#fff/);
    expect(css).toMatch(/:root\[data-theme=["']?dark["']?\]/);
    expect(css).toMatch(/:root:not\(\[data-theme=["']?light["']?\]\)/);
  });

  it('keeps data-theme rules and adds the site allowRules', async () => {
    const css = await inlined({ allowRules: [/unused-thing/] });
    expect(css).toMatch(/:root\[data-theme=["']?dark["']?\]/);
    expect(css).toContain('.unused-thing');
  });

  it('keeps rules that match an allowRulePatterns string', async () => {
    const css = await inlined({ allowRulePatterns: ['^\\.unused-'] });
    expect(css).toContain('.unused-thing');
  });

  it('throws with the entry when an allowRulePatterns string is not a pattern', async () => {
    await expect(generateCriticalCSS(dir, { allowRulePatterns: ['('] })).rejects.toThrow(
      'allowRulePatterns entry: (',
    );
  });

  it('builds and keeps the dark rules when allowRules is undefined', async () => {
    const css = await inlined({ allowRules: undefined });
    expect(css).toMatch(/:root\[data-theme=["']?dark["']?\]/);
  });

  it('passes other options on to Beasties', async () => {
    await generateCriticalCSS(dir, { preload: 'media' });
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    expect(html).toContain('media="print"');
  });

  it('leaves out unused rules that do not match data-theme', async () => {
    const css = await inlined();
    expect(css).not.toContain('.unused-thing');
    expect(css).not.toContain('data-other');
  });
});
