import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { describe, it, expect } from 'vitest';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const theme = JSON.parse(fs.readFileSync(path.join(root, 'theme.json'), 'utf8'));
const variables = fs.readFileSync(path.join(root, 'styles', '_variables.scss'), 'utf8');
const base = fs.readFileSync(path.join(root, 'styles', '_base.scss'), 'utf8');
const { light, dark } = theme.config.colors;

const MIN_CONTRAST = 4.5;
const LINK_KEYS = ['link', 'linkVisited', 'linkHover'];

function hex(value) {
  const h = value.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(hex(a)), luminance(hex(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(fg, bg, opacity) {
  const f = hex(fg);
  const b = hex(bg);
  const rgb = f.map((c, i) => Math.round(c * opacity + b[i] * (1 - opacity)));
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

const palettes = { light, dark };

describe.each(Object.entries(palettes))('%s palette links', (_name, colors) => {
  it.each(LINK_KEYS)('%s reaches 4.5 to 1 against background', (key) => {
    expect(contrast(colors[key], colors.background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  it('footer links (textMuted) reach 4.5 to 1 against background', () => {
    expect(contrast(colors.textMuted, colors.background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  it('heading link (inherited text colour at its opacity) reaches 4.5 to 1', () => {
    const opacity = Number(base.match(/\.header-anchor \{[^}]*?opacity: ([\d.]+);/s)[1]);
    const shown = mix(colors.text, colors.background, opacity);
    expect(contrast(shown, colors.background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });
});

describe('_variables.scss fallbacks', () => {
  const KEBAB = { textMuted: 'text-muted', linkHover: 'link-hover', linkVisited: 'link-visited' };
  const keys = ['background', ...LINK_KEYS];

  function fallbacks(mode) {
    const out = [];
    for (const key of keys) {
      const name = KEBAB[key] ?? key;
      const re = new RegExp(`--theme-${mode}-${name},\\s*(#[0-9a-fA-F]{3,6})\\)`, 'g');
      out.push(...[...variables.matchAll(re)].map((m) => [key, m[1]]));
    }
    return out;
  }

  const same = (a, b) => hex(a).join() === hex(b).join();

  it('light block holds each colour once and matches theme.json', () => {
    const found = fallbacks('light');
    expect(found.map(([k]) => k).sort()).toEqual([...keys].sort());
    for (const [key, value] of found) expect(same(value, light[key])).toBe(true);
  });

  it('both dark blocks hold each colour and match theme.json', () => {
    const found = fallbacks('dark');
    expect(found).toHaveLength(keys.length * 2);
    for (const [key, value] of found) expect(same(value, dark[key])).toBe(true);
  });
});
