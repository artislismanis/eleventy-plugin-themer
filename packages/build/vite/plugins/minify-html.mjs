import fs from 'fs/promises';
import path from 'path';

import { minify, minifyFragment, minifySync } from '@swc/html';
import { logger } from '@eleventy-plugin-themer/core/logger';
import { parse } from 'node-html-parser';

import { processFiles } from '../utils/file-processor.mjs';
import { GLOB_PATTERNS } from '../utils/constants.mjs';

const TASK_NAME = 'HTML Minification';

// Each one keeps a page reading as its source does
const DEFAULT_OPTIONS = {
  collapseWhitespaces: 'smart',
  mergeMetadataElements: false,
  minifyJson: false,
  removeEmptyMetadataElements: false,
  removeRedundantAttributes: 'smart',
  scriptingEnabled: true,
  tagOmission: false,
};

// @swc/html names with no namesake below
const NEW_NAMES = new Set([
  'collapseWhitespaces',
  'forceSetHtml5Doctype',
  'mergeMetadataElements',
  'minifyAdditionalAttributes',
  'minifyAdditionalScriptsContent',
  'minifyConditionalComments',
  'minifyCss',
  'minifyJs',
  'minifyJson',
  'normalizeAttributes',
  'preserveComments',
  'quotes',
  'removeEmptyMetadataElements',
  'scriptingEnabled',
  'sortSpaceSeparatedAttributeValues',
  'tagOmission',
]);

// Conditional comments stay whatever the list of comments to keep says
const CONDITIONAL_COMMENTS = ['^\\[if\\s', '<!\\[endif\\]'];

const flag = (name) => (value) => (typeof value === 'boolean' ? { [name]: value } : undefined);

// html-minifier-terser names with a match, applied in this order.
// Each returns `undefined` for a value that can't carry over.
const OLD_NAMES = {
  collapseBooleanAttributes: flag('collapseBooleanAttributes'),
  removeComments: flag('removeComments'),
  removeEmptyAttributes: flag('removeEmptyAttributes'),
  sortAttributes: flag('sortAttributes'),
  removeRedundantAttributes: (value) => {
    if (value === true) return { removeRedundantAttributes: 'smart' };
    if (value === false) return { removeRedundantAttributes: 'none' };
    return ['none', 'smart', 'all'].includes(value)
      ? { removeRedundantAttributes: value }
      : undefined;
  },
  minifyJS: flag('minifyJs'),
  minifyCSS: flag('minifyCss'),
  processConditionalComments: flag('minifyConditionalComments'),
  removeOptionalTags: flag('tagOmission'),
  sortClassName: flag('sortSpaceSeparatedAttributeValues'),
  useShortDoctype: flag('forceSetHtml5Doctype'),
  removeAttributeQuotes: (value) => (typeof value === 'boolean' ? { quotes: !value } : undefined),
  conservativeCollapse: (value) => {
    if (typeof value !== 'boolean') return undefined;
    return value ? { collapseWhitespaces: 'conservative' } : {};
  },
  collapseWhitespace: (value) => {
    if (typeof value !== 'boolean') return undefined;
    return value ? {} : { collapseWhitespaces: 'none' };
  },
  ignoreCustomComments: (value) => {
    if (!Array.isArray(value) || !value.every((re) => re instanceof RegExp && !re.flags)) {
      return undefined;
    }
    const preserveComments = [...value.map((re) => re.source), ...CONDITIONAL_COMMENTS];
    try {
      minifySync('<p></p>', { preserveComments });
    } catch {
      // Rust reads fewer regular expressions than JavaScript does
      return undefined;
    }
    return { preserveComments };
  },
};

// @swc/html takes options as JSON, which drops these without a word
const isLostInJson = (value) =>
  typeof value === 'function' ||
  value instanceof RegExp ||
  (value !== null && typeof value === 'object' && Object.values(value).some(isLostInJson));

const warnBadValue = (name) =>
  logger.warn(
    `⚠️  ${TASK_NAME}: option "${name}" has a value that can't carry over, so the default applies.`,
  );

function translateOptions(userOptions) {
  const options = { ...DEFAULT_OPTIONS };

  for (const [name, convert] of Object.entries(OLD_NAMES)) {
    if (userOptions[name] === undefined) continue;
    const converted = convert(userOptions[name]);
    if (converted) Object.assign(options, converted);
    else warnBadValue(name);
  }

  // New names come second, so they win over old ones
  for (const [name, value] of Object.entries(userOptions)) {
    if (value === undefined || Object.hasOwn(OLD_NAMES, name)) continue;
    if (!NEW_NAMES.has(name)) {
      logger.warn(`⚠️  ${TASK_NAME}: option "${name}" is not supported, so it is ignored.`);
    } else if (isLostInJson(value)) {
      warnBadValue(name);
    } else {
      options[name] = value;
    }
  }

  return options;
}

