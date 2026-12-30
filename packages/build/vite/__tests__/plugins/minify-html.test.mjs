import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDocument, DomUtils } from 'htmlparser2';
import { logger } from '@eleventy-plugin-themer/core/logger';

import { minifyHTML } from '../../plugins/minify-html.mjs';
import { runOptimizations } from '../../utils/plugin-orchestrator.mjs';
import { readPage } from '../helpers/read-page.mjs';

vi.mock('@eleventy-plugin-themer/core/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const EVIL = '/a" onclick="x';
const IMG = '&lt;img src=x onerror=run()&gt;';
// An escaped end tag in code, which `terser` would write out in full
const NOSCRIPTS = [
  `<p onclick="a='&lt;/noscript&gt;${IMG}'">x</p>`,
  `<p ONCLICK="a='\\x3c/noscript>\\x3cimg src=x onerror=run()>'">x</p>`,
  `<script>a = "\\x3c/noscript>\\x3cimg src=x onerror=run()>"</script>`,
  `<b><img src=x onload="a='&lt;/noscript&gt;${IMG}'"></b>`,
].map((code) => `<noscript>${code}</noscript>`);
const DROPPED = [
  '</>',
  '<?x?>',
  '<?>',
  '<?php echo 1 ?>',
  '<?xml version="1.0"?>',
  '<!x>',
  '<!>',
  '<![if !IE]>',
];

let dir;

beforeEach(() => {
  vi.clearAllMocks();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minify-html-'));
});

afterEach(() => {
  vi.restoreAllMocks();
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
    expect(out).toMatch(/<p>&amp;amp; &amp;copy; a(\u00a0|&nbsp;){2}b<\/p>/);
    expect(out).toContain('<p><b>a</b> <i>b</i></p>');
    expect(out).toContain('<pre>\n\n  x\n  y</pre><textarea>\n\nz</textarea>');
  });

  it('minifies inline JavaScript and keeps inline CSS and the page tags', async () => {
    const css = '<style>p { color : red; }</style>';
    const out = await minifyPage(
      page('<p  title="x">a   b</p><!-- note --><script>var n = 1 + 1;</script>', css),
    );
    expect(out).toBe(page('<p title=x>a b</p><script>var n=2;</script>', css));
  });

  it.each([
    ['<p>a   b</p>', '<p>a b</p>'],
    ['google-site-verification: abc.html', 'google-site-verification: abc.html'],
    ['<tr><td>a   b</td></tr>', '<tr><td>a b</td></tr>'],
    ['<body class="x"><p>y</p></body>', '<body class=x><p>y</p></body>'],
  ])('adds no page tags to the part of a page %j', async (source, expected) => {
    expect(await minifyPage(source)).toBe(expected);
  });

  it.each([
    '<a>a</a\n  ><span>b</span\n><i>c</i ></p x=1>',
    '<b>a</b ><svg><title/><path d="M0 0"/><path/></svg\t><style>i{}</style\r\n><u>b</u>',
    '<b>a</b ><script>x = "</b ><i>"</script ><title>a</b ><i></title >',
  ])('reads the tag after a spaced end tag in %j', async (body) => {
    for (const source of [page(body), `${body}</div\n>`]) {
      const { elements, text } = readPage(source);
      expect(readPage(await minifyPage(source))).toMatchObject({ elements, text });
    }
  });

  it.each(['', '  \n '])('leaves the empty page %j alone', async (source) => {
    expect(await minifyPage(source)).toBe(source);
  });

  it.each([
    ['cut off inside a tag', '<p>hi</p><a href="/x'],
    ['cut off after a space in a tag', '<p>hi</p><i '],
    ['cut off before a tag name', '<p>hi</p></'],
    ['cut off at the start of a comment', '<p>hi</p><!-'],
    ['cut off inside a comment', '<p>hi</p><!-- abc'],
    ['cut off inside a script', '<p>hi</p><script>save()'],
    ['cut off inside a style', '<p>hi</p><style>a{color:red'],
    ['cut off inside a script in an svg', '<svg><script>save()'],
    ['cut off inside a style in a math', '<math><STYLE>a{color:red'],
    ['nested too deep', '<div>'.repeat(20000)],
  ])('fails on a page %s and leaves it as it was', async (_what, tail) => {
    const source = `<!doctype html><html><body>${tail}`;
    await expect(minifyPage(source)).rejects.toThrow('HTML Minification failed for 1 file(s)');
    expect(read('index.html')).toBe(source);
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Check if HTML is valid'));
  });

  it.each([
    ...DROPPED.flatMap((markup) => [
      `<p>a</p>${markup}<p>b</p>`,
      `<p><${markup}img src=x onerror=run()></p>`,
      `<svg><${markup}img src=x onerror=run()></svg>`,
    ]),
    '</><p>x</p>',
    '<p><</b>img src=x onerror=run()></p>',
    '<</b>img src=x onerror=run()>',
    '<svg><</b>img src=x onerror=run()></svg>',
    '<svg><style><</b>img src=x onerror=run()></style></svg>',
  ])('fails on dropped markup in %j and leaves the page as it was', async (body) => {
    for (const source of [page(body), body]) {
      await expect(minifyPage(source)).rejects.toThrow('HTML Minification failed for 1 file(s)');
      expect(read('index.html')).toBe(source);
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Check if HTML is valid'));
    }
  });

  it.each([
    ['<p>a</b>b</p>', '<p>ab</p>'],
    ['<p>a < b</p>', '<p>a < b</p>'],
    ...DROPPED.flatMap((markup) => [
      `<script>a="${markup}";</script>`,
      `<!--! ${markup} -->`,
      `<p title='a ${markup}'>x</p>`,
      `<textarea><${markup}img></textarea>`,
      `<svg><title>x</title></svg><iframe><${markup}img></iframe>`,
    ]).map((body) => [body, body]),
  ])('passes %j', async (body, expected) => {
    const out = await minifyPage(page(body));
    const { elements, text } = readPage(page(expected));
    expect(readPage(out)).toMatchObject({ elements, text });
    expect(await minifyPage(`<!doctype html><title><${DROPPED[1]}img></title>${body}`)).toContain(
      `<title><${DROPPED[1]}img></title>`,
    );
  });

  it.each(['<p>a < b', '<ul><li>a<li>b', '<svg><style>a{}</style><path d="M0 0">', '<i>x</i>\n'])(
    'reads %j as a whole page',
    async (body) => {
      expect(await minifyPage(`<!doctype html><body>${body}`)).toContain('</body>');
    },
  );

  it('fails when the minifier gives back nothing, and leaves the page as it was', async () => {
    await expect(minifyPage('<!-- only a comment -->')).rejects.toThrow('HTML Minification');
    expect(read('index.html')).toBe('<!-- only a comment -->');
  });

  it('fails when the minifier throws, and leaves the page as it was', async () => {
    const source = page('<script>a  = 1</script>');
    await expect(minifyPage(source, { minifyJS: { madeUp: 1 } })).rejects.toThrow('failed');
    expect(read('index.html')).toBe(source);
  });

  it('reads no config file of htmlnano', async () => {
    write('.htmlnanorc', '{ "removeEmptyElements": true }');
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    expect(await minifyPage(page('<p></p>'))).toBe(page('<p></p>'));
  });

  it('keeps a javascript: link as written', async () => {
    const link = `<a href="javascript:void(document.title='new')">x</a>`;
    expect(await minifyPage(page(link))).toContain(link);
  });

  it('keeps a page with the old ignore marker as written, and says so', async () => {
    const source = page('<!-- htmlmin:ignore --><p>a   b</p><!-- htmlmin:ignore -->');
    expect(await minifyPage(source)).toBe(source);
    expect(warnings()).toEqual([expect.stringMatching(/index\.html .*htmlmin:ignore/)]);
  });
});

