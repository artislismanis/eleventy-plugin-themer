/**
 * The examples in the package READMEs, built and resolved as written.
 * A quick start block names its file in a comment on its first line.
 */

import fs from 'fs';
import path from 'path';

import { Linter } from 'eslint';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resolveThemeMetadata, themeConfigSchema } from '@eleventy-plugin-themer/core';

import { buildFixture, fixtureRoot } from '../helpers/buildFixture.mjs';
import { ensureWorkspaceLinks, repoRoot } from '../helpers/linkFixture.mjs';
import { listDir, parsePage, readFile } from '../helpers/html.mjs';

const THEME = '@eleventy-plugin-themer/theme-base';
const READMES = ['packages/core', 'packages/build/vite', 'packages/themes/base'].map((dir) =>
  path.join(repoRoot, dir, 'README.md'),
);
const themeReadme = readFile(READMES[2]);

function codeBlocks(markdown) {
  return [...markdown.matchAll(/^(`{3,})(\w*)\n([\s\S]*?)^\1$/gm)].map(([, , lang, code]) => ({
    lang,
    code,
  }));
}

function section(heading) {
  return themeReadme.split(`\n## ${heading}\n`)[1].split('\n## ')[0];
}

const blockWith = (text) => codeBlocks(themeReadme).find((b) => b.code.includes(text)).code;

function quickStartFiles() {
  const files = {};
  for (const { code } of codeBlocks(section('Quick Start'))) {
    const name = code.match(/^(?:---\n)?(?:\/\/|#) (\S+\.(?:mjs|js|md))\n/)?.[1];
    if (name) files[name] = code;
  }
  return files;
}

async function buildProject(name, files) {
  const root = fixtureRoot(name);
  fs.rmSync(root, { recursive: true, force: true });
  for (const [file, code] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), code);
  }
  const { site } = await buildFixture(name, { env: { NODE_ENV: 'production' } });
  return site;
}

function builtCss(site) {
  const dir = path.join(site, 'assets', 'css');
  return listDir(dir)
    .map((f) => readFile(path.join(dir, f)))
    .join('');
}

const removeProject = (name) => fs.rmSync(fixtureRoot(name), { recursive: true, force: true });

describe('theme README quick start', () => {
  const name = 'readme-quick-start';
  let site;
  let page;

  beforeAll(async () => {
    site = await buildProject(name, quickStartFiles());
    page = parsePage(path.join(site, 'index.html'));
  });
  afterAll(() => removeProject(name));

  it('links a stylesheet and a script, and writes both', () => {
    const links = [
      ...page.querySelectorAll('link[rel="stylesheet"]').map((el) => el.getAttribute('href')),
      ...page.querySelectorAll('script[src]').map((el) => el.getAttribute('src')),
    ];
    expect(links.some((l) => l.endsWith('.css'))).toBe(true);
    expect(links.some((l) => l.endsWith('.js'))).toBe(true);
    for (const link of links) expect(fs.existsSync(path.join(site, link))).toBe(true);
  });

  it('highlights code and ships the Prism stylesheet', () => {
    expect(page.toString()).toContain('<span class="token keyword">');
    expect(builtCss(site)).toContain('.token.comment');
  });

  it('shows the site title, with nothing undefined', () => {
    expect(page.querySelector('title').text).toBe('My Blog');
    expect(page.querySelector('header').text).toContain('My Blog');
    expect(page.toString()).not.toContain('undefined');
  });

  it('installs every package the quick start imports', () => {
    const installed = section('Installation');
    const imported = Object.values(quickStartFiles())
      .flatMap((code) => [...code.matchAll(/^import .* from '(@[^']+)';$/gm)])
      .map((m) => m[1]);
    for (const pkg of [...imported, THEME, '@11ty/eleventy', 'sass-embedded']) {
      expect(installed).toMatch(new RegExp(`${pkg}(\\s|$)`));
    }
  });
});

describe('theme README examples', () => {
  const name = 'readme-examples';
  const themeConfig = codeBlocks(section('Theme Configuration'))[0].code;
  let site;

  beforeAll(async () => {
    site = await buildProject(name, {
      ...quickStartFiles(),
      'theme.config.mjs': themeConfig,
      'overrides/scripts/main.js': blockWith('defaultConfig }'),
      'overrides/layouts/custom.njk': blockWith('overrides/layouts/custom.njk'),
      'content/custom.njk': [
        '---\nlayout: custom.njk\n---',
        blockWith('{% hero '),
        blockWith('{% contentGrid '),
      ].join('\n'),
    });
  });
  afterAll(() => removeProject(name));

  it('builds the layout and shortcode examples', () => {
    const page = parsePage(path.join(site, 'custom', 'index.html'));
    expect(page.querySelector('header')).not.toBeNull();
    expect(page.querySelector('.custom .hero')).not.toBeNull();
    expect(page.querySelector('.custom .content-box')).not.toBeNull();
  });

  const exampleConfig = async () =>
    (await import(path.join(fixtureRoot(name), 'theme.config.mjs'))).default;

  it('sets no colour or font that no style reads', async () => {
    const { colors, typography } = await exampleConfig();
    const kebab = (key) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const themeVars = [
      ...Object.entries(colors).flatMap(([mode, set]) =>
        Object.keys(set).map((key) => `--theme-${mode}-${kebab(key)}`),
      ),
      ...Object.keys(typography).map((key) => `--theme-${kebab(key)}`),
    ];
    const css = builtCss(site);
    const unread = themeVars.filter((themeVar) => {
      const alias = css.match(new RegExp(`(--[\\w-]+):\\s*var\\(\\s*${themeVar}[,)]`))?.[1];
      return !alias || !css.includes(`var(${alias}`);
    });
    expect(unread).toEqual([]);
  });

  it('has a theme config the schema accepts, with only keys theme.json has', async () => {
    const metadata = resolveThemeMetadata(fixtureRoot(name), THEME);
    const config = await exampleConfig();
    expect(themeConfigSchema(metadata).safeParse(config).error).toBeUndefined();

    const unknownKeys = (value, known, prefix = '') =>
      Object.entries(value).flatMap(([key, child]) => {
        if (!Object.hasOwn(known, key)) return [`${prefix}${key}`];
        return child && typeof child === 'object'
          ? unknownKeys(child, known[key], `${prefix}${key}.`)
          : [];
      });
    expect(unknownKeys(config, metadata.config)).toEqual([]);
  });
});

describe('README imports', () => {
  const blocks = READMES.flatMap((file) => codeBlocks(readFile(file))).filter(
    (b) => b.lang === 'js',
  );

  beforeAll(() => ensureWorkspaceLinks());

  it('imports every name an example uses', () => {
    const linter = new Linter();
    const problems = blocks.flatMap(({ code }) =>
      linter
        .verify(code, {
          languageOptions: {
            sourceType: 'module',
            globals: { console: 'readonly', eleventyConfig: 'readonly' },
          },
          rules: { 'no-undef': 'error' },
        })
        .map((m) => `${m.message} in: ${code.split('\n')[0]}`),
    );
    expect(problems).toEqual([]);
  });

  it('imports only what the packages export', async () => {
    const statements = blocks.flatMap(({ code }) => [
      // `@theme/` is a Vite alias: the examples build covers it.
      ...code.matchAll(/^(?:import|export) (\{[^}]*\}|\w+) from '((?!@theme\/)[^.'][^']*)';/gm),
    ]);
    expect(statements.length).toBeGreaterThan(0);
    for (const [, clause, specifier] of statements) {
      const mod = await import(specifier);
      const names = clause.startsWith('{')
        ? clause
            .slice(1, -1)
            .replace(/\/\/.*$/gm, '')
            .split(',')
            .map((n) => n.trim().split(' ')[0])
            .filter(Boolean)
        : ['default'];
      for (const imported of names) expect(mod, specifier).toHaveProperty([imported]);
    }
  });
});
