import fs from 'fs/promises';
import path from 'path';

import { logger } from '@eleventy-plugin-themer/core/logger';
import { minify, parse, walk, walkElements } from 'htmlnano';
import { isConditionalComment } from 'htmlnano/helpers';

import { processFiles } from '../utils/file-processor.mjs';
import { GLOB_PATTERNS } from '../utils/constants.mjs';

const TASK_NAME = 'HTML Minification';

// The keys are also the names a site can pass. The README says why each default is safe
const DEFAULT_OPTIONS = {
  collapseWhitespace: 'conservative',
  removeComments: 'safe',
  minifyJs: {},
  minifyJson: true,
  minifyCharacterReferences: true,
  collapseAttributeWhitespace: true,
  collapseBooleanAttributes: { amphtml: false },
  removeEmptyAttributes: true,
  removeAttributeQuotes: true,
  normalizeDoctype: 'html5',
  sortAttributesWithLists: false,
  deduplicateAttributeValues: false,
  normalizeAttributeValues: false,
  minifyAttributes: false,
  removeRedundantAttributes: false,
  sortAttributes: false,
  removeOptionalTags: false,
};

// Without a preset of its own, htmlnano turns on its `safe` one
const FIXED_OPTIONS = { preset: {}, skipConfigLoading: true };

// Names from html-minifier-terser
const OLD_NAMES = {
  minifyJS: 'minifyJs',
  sortClassName: 'sortAttributesWithLists',
  useShortDoctype: 'normalizeDoctype',
};

// Old settings that ask for what happens anyway
const isAlreadySo = (name, value) =>
  (name === 'conservativeCollapse' && value === true) || (name === 'minifyCSS' && value === false);

// htmlnano takes a function for `removeComments` only, and ignores others without a word
const isBadValue = (name, value) =>
  name === 'conservativeCollapse' || (typeof value === 'function' && name !== 'removeComments');

// `safe` in htmlnano keeps all of these but `#`, which marks a server-side include
const KEPT_COMMENT = /^!|^\s*(#|more\b|\/?\s*(noindex|sse)\s*$)/i;
const isSpareComment = (text) => !KEPT_COMMENT.test(text) && !isConditionalComment(text);

function translateOptions(userOptions) {
  const options = { ...DEFAULT_OPTIONS };

  for (const [name, value] of Object.entries(userOptions)) {
    if (value === undefined || isAlreadySo(name, value)) continue;

    const newName = Object.hasOwn(OLD_NAMES, name) ? OLD_NAMES[name] : name;
    if (newName !== name && userOptions[newName] !== undefined) continue;

    if (isBadValue(name, value)) {
      logger.warn(
        `⚠️  ${TASK_NAME}: option "${name}" has a value that can't carry over, so the default applies.`,
      );
    } else if (Object.hasOwn(DEFAULT_OPTIONS, newName)) {
      options[newName] = value;
    } else {
      logger.warn(`⚠️  ${TASK_NAME}: option "${name}" is not supported, so it is ignored.`);
    }
  }

  if ([true, 'safe'].includes(options.removeComments)) options.removeComments = isSpareComment;
  return options;
}

// The parser leaves no trace of `</>` and garbles the next tag, so it reads one of the same length
const parsePage = (html, options) => parse(html.replaceAll('</>', '<?>'), options);

// htmlnano 4.0.0 misreads `<b>` as `<<b>` after an end tag such as `</a >`, which Prettier writes.
// The misread node starts one character after the name in that end tag.
function tidyEndTags(html) {
  const lineStarts = [0, ...Array.from(html.matchAll(/\r\n?|\n/g), (m) => m.index + m[0].length)];
  let tidied = '';
  let done = 0;
  walkElements(parsePage(html, { sourceLocations: true }), ({ tag, location }) => {
    if (/^[a-z][^>]*$/i.test(tag)) return;
    const start = lineStarts[location.start.line - 1] + location.start.column - 1;
    tidied += `${html.slice(done, start - 1)}>`;
    done = start + 1 + tag.lastIndexOf('>') + 1;
  });
  // A misread `<svg>` hides others, so look again
  return done > 0 ? tidyEndTags(tidied + html.slice(done)) : html;
}

const isTag = (node, ...tags) => tags.includes(node.tag?.toLowerCase());

const END_TAG = '<minify-html-end>';

// On a whole page, a tag added at the end is read as a tag, and not as part of a script or style
function isCutOff(htmlWithEndTag) {
  const lastNodes = [];
  for (let nodes = parsePage(htmlWithEndTag); nodes?.length; nodes = lastNodes.at(-1).children) {
    lastNodes.push(nodes.at(-1));
  }
  return (
    !isTag(lastNodes.at(-1), END_TAG.slice(1, -1)) ||
    lastNodes.some((node) => isTag(node, 'script', 'style'))
  );
}

const DROPPED_MARKUP = { directives: [{ name: /^[?!]/, start: '<', end: '>' }] };

const RAW_TEXT_TAGS = 'script style textarea title iframe xmp noembed noframes plaintext'.split(
  ' ',
);

// htmlnano drops broken markup and joins the text on each side, so `<</>img>` would become a tag
function checkDroppedMarkup(node, parent) {
  if (node.type === 'raw') {
    const markup = node.value === '<?>' ? '</> or <?>' : node.value.slice(0, 40);
    throw new Error(`The page has broken markup that the minifier would drop: ${markup}`);
  }
  if (node.type !== 'text' || (parent && !parent.namespace && isTag(parent, ...RAW_TEXT_TAGS))) {
    return;
  }
  const text = node.value.replace(/<!\[CDATA\[[^]*?\]\]>/g, ' ');
  const [joined] = text.match(/<[a-z/!?].{0,40}/i) ?? [];
  if (joined) {
    throw new Error(`The page has a stray end tag after a bare "<", which would leave: ${joined}`);
  }
}

// Browsers read code in `<svg>`, `<math>` and `<noscript>` as markup or text, so its escapes count
function hasFragileCode(tree) {
  let isFound = false;
  const inNoscript = new Set();
  walkElements(tree, (node, parent) => {
    if (isTag(node, 'noscript') || inNoscript.has(parent)) inNoscript.add(node);
    const isCode =
      isTag(node, 'script') || Object.keys(node.attrs).some((name) => /^on/i.test(name));
    if (inNoscript.has(node) ? isCode : isTag(node, 'script') && node.namespace) isFound = true;
  });
  return isFound;
}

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
      const asWritten = { stats: { originalSize, minifiedSize: originalSize } };

      if (!source.trim()) return asWritten;
      const tidied = tidyEndTags(source + END_TAG);
      if (isCutOff(tidied)) {
        throw new Error('The page is cut off inside a tag, comment, script or style');
      }
      if (source.includes(IGNORE_MARKER)) {
        logger.warn(
          `⚠️  ${TASK_NAME}: ${path.relative(outputDir, file)} is kept as written, as "${IGNORE_MARKER}" can't shield one block.`,
        );
        return asWritten;
      }

      const html = tidied.slice(0, -END_TAG.length);
      const tree = parsePage(html, DROPPED_MARKUP);
      walk(tree, checkDroppedMarkup);
      const minified = await minify(html, {
        ...options,
        ...FIXED_OPTIONS,
        ...(hasFragileCode(tree) && { minifyJs: false, minifyJson: false }),
      });
      if (!minified.trim()) throw new Error('The minifier gave back nothing');
      const minifiedSize = Buffer.byteLength(minified, 'utf8');

      await fs.writeFile(file, minified);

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