describe('minifyHTML on escaped text', () => {
  const JS = '"\\x3cimg src=x onerror=run()>"';
  const attr = (html) => html.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

  const CODE = '<script>var n = 1 + 1;</script><script type="application/json">{ "a": 1 }</script>';

  it.each([
    `<svg><script>a = ${JS}</script></svg>`,
    `<math><script>a = ${JS}</script></math>`,
    '<svg><script>x = a &lt; b</script></svg>',
    '<svg><script type="application/json">{ "a": "\\u0026lt;b" }</script></svg>',
    ...NOSCRIPTS,
  ])('keeps all code on a page with %j as written and minifies the rest', async (body) => {
    for (const options of [{}, { minifyJs: { compress: true }, minifyJson: true }]) {
      const out = await minifyPage(page(`${body}${CODE}<p>a   b</p>`), options);
      const unquoted = (html) => html.replace(/ type="?[^ >"]+"?/g, '');
      expect(unquoted(out)).toBe(unquoted(page(`${body}${CODE}<p>a b</p>`)));
    }
  });

  it('minifies the code on a page where a noscript holds none', async () => {
    const out = await minifyPage(page(`<noscript><p title="on">x</p></noscript>${CODE}`));
    expect(out).toContain(
      '<script>var n=2;</script><script type=application/json>{"a":1}</script>',
    );
  });

  it.each([
    `<svg><style>&lt;/style&gt;${IMG}</style></svg>`,
    `<math><style>&lt;/style&gt;${IMG}</style></math>`,
    `<svg><xmp>&lt;/xmp&gt;${IMG}</xmp></svg>`,
    '<svg><style><![CDATA[</style><img src=x onerror=run()>]]></style></svg>',
    `<svg><script>a = ${JS}</script></svg>`,
    '<svg><script type="application/json">{ "a": "\\u0026lt;b" }</script></svg>',
    `<svg><desc><span></svg></span></desc><script>a = ${JS}</script>`,
    `<span><svg><desc></span></desc><script>a = ${JS}</script>`,
    '<svg><title/></svg><style>a{content:"\\3c/style>\\3cimg src=x onerror=run()>"}</style>',
    '<select><style>a{content:"\\3c/select>\\3cimg src=x onerror=run()>"}</style></select>',
    `<select><option title="${IMG}">${IMG}</option></select>`,
    `<noscript><p title="&lt;/noscript&gt;${IMG}">x</p></noscript>`,
    ...NOSCRIPTS,
    ...NOSCRIPTS.map((noscript) => `<script type="text/template">${noscript}</script>`),
    `<!--[if IE]><p title="--&gt;${IMG}">x</p><![endif]-->`,
    `<template><p title="&lt;/template&gt;${IMG}">${IMG}</p></template>`,
    `<script type="text/x-template"><p title="&lt;/script&gt;${IMG}">${IMG}</p></script>`,
    `<script type="text/x-template"><svg><style>&lt;/style&gt;${IMG}</style></svg></script>`,
    `<iframe srcdoc="${attr(`<svg><style>&lt;/style&gt;${IMG}</style></svg><p>${IMG}</p>`)}"></iframe>`,
    '<script>a = "\\x3c!--\\x3cscript>"</script>',
    '<script>a = "<" + "!--<script>"</script>',
  ])('keeps the text in %j as text', async (body) => {
    for (const source of [page(`${body}<p>after</p>`), `${body}<p>after</p>`]) {
      const out = await minifyPage(source);
      for (const isPart of [true, false]) {
        for (const scriptingEnabled of [true, false]) {
          const { elements, text } = readPage(source, { isPart, scriptingEnabled });
          expect(readPage(out, { isPart, scriptingEnabled })).toMatchObject({ elements, text });
        }
      }
    }
  });
});

