import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDocument, DomUtils } from 'htmlparser2';
import { logger } from '@eleventy-plugin-themer/core/logger';

import { minifyHTML } from '../../plugins/minify-html.mjs';
import { runOptimizations } from '../../utils/plugin-orchestrator.mjs';

vi.mock('@eleventy-plugin-themer/core/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const EVIL = '/a" onclick="x';
const ESCAPED_IMG = '&lt;img src=x onerror=run()&gt;';

let dir;

beforeEach(() => {
  vi.clearAllMocks();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minify-html-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const write = (name, html) => fs.writeFileSync(path.join(dir, name), html);
const read = (name) => fs.readFileSync(path.join(dir, name), 'utf-8');
const warnings = () => logger.warn.mock.calls.map(([message]) => message);

async function minifyPage(html, options) {
  write('index.html', html);
  await minifyHTML(dir, options);
  return read('index.html');
}

const page = (body, head = '') =>
  `<!doctype html><html><head><title>t</title>${head}</head><body>${body}</body></html>`;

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

  it('keeps entities, blank first lines and the spaces between inline tags', async () => {
    const out = await minifyPage(
      page(
        '<p>&amp;amp; &amp;copy; a&nbsp;&nbsp;b</p><p><b>a</b> <i>b</i></p>' +
          '<pre>\n\n  x\n  y</pre><textarea>\n\nz</textarea>',
      ),
    );
    expect(out).toContain('<p>&amp;amp; &amp;copy; a\u00a0\u00a0b</p>');
    expect(out).toContain('<p><b>a</b> <i>b</i></p>');
    expect(out).toContain('<pre>\n\n  x\n  y</pre><textarea>\n\nz</textarea>');
  });

  it('keeps <html>, <head> and <body>', async () => {
    const out = await minifyPage(page('<p>x</p>'));
    expect(out).toBe(
      '<!doctype html><html><head><title>t</title></head><body><p>x</p></body></html>',
    );
  });

  it('keeps the page tags of a page that starts with a byte order mark', async () => {
    expect(await minifyPage(`\uFEFF${page('<p>x</p>')}`)).toBe(page('<p>x</p>'));
    const kept = `\uFEFF${page('<!-- htmlmin:ignore --><p>x</p>')}`;
    expect(await minifyPage(kept)).toBe(kept);
  });

  it('keeps JSON data as written', async () => {
    const json = '<script type="application/json">{"z": 1, "a": 2}</script>';
    expect(await minifyPage(page(json))).toContain('{"z": 1, "a": 2}');
  });

  it('keeps empty style and script elements', async () => {
    const out = await minifyPage(page('<style></style><script></script>'));
    expect(out).toContain('<style></style><script></script>');
  });

  it.each(['dialog', 'font', 'ruby', 'slot'])('keeps the spaces around <%s>', async (tag) => {
    const out = await minifyPage(page(`<div>x <${tag}>y</${tag}> z</div>`));
    expect(out).toContain(`x <${tag}>y</${tag}> z`);
  });

  it('does not join style elements that sit side by side', async () => {
    const styles = '<style>p{color:red</style><style>b{color:red}</style>';
    const out = await minifyPage(page('<p>x</p>', styles));
    expect(out.match(/<style>/g)).toHaveLength(2);
  });

  it('keeps a <noscript> image in the head', async () => {
    const out = await minifyPage(page('<p>x</p>', '<noscript><img src="/p.gif"></noscript>'));
    expect(out).toContain('<noscript><img src="/p.gif"></noscript></head>');
    expect(warnings()).toEqual([]);
  });

  it.each([
    ['<p>a</p>\n<p>b</p>', '<p>a</p><p>b</p>'],
    ['<tr>\n  <td>a</td>\n</tr>', '<tr><td>a</td></tr>'],
    ['google-site-verification: abc.html', 'google-site-verification: abc.html'],
    ['<!-- c --><p>a</p><script>x="<html>"</script>', '<p>a</p><script>x="<html>"</script>'],
    [
      '<head><title>t</title></head><body class="x"><p>y</p></body>',
      '<head><title>t</title></head><body class=x><p>y</p></body>',
    ],
    ['<body class="x"><p>y</p></body>', '<body class=x><p>y</p></body>'],
    ['<head><title>t</title></head>', '<head><title>t</title></head>'],
  ])('adds no page tags to the part of a page %j', async (source, expected) => {
    expect(await minifyPage(source)).toBe(expected);
    expect(warnings()).toEqual([]);
  });

  it('reads a part of a page with many leading comments without stalling', async () => {
    expect(await minifyPage(`${'<!-- c -->'.repeat(40)}<p>a</p>`)).toBe('<p>a</p>');
  });

  it.each(['', '  \n '])('leaves the empty page %j alone', async (source) => {
    expect(await minifyPage(source)).toBe(source);
  });

  it.each([
    ['inside a tag', '<p>hi</p><a href="/x'],
    ['before a tag name', '<p>hi</p></'],
    ['at the start of a comment', '<p>hi</p><!-'],
    ['inside a comment', '<p>hi</p><!-- abc'],
    ['inside a script', '<p>hi</p><script>save()'],
    ['inside a style', '<p>hi</p><style>a{color:red'],
    ['inside a script in an svg', '<svg><script>save()'],
    ['inside a style in a math', '<math><style>a{color:red'],
  ])('fails on a page cut off %s and leaves it as it was', async (_where, tail) => {
    const source = `<!doctype html><html><body>${tail}`;
    await expect(minifyPage(source)).rejects.toThrow('HTML Minification failed for 1 file(s)');
    expect(read('index.html')).toBe(source);
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Check if HTML is valid'));
  });

  it('fails when the minifier gives back nothing for a page', async () => {
    await expect(minifyPage('<!-- only a comment -->')).rejects.toThrow('HTML Minification');
    expect(read('index.html')).toBe('<!-- only a comment -->');
  });

  it('fails when the minifier throws, and leaves the page as it was', async () => {
    const source = page('<p>x</p>');
    await expect(minifyPage(source, { quotes: 'yes' })).rejects.toThrow('HTML Minification');
    expect(read('index.html')).toBe(source);
  });

  it('warns once about a fault it gets past, and still minifies the page', async () => {
    const out = await minifyPage(page('<a href="/x"">y</a>\n\n<p>z</p>'));
    expect(out).toContain('<p>z</p></body>');
    expect(out).not.toContain('\n');
    expect(warnings()).toEqual([
      expect.stringMatching(/index\.html: .*Unexpected character in attribute name/),
    ]);
  });

  it('gives no warning for a missing doctype', async () => {
    await minifyPage('<html><head></head><body><p>y</p></body></html>');
    expect(warnings()).toEqual([]);
  });

  it.each([
    ['<style>a::after{content:"<\\/style><p>"}</style>', 'content:"<\\/style><p>"'],
    ['<style>a::after{content:"\\3C /style>"}</style>', 'content:"\\3C /style>"'],
    [
      '<script>window.a = "<!--" + "<scr" + "ipt>";</script>',
      'window.a = "<!--" + "<scr" + "ipt>";',
    ],
    [
      '<script>window.a = "\\u003c!--\\u003cscript>";</script>',
      'window.a = "\\u003c!--\\u003cscript>";',
    ],
    ['<script>window.a = "\\x3c!--\\x3cscript>";</script>', 'window.a = "\\x3c!--\\x3cscript>";'],
    ['<script>window.a = "<!" + "--<script>";</script>', 'window.a = "<!" + "--<script>";'],
  ])('does not rewrite the code in %j into a closing tag', async (body, kept) => {
    const out = await minifyPage(page(`${body}<p>after</p>`));
    expect(out).toContain(kept);
    expect(out).toContain('<p>after</p></body>');
  });

  it.each([
    "javascript:void(document.title='new')",
    'javascript:String(1);void 0',
    "java&#115;cript:void(input.value='')",
  ])('keeps the script of the link %j as written', async (href) => {
    const out = await minifyPage(page(`<a href="${href}">x</a>\n\n<p>after</p>`));
    const [a] = DomUtils.getElementsByTagName('a', parseDocument(out));
    expect(a.attribs.href).toBe(href.replace('&#115;', 's'));
    expect(out).toContain('</a><p>after</p>');
    expect(warnings()).toEqual([]);
  });

  it('keeps a conditional comment as written and minifies the rest', async () => {
    const comment = `<!--[if IE]><p title="--&gt;${ESCAPED_IMG}">x</p><![endif]-->`;
    const out = await minifyPage(page(`${comment}\n\n<p>after</p>`));
    expect(out).toContain(`${comment}<p>after</p>`);
    expect(warnings()).toEqual([]);
  });

  it.each([
    '<svg><style>.a > .b { fill: red }</style></svg>',
    '<svg><script>a = "\\x3cimg src=x onerror=run()>"</script></svg>',
  ])('keeps the code in %j as written and minifies the rest', async (svg) => {
    const out = await minifyPage(page(`${svg}\n\n<p>after</p>`));
    expect(out).toContain(`${svg}<p>after</p>`);
    expect(warnings()).toEqual([]);
  });

  it('keeps a page with the old ignore marker as written, and says so', async () => {
    const marker = '<!-- htmlmin:ignore -->';
    const source = page(`${marker}<p>a   b</p>${marker}`);
    expect(await minifyPage(source)).toBe(source);
    expect(warnings()).toEqual([expect.stringMatching(/index\.html: .*htmlmin:ignore/)]);
  });

  const CSS_ESCAPES = '<style>a{content:"\\3c/style>\\3cimg src=x onerror=run()>"}</style>';

  it.each([
    [`<svg><style>&lt;/style&gt;${ESCAPED_IMG}</style></svg>`],
    [`<math><style>&lt;/style&gt;${ESCAPED_IMG}</style></math>`],
    [`<svg><xmp>&lt;/xmp&gt;${ESCAPED_IMG}</xmp></svg>`],
    [`<svg><style><![CDATA[</style><img src=x onerror=run()>]]></style></svg>`],
    ['<svg><script>a="&amp;quot;;run()//"</script></svg>'],
    [`<select><svg><style>&lt;/style&gt;${ESCAPED_IMG}</style></svg></select>`],
    [
      `<iframe srcdoc="<svg><style>${`&lt;/style&gt;${ESCAPED_IMG}`.replaceAll('&', '&amp;')}</style></svg>"></iframe>`,
    ],
    [`<svg><title/></svg>${CSS_ESCAPES}`],
    [`<iframe><title></iframe>${CSS_ESCAPES}`],
    ['<svg><title/></svg><script>a = "\\x3c!--\\x3cscript>"</script>'],
    ['<script>a = "<" + "!--<script>"</script>'],
    [
      `<!--[if IE]><p title="--&gt;${ESCAPED_IMG}">x</p><![endif]-->`,
      { minifyConditionalComments: true },
    ],
    [
      `<script type="text/x-template"><p title="&lt;/script&gt;${ESCAPED_IMG}">x</p></script>`,
      { minifyAdditionalScriptsContent: [['text/x-template', 'html']] },
    ],
    [
      `<noscript><p title="&lt;/noscript&gt;${ESCAPED_IMG}">x</p></noscript>`,
      { scriptingEnabled: false },
    ],
  ])('keeps a page as written where minifying changes how %j reads', async (body, options) => {
    for (const source of [page(`${body}\n\n<p>after</p>`), `${body}\n\n<p>after</p>`, page(body)]) {
      logger.warn.mockClear();
      expect(await minifyPage(source, options)).toBe(source);
      expect(warnings()).toEqual([expect.stringMatching(/index\.html: .*kept as written/)]);
    }
  });
});

describe('minifyHTML options', () => {
  const SOURCE = page(
    '<!-- note -->\n<p class="b a" title="t">x\n   <span> y </span></p>\n<form></form>',
    '<style>a { color: red; }</style><script type="text/javascript">var n = 1 + 1;</script>',
  );

  it.each([
    [{ minifyJS: false }, 'var n = 1 + 1;'],
    [{ minifyCSS: false }, 'a { color: red; }'],
    [{ collapseWhitespace: false }, '<p class="a b" title=t>x\n   <span> y </span></p>'],
    [{ conservativeCollapse: true }, '<span> y </span>'],
    [{ removeOptionalTags: true }, '<!doctype html><title>t</title>'],
    [{ removeAttributeQuotes: false }, 'title="t"'],
    [{ removeComments: false }, '<!-- note -->'],
    [{ removeRedundantAttributes: false }, 'type=text/javascript'],
    [{ sortClassName: false }, 'class="b a"'],
    [{ ignoreCustomComments: [/^\s*note/] }, '<!-- note -->'],
  ])('keeps the old option %o working', async (options, expected) => {
    expect(await minifyPage(SOURCE)).not.toContain(expected);
    expect(await minifyPage(SOURCE, options)).toContain(expected);
    expect(warnings()).toEqual([]);
  });

  it('keeps conditional comments when the site lists comments to keep', async () => {
    const out = await minifyPage(page('<!--[if IE]><p>ie</p><![endif]-->'), {
      ignoreCustomComments: [/^x/],
    });
    expect(out).toContain('<!--[if IE]><p>ie</p><![endif]-->');
  });

  it('shortens the doctype for useShortDoctype', async () => {
    const source =
      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN"><html><body>x</body></html>';
    const out = await minifyPage(source, { useShortDoctype: true });
    expect(out.startsWith('<!doctype html><html>')).toBe(true);
  });

  it('lets the new name win over the old one', async () => {
    const out = await minifyPage(SOURCE, {
      minifyJs: false,
      minifyJS: true,
      collapseWhitespace: true,
      collapseWhitespaces: 'none',
    });
    expect(out).toContain('var n = 1 + 1;');
    expect(out).toContain('</p>\n<form');
  });

  it('warns once per build about each option it does not support', async () => {
    write('a.html', page('<p>a</p>'));
    write('b.html', page('<p>b</p>'));
    await minifyHTML(dir, {
      removeEmptyElements: true,
      minifyURLs: true,
      madeUp: 1,
      mergeMetadataElements: true,
    });
    expect(warnings()).toEqual(
      ['removeEmptyElements', 'minifyURLs', 'madeUp', 'mergeMetadataElements'].map(
        (name) => `⚠️  HTML Minification: option "${name}" is not supported, so it is ignored.`,
      ),
    );
  });

  it.each([
    ['minifyJS', { compress: false }],
    ['minifyCSS', { level: 2 }],
    ['minifyJS', (code) => code],
    ['removeComments', 'yes'],
    ['ignoreCustomComments', [/note/i]],
    ['ignoreCustomComments', [/(?=note)/]],
    ['preserveComments', [/note/]],
    ['minifyJs', { minifier: { filter: () => true } }],
  ])('warns that the value of %s cannot carry over and uses the default', async (name, value) => {
    const plain = await minifyPage(SOURCE);
    expect(await minifyPage(SOURCE, { [name]: value })).toBe(plain);
    expect(warnings()).toEqual([
      `⚠️  HTML Minification: option "${name}" has a value that can't carry over, so the default applies.`,
    ]);
  });

  it('gives no option warning for the folders runOptimizations adds', async () => {
    write('index.html', page('<p>x</p>'));
    await runOptimizations({ minifyHTML: true }, { temp: '.11ty-vite', output: dir });
    expect(warnings()).toEqual([]);
  });
});

// Pages built from a fixed seed, as the repo has no property test library
function random(seed) {
  let state = seed;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state;
  };
  const pick = (list) => list[next() % list.length];
  const many = (max, make) => Array.from({ length: 1 + (next() % max) }, make);
  return { next, pick, many };
}

