import fs from 'fs/promises';
import path from 'path';

import { logger } from '@eleventy-plugin-themer/core/logger';
import { minify, parse, presets, walkElements } from 'htmlnano';

import { processFiles } from '../utils/file-processor.mjs';
import { GLOB_PATTERNS } from '../utils/constants.mjs';

const TASK_NAME = 'HTML Minification';

const { minifyCss: _css, minifySvg: _svg, ...safePreset } = presets.safe;

// The keys are also the names a site can pass
const DEFAULT_OPTIONS = {
  ...safePreset,
  removeOptionalTags: false,
  removeRedundantAttributes: false,
  sortAttributes: false,
};

const FIXED_OPTIONS = { skipConfigLoading: true, minifyCss: false, minifySvg: false };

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

  return options;
}

// htmlnano 4.0.0 misreads `<b>` as `<<b>` after an end tag such as `</a >`, which Prettier writes.
// The misread node starts one character after the name in that end tag.
function tidyEndTags(html) {
  const lineStarts = [0, ...Array.from(html.matchAll(/\r\n?|\n/g), (m) => m.index + m[0].length)];
  let tidied = '';
  let done = 0;
  walkElements(parse(html, { sourceLocations: true }), ({ tag, location }) => {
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
  for (let nodes = parse(htmlWithEndTag); nodes?.length; nodes = lastNodes.at(-1).children) {
    lastNodes.push(nodes.at(-1));
  }
  return (
    !isTag(lastNodes.at(-1), END_TAG.slice(1, -1)) ||
    lastNodes.some((node) => isTag(node, 'script', 'style'))
  );
}

// Browsers read a script in an `<svg>` or `<math>` as markup, so `"\x3cimg>"` can become a live tag
function hasForeignScript(html) {
  let isFound = false;
  walkElements(parse(html), (node) => {
    if (isTag(node, 'script') && node.namespace) isFound = true;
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
      const minified = await minify(html, {
        ...options,
        ...FIXED_OPTIONS,
        minifyJs: hasForeignScript(html) ? false : options.minifyJs,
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
