import fs from 'fs/promises';
import path from 'path';

import { minify, minifyFragment, minifySync } from '@swc/html';
import { logger } from '@eleventy-plugin-themer/core/logger';
import { html as spec, parse, parseFragment } from 'parse5';

import { processFiles } from '../utils/file-processor.mjs';
import { GLOB_PATTERNS } from '../utils/constants.mjs';

const TASK_NAME = 'HTML Minification';

// Each one keeps a page reading as its source does
const DEFAULT_OPTIONS = {
  collapseWhitespaces: 'smart',
  mergeMetadataElements: false,
  minifyConditionalComments: false,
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
  'minifyAdditionalAttributes',
  'minifyAdditionalScriptsContent',
  'minifyConditionalComments',
  'minifyCss',
  'minifyJs',
  'minifyJson',
  'normalizeAttributes',
  'preserveComments',
  'quotes',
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

// parse5 skips most tags inside a `<select>`, which browsers read, so it gets an unknown tag there
const read = (html, parser = parse) =>
  parser(html.replace(/(<\/?)select(?=[\s/>])/gi, '$1custom'), { sourceCodeLocationInfo: true });

// `smart` eats spaces that show around or inside these
const RISKY_SPACING = ['dialog', 'font', 'ruby', 'slot'];

// The root and each element in page order, with those in templates and `srcdoc` pages
function nodesOf(root) {
  const nodes = [];
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    nodes.push(node);
    const srcdoc = node.attrs?.find(({ name }) => name === 'srcdoc');
    if (srcdoc) stack.push(read(srcdoc.value));
    const children = (node.content ?? node).childNodes;
    for (let i = children.length - 1; i >= 0; i--) {
      if (children[i].childNodes) stack.push(children[i]);
    }
  }
  return nodes;
}

const isHtml = (node) => node.namespaceURI === spec.NS.HTML;

const textOf = (node) =>
  (node.content ?? node).childNodes.map((child) => child.value ?? '').join('');

const visibleText = (node) => {
  const isCode = isHtml(node) && ['script', 'style', 'noscript'].includes(node.tagName);
  return isCode ? '' : textOf(node).replace(/\s+/g, '');
};

const isUnclosed = (node) => !node.sourceCodeLocation?.endTag;

// An attribute can go, such as an empty `class`, but none can appear
const isSameElement = (before, after) =>
  before.nodeName === after.nodeName &&
  before.namespaceURI === after.namespaceURI &&
  (after.attrs ?? []).every(({ name }) => before.attrs.some((attr) => attr.name === name)) &&
  visibleText(before) === visibleText(after) &&
  (after.tagName !== 'script' || !isHtml(after) || isUnclosed(before) === isUnclosed(after));

const isSamePage = (before, after) =>
  before.length === after.length && before.every((node, i) => isSameElement(node, after[i]));

function safeOptions(nodes, options) {
  // Code in an `<svg>` or `<math>` is compared as text, so it has to stay as written
  const holdsForeign = (tag) =>
    nodes.some((node) => node.tagName === tag && !isHtml(node) && textOf(node).trim());
  // Without its `void`, such a link can load its own result as the page
  const hasScriptLink = nodes.some((node) =>
    node.attrs?.some(({ value }) => /javascript:/i.test(value)),
  );

  const pageOptions = { ...options };
  if (holdsForeign('style')) pageOptions.minifyCss = false;
  if (hasScriptLink || holdsForeign('script')) pageOptions.minifyJs = false;
  if (
    pageOptions.collapseWhitespaces === 'smart' &&
    nodes.some((node) => RISKY_SPACING.includes(node.tagName))
  ) {
    pageOptions.collapseWhitespaces = 'conservative';
  }
  return pageOptions;
}

async function minifyPage(html, options) {
  const page = read(html);
  const root = page.childNodes.find((node) => node.tagName === 'html');
  // The parser adds page tags that are missing, but gives those no position
  const has = (tag) =>
    root.childNodes.some((node) => node.tagName === tag && node.sourceCodeLocation);
  const isDocument =
    Boolean(root.sourceCodeLocation) ||
    page.childNodes.some((node) => node.nodeName === '#documentType');
  // A part of a page must not gain page tags, so it is minified as a fragment
  const isPart = !isDocument && !has('head') && !has('body');

  const before = nodesOf(isPart ? read(html, parseFragment) : page);
  const pageOptions = safeOptions(before, options);
  const result = await (isPart ? minifyFragment : minify)(html, pageOptions);

  let { code } = result;
  if (!isPart && !isDocument) {
    // A fragment would lose its `<head>` or `<body>`, so take the added tags off instead
    code = code.replace('<html>', '').replace(/<\/html>$/, '');
    if (!has('head')) code = code.replace('<head></head>', '');
    if (!has('body')) code = code.replace('<body></body>', '');
  }

  const after = nodesOf(read(code, isPart ? parseFragment : parse));
  const faults = [...new Set((result.errors ?? []).map((error) => error.message))].filter(
    (fault) => !fault.includes('without seeing a doctype'),
  );
  return { code, faults, before, isSame: isSamePage(before, after) };
}

// The minifier reports these and carries on: it drops a half tag and closes a half script
const CUT_OFF_FAULT = /^Eof |expecting text or an end tag/;

const isCutOff = (html, faults, nodes) =>
  /<!-?$/.test(html) ||
  faults.some((fault) => CUT_OFF_FAULT.test(fault)) ||
  // It reports no such fault for code in an `<svg>` or `<math>`
  nodes.some(
    (node) =>
      ['script', 'style'].includes(node.tagName) &&
      isUnclosed(node) &&
      node.sourceCodeLocation?.endOffset === html.length,
  );

const IGNORE_MARKER = '<!-- htmlmin:ignore -->';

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
      const source = await fs.readFile(file, 'utf-8');
      const originalSize = Buffer.byteLength(source, 'utf8');
      // parse5 reads a byte order mark as text, which would hide the doctype
      const html = source.replace(/^\uFEFF/, '');
      if (!html.trim()) return { stats: { originalSize, minifiedSize: originalSize } };

      const { code: minified, faults, before, isSame } = await minifyPage(html, options);
      if (isCutOff(html, faults, before)) {
        throw new Error(`The page is cut off: ${faults.join('; ')}`);
      }
      if (!minified.trim()) {
        throw new Error('The minifier gave back nothing');
      }

      const isIgnored = html.includes(IGNORE_MARKER);
      if (isIgnored) {
        faults.push(`kept as written, as "${IGNORE_MARKER}" can't shield one block`);
      } else if (!isSame) {
        faults.push('kept as written, as minifying would change what a browser reads');
      }
      if (faults.length > 0) {
        logger.warn(`⚠️  ${TASK_NAME}: ${path.relative(outputDir, file)}: ${faults.join('; ')}`);
      }
      const code = isIgnored || !isSame ? source : minified;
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