const WORDS = ['a', 'b', '&amp;amp;', '&amp;copy;', '&nbsp;', '&lt;b&gt;', '&quot;', "'", 'é'];
const GAPS = ['', ' ', '  ', '\n', '\n\n  '];
const INLINE = ['b', 'i', 'span', 'code', 'a', 'em'];
const SCRIPTS = [
  'out.push("</scr" + "ipt>");',
  'out.push("<!--" + "<scr" + "ipt>");',
  '<!--\nout.push(1);\n//-->',
  'var total = 1 + 2; out.push(total);',
  '(function () { var longName = "x  y"; out.push(longName) })();',
  'function twice(value) { return value * 2 } out.push(twice(4), "&amp;")',
];
const STYLES = [
  'a::after { content: "<\\/style><p>" }',
  'a::after { content: "\\3C /style>" }',
  'p { margin: 0 0 0 0 }',
];

function inlineRun({ pick, many }, depth = 0) {
  return many(4, () => {
    const word = pick(WORDS);
    if (depth > 1 || pick([true, false])) return pick(GAPS) + word + pick(GAPS);
    const tag = pick(INLINE);
    return `<${tag} title="${pick(WORDS)}">${pick(GAPS)}${word}</${tag}>${pick(GAPS)}`;
  }).join('');
}