describe('minifyHTML on templates', () => {
  const CLASS = 'class="{{#if a}} big {{else}} small {{/if}}"';

  it.each([
    '<a title="{{name}}" href="{{url}}">x</a>',
    `<p ${CLASS}>x</p>`,
    '<div {{#if on}}class="on"{{/if}}>x</div>',
    '<p>{{n}} items</p> <span> for </span> {{who}}',
    '<a>x</a ><b>y</b>',
    '<div>',
    ...NOSCRIPTS.filter((noscript) => !noscript.includes('</script>')),
  ])('keeps the script template %j as written', async (template) => {
    for (const type of ['template', 'x-template', 'x-handlebars-template', 'html']) {
      const source = page(`<script type="text/${type}">\n  ${template}\n</script>`);
      expect(await minifyPage(source)).toContain(`text/${type}>\n  ${template}\n</script>`);
    }
  });

  it.each(['<p class="b a b">x</p>', `<p ${CLASS}>x</p>`, '<button type={{kind}}>x</button>'])(
    'keeps the attribute in %j as written',
    async (html) => {
      const body = `${html}<template>${html}</template>`;
      expect(await minifyPage(page(body))).toBe(page(body));
    },
  );
});

describe('minifyHTML options', () => {
  const SOURCE = `<!DOCTYPE html>${page(
    '<!-- note --><p title="t" class="b a b" id="">x\n   <span> y </span></p>' +
      '<form method="GET"><input disabled="disabled"></form>',
    '<meta name="viewport" content="width=1, height=1"><script>var n = 1 + 1;</script>',
  ).slice('<!doctype html>'.length)}`;

  it.each([
    [{ minifyJS: false }, 'var n = 1 + 1;'],
    [{ minifyJS: { compress: false } }, 'var n=1+1;'],
    [{ collapseWhitespace: false }, 'x\n   <span> y </span>'],
    [{ removeComments: false }, '<!-- note -->'],
    [{ removeEmptyAttributes: false }, ' id'],
    [{ collapseBooleanAttributes: false }, 'disabled=disabled'],
    [{ removeAttributeQuotes: false }, 'title="t"'],
    [{ removeOptionalTags: true }, '<!doctype html><title>t</title>'],
    [{ removeRedundantAttributes: true }, '<form>'],
    [{ sortAttributes: true }, '<p class="b a b" title=t>'],
    [{ sortClassName: true }, 'class="a b'],
    [{ sortAttributesWithLists: 'alphabetical' }, 'class="a b'],
    [{ deduplicateAttributeValues: true }, 'class="b a"'],
    [{ normalizeAttributeValues: true }, 'method=get'],
    [{ minifyAttributes: true }, '"width=1,height=1"'],
    [{ useShortDoctype: false }, '<!DOCTYPE html>'],
    [{ minifyJs: false, minifyJS: true }, 'var n = 1 + 1;'],
    [{ minifyJS: true, minifyJs: false }, 'var n = 1 + 1;'],
  ])('keeps %o working', async (options, expected) => {
    expect(await minifyPage(SOURCE)).not.toContain(expected);
    expect(await minifyPage(SOURCE, options)).toContain(expected);
    expect(warnings()).toEqual([]);
  });

  it.each([
    '<!--#include virtual="/x.html" -->',
    '<!-- # text -->',
    '<!--\n# text -->',
    '<!--! text -->',
    '<!--[if IE]><b>x</b><![endif]-->',
    '<!-- noindex -->',
    '<!-- /sse -->',
    '<!-- more text -->',
  ])('keeps the comment %j unless told to drop all', async (comment) => {
    const source = page(`<p>a ${comment} b</p><!-- a # b -->`);
    for (const options of [{}, { removeComments: true }, { removeComments: 'safe' }]) {
      expect(await minifyPage(source, options)).toBe(page(`<p>a ${comment} b</p>`));
      expect(await minifyPage(comment, options)).toBe(comment);
    }
    expect(await minifyPage(source, { removeComments: 'all' })).not.toContain('<!--');
  });

  it('gives the default page for old settings that match the defaults', async () => {
    const plain = await minifyPage(SOURCE);
    const options = { conservativeCollapse: true, minifyCSS: false, sortAttributes: undefined };
    for (const name of ['collapseWhitespace', 'minifyJS', 'removeComments', 'useShortDoctype']) {
      options[name] = true;
    }
    expect(await minifyPage(SOURCE, options)).toBe(plain);
    expect(warnings()).toEqual([]);
  });

  it('warns once per build about each option it does not support', async () => {
    write('a.html', page('<p>a</p>'));
    write('b.html', page('<p>b</p>'));
    const template = '<script type=text/template><p title="{{ a }}"></script>';
    write('c.html', template);
    const names =
      'minifyCSS minifyCss minifyURLs minifySvg minifyHtmlTemplate preset madeUp constructor';
    await minifyHTML(dir, Object.fromEntries(names.split(' ').map((name) => [name, true])));
    expect(read('c.html')).toBe(template);
    expect(warnings()).toEqual(
      names
        .split(' ')
        .map(
          (name) => `⚠️  HTML Minification: option "${name}" is not supported, so it is ignored.`,
        ),
    );
  });

  it.each([
    ['minifyJS', (code) => code],
    ['removeEmptyAttributes', () => false],
    ['conservativeCollapse', false],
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
  const pick = (list) => {
    state = (state * 48271) % 2147483647;
    return list[state % list.length];
  };
  const many = (max, make) =>
    Array.from({ length: pick(Array.from({ length: max }, (_, i) => i + 1)) }, make);
  return { pick, many };
}

const WORDS = ['a', 'b', '&amp;amp;', '&amp;copy;', '&nbsp;', '&lt;b&gt;', '&quot;', "'", 'é', IMG];
const GAPS = ['', ' ', '  ', '\n', '\n\n  '];
const SCRIPTS = [
  'out.push("</scr" + "ipt>");',
  'out.push("<!--" + "<scr" + "ipt>");',
  'var total = 1 + 2; out.push(total);',
  'function twice(value) { return value * 2 } out.push(twice(4), "&amp;", "a  \\x3cb>")',
];

function wellFormedBody({ pick, many }) {
  const inline = () =>
    many(4, () => {
      const word = pick(GAPS) + pick(WORDS) + pick(GAPS);
      const tag = pick(['', 'b', 'span', 'a', 'em']);
      return tag
        ? `<${tag} title="${pick(WORDS)}">${word}</${tag}${pick(['', '\n'])}>${pick(GAPS)}`
        : word;
    }).join('');
  return many(5, () =>
    pick([
      () => `<p>${inline()}</p>`,
      () => `<div>${pick(GAPS)}<p>${inline()}</p>${pick(GAPS)}</div>`,
      () => `<pre>${pick(GAPS)}${inline()}</pre>`,
      () => `<textarea>${pick(GAPS)}${pick(WORDS)}${pick(GAPS)}</textarea>`,
      () => `<script>${pick(SCRIPTS)}</script>`,
      () => `<p>x<svg><title>${pick(WORDS)}</title><path d="M0 0"/></svg></p>`,
      () => '<!-- note --><br>',
      () => `<noscript><img src="x" title="${pick(WORDS)}"></noscript>`,
    ])(),
  ).join(pick(GAPS));
}

const run = (scripts) => {
  const out = [];
  for (const script of scripts) vm.runInNewContext(script, { out });
  return out;
};

describe('minifyHTML on generated pages', () => {
  it('leaves the elements, text and scripts of a well-formed page the same', async () => {
    const source = random(151);
    const pages = Array.from({ length: 300 }, (_, i) => {
      const body = wellFormedBody(source);
      return [`${i}.html`, source.pick([true, false]) ? page(body) : body];
    });
    for (const [name, html] of pages) write(name, html);

    await minifyHTML(dir);

    for (const [name, html] of pages) {
      const [before, after] = [html, read(name)].map((code) => readPage(code));
      expect(after.elements, html).toEqual(before.elements);
      expect(after.text, html).toBe(before.text);
      expect(run(after.scripts), html).toEqual(run(before.scripts));
    }
  });

  it('gains no live tag, and never writes a page back empty', async () => {
    const source = random(2026);
    const tags = 'svg math desc title mi foreignObject p span td select template noscript';
    const pieces = [
      ...tags.split(' ').flatMap((tag) => [`<${tag}>`, `</${tag}>`]),
      ...[...WORDS, ...GAPS, IMG, `<p title="${IMG}">`, '<', '</', '<!--', '-->', '"', '<br'],
      ...['"\\x3c', '"\\u003c'].map((lt) => `<script>a = ${lt}img src=x onerror=run()>"</script>`),
      `<script type="text/x-template"><p title="${IMG}">${IMG}</p></script>`,
      `<style>${IMG}</style>`,
      ...['</a\n>', '</b x=1>', `</p title="${IMG}">`],
      ...[...NOSCRIPTS, '</>', '<?x?>', '<!x>', '</b>', 'img src=x onerror=run()>'],
    ];
    const pages = Array.from({ length: 1000 }, (_, i) => [
      `${i}.html`,
      source.many(8, () => source.pick(pieces)).join(''),
    ]);
    for (const [name, html] of pages) write(name, html);

    await minifyHTML(dir).catch((error) => {
      expect(error.message).toContain('HTML Minification failed');
    });

    const liveTags = (html) =>
      [true, false].map(
        (scriptingEnabled) =>
          readPage(html, { scriptingEnabled }).elements.filter((item) => item.includes('onerror'))
            .length,
      );
    expect(pages.filter(([name, html]) => read(name) !== html).length).toBeGreaterThan(300);
    for (const [name, html] of pages) {
      expect(liveTags(read(name)), html).toEqual(liveTags(html));
      expect(read(name).trim() === '', html).toBe(html.trim() === '');
    }
  });
});