const RAW_TEXT = { script: true, style: true, noscript: true, textarea: true, title: true };
// The body of a comment may not hold `-->`, or many comments take for ever to fail
const DOCTYPE = /^\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<!doctype/i;

// `smart` eats spaces that show around or inside these
const RISKY_SPACING = 'dialog, font, ruby, slot';
// The minifier can turn these into an early `</style` or `<!--<script`
const RISKY_CSS = /<[/a-z]*\\|\\0{0,4}3c/i;
const RISKY_JS = /<\\?!|<\\x21|\\x3c|\\u\{?0*3c/i;

async function minifyPage(html, options) {
  const root = parse(html, { blockTextElements: RAW_TEXT });
  const has = (tag) => root.querySelector(tag) !== null;
  const holds = (tag, pattern) =>
    root.querySelectorAll(tag).some((element) => pattern.test(element.innerHTML));

  const pageOptions = { ...options };
  if (holds('style', RISKY_CSS)) pageOptions.minifyCss = false;
  if (holds('script', RISKY_JS)) pageOptions.minifyJs = false;
  if (pageOptions.collapseWhitespaces === 'smart' && has(RISKY_SPACING)) {
    pageOptions.collapseWhitespaces = 'conservative';
  }

  // A part of a page must not gain page tags, so it is minified as a fragment
  const isDocument = DOCTYPE.test(html) || has('html');
  if (!isDocument && !has('head') && !has('body')) return minifyFragment(html, pageOptions);

  const result = await minify(html, pageOptions);
  if (isDocument) return result;

  // A fragment would lose its `<head>` or `<body>`, so take the added tags off instead
  let code = result.code.replace('<html>', '').replace(/<\/html>$/, '');
  if (!has('head')) code = code.replace('<head></head>', '');
  if (!has('body')) code = code.replace('<body></body>', '');
  return { ...result, code };
}

// The minifier reports these and carries on: it drops a half tag and closes a half script
const CUT_OFF_FAULT = /^Eof |expecting text or an end tag/;
const UNCLOSED_SVG_CODE = /<svg\b(?![\s\S]*<\/svg)[\s\S]*<(?:script|style)\b/i;

const isCutOff = (html, faults) =>
  /<!-?$/.test(html) ||
  faults.some((fault) => CUT_OFF_FAULT.test(fault)) ||
  (faults.some((fault) => fault.includes('open elements')) && UNCLOSED_SVG_CODE.test(html));

export async function minifyHTML(outputDir, userOptions = {}) {
  // outputDir is guaranteed to be provided by the orchestrator, which adds its dirs to the options
  const { output: _output, temp: _temp, ...siteOptions } = userOptions;
  const options = translateOptions(siteOptions);

  return processFiles({
    pattern: GLOB_PATTERNS.html(outputDir),
    outputDir,
    taskName: TASK_NAME,
    errorTip:
      'Check if HTML is valid and properly formed. Invalid HTML can cause minification to fail.',
    processor: async (file) => {
      const html = await fs.readFile(file, 'utf-8');
      const originalSize = Buffer.byteLength(html, 'utf8');
      if (!html.trim()) return { stats: { originalSize, minifiedSize: originalSize } };

      const { code, errors = [] } = await minifyPage(html, options);
      const faults = [...new Set(errors.map((error) => error.message))].filter(
        (fault) => !fault.includes('without seeing a doctype'),
      );
      if (isCutOff(html, faults)) {
        throw new Error(`The page is cut off: ${faults.join('; ')}`);
      }
      if (!code.trim()) {
        throw new Error('The minifier gave back nothing');
      }
      if (faults.length > 0) {
        logger.warn(`⚠️  ${TASK_NAME}: ${path.relative(outputDir, file)}: ${faults.join('; ')}`);
      }
      const minifiedSize = Buffer.byteLength(code, 'utf8');

      await fs.writeFile(file, code);

      const savings = ((1 - minifiedSize / originalSize) * 100).toFixed(1);

      return {
        message: ` (${savings}% smaller)`,
        stats: { originalSize, minifiedSize },
      };
    },
    calculateStats: (results) => {
      const totalOriginal = results.reduce((sum, r) => sum + r.stats.originalSize, 0);
      const totalMinified = results.reduce((sum, r) => sum + r.stats.minifiedSize, 0);
      // Every page can be empty
      const ratio = totalOriginal ? totalMinified / totalOriginal : 1;
      const totalSavings = ((1 - ratio) * 100).toFixed(1);

      return {
        'total reduction': `${totalSavings}% (${(totalOriginal / 1024).toFixed(1)} KB → ${(totalMinified / 1024).toFixed(1)} KB)`,
      };
    },
  });
}