function block(source) {
  const { pick } = source;
  return pick([
    () => `<p>${inlineRun(source)}</p>`,
    () => `<div>${pick(GAPS)}<p>${inlineRun(source)}</p>${pick(GAPS)}</div>`,
    () => `<pre>${pick(GAPS)}${inlineRun(source)}</pre>`,
    () => `<textarea>${pick(GAPS)}${pick(WORDS)}${pick(GAPS)}</textarea>`,
    () => `<script>${pick(SCRIPTS)}</script>`,
    () => `<style>${pick(STYLES)}</style>`,
    () => `<!-- ${pick(['note', 'more'])} -->`,
  ])();
}

// What a reader of the page gets: the elements, their text and what the scripts do
function reading(html) {
  const elements = DomUtils.findAll(() => true, parseDocument(html).children);
  const out = [];
  for (const { name, children } of elements) {
    if (name === 'script') vm.runInNewContext(DomUtils.textContent(children), { out });
  }

  const textOf = (element) => {
    const text = DomUtils.textContent(element);
    // A browser drops a line break that comes right after either of these two start tags
    if (element.name === 'pre' || element.name === 'textarea') {
      return element.children[0]?.data?.startsWith('\n') ? text.slice(1) : text;
    }
    return text.replace(/[ \t\n\r\f]+/g, ' ').trim();
  };

  return {
    scripts: out,
    elements: elements.map((element) => [
      element.name,
      element.attribs.title,
      ['p', 'pre', 'textarea', ...INLINE].includes(element.name) ? textOf(element) : '',
    ]),
  };
}

describe('minifyHTML on generated pages', () => {
  it('leaves each page reading as its source does', async () => {
    const source = random(151);
    const pages = Array.from({ length: 300 }, (_, i) => {
      const body = source.many(5, () => block(source)).join(source.pick(GAPS));
      return [`${i}.html`, source.pick([true, false]) ? page(body) : body];
    });
    // A part of a page that is only a comment fails the build, which the next test covers
    const withContent = pages.filter(([, html]) => html.replace(/<!--.*?-->/g, '').trim());
    for (const [name, html] of withContent) write(name, html);

    await minifyHTML(dir);

    for (const [name, html] of withContent) {
      expect(reading(read(name)), JSON.stringify(html)).toEqual(reading(html));
    }
  });

  it('never writes a page with content back empty', async () => {
    const source = random(2026);
    const pieces = [
      ...WORDS,
      ...GAPS,
      ...['<', '>', '</', '<!', '<!--', '-->', '"', '=', '/', '<p', '</p>', '<div>', '</div>'],
      ...['<html>', '<head>', '<body>', '</body>', '<!doctype html>', '<script>', '</script>'],
      ...['<style>', '<svg>', '<template>', '<title>', '<table>', '<td>', '<br'],
    ];
    const pages = Array.from({ length: 600 }, (_, i) => [
      `${i}.html`,
      source.many(8, () => source.pick(pieces)).join(''),
    ]);
    for (const [name, html] of pages) write(name, html);

    await minifyHTML(dir).catch((error) => {
      expect(error.message).toContain('HTML Minification failed');
    });

    for (const [name, html] of pages) {
      if (html.trim()) expect(read(name).trim(), JSON.stringify(html)).not.toBe('');
      else expect(read(name)).toBe(html);
    }
  });
});
