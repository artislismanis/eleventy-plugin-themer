import path from 'path';

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { runOptimizations } from '../utils/plugin-orchestrator.mjs';
import { createThemeViteConfig } from '../theme-config.mjs';

vi.mock('@eleventy-plugin-themer/core/internal/api', () => ({
  getThemeRoot: vi.fn((projectRoot, themeName) =>
    path.join(projectRoot, 'node_modules', themeName),
  ),
}));

vi.mock('@eleventy-plugin-themer/core/internal/defaults', () => ({
  DEFAULT_ASSET_ENTRIES: { styles: 'styles/main.scss', scripts: 'scripts/main.js' },
}));

vi.mock('@eleventy-plugin-themer/core/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../plugins/auto-import.mjs', () => ({
  themeAutoImportPlugin: vi.fn(() => ({ name: 'theme-auto-import' })),
}));

vi.mock('../plugins/feature-serve.mjs', () => ({
  featureServePlugin: vi.fn(() => ({ name: 'feature-serve' })),
}));

vi.mock('../plugins/prism-theme.mjs', () => ({
  prismThemePlugin: vi.fn(() => ({ name: 'prism-theme' })),
}));

vi.mock('../utils/plugin-orchestrator.mjs', () => ({
  runOptimizations: vi.fn(),
}));

vi.mock('../utils/features.mjs', () => ({
  getFeaturePathsForBuild: vi.fn(() => new Map()),
}));

const { deepMergeViteConfig } = vi.hoisted(() => ({
  deepMergeViteConfig: vi.fn((base) => base),
}));

vi.mock('../utils/merge-config.mjs', () => ({ deepMergeViteConfig }));

const baseThemeMetadata = { name: 'test-theme' };

const baseOptions = {
  projectRoot: '/project',
  resolvedOverridePaths: {
    styles: 'overrides/styles',
    scripts: 'overrides/scripts',
    features: 'overrides/features',
  },
};

describe('createThemeViteConfig', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    deepMergeViteConfig.mockImplementation((base) => base);
  });

  it('should throw when projectRoot is missing', () => {
    expect(() => createThemeViteConfig(baseThemeMetadata, {})).toThrow('projectRoot is required');
  });

  it('should throw when themeMetadata is missing', () => {
    expect(() => createThemeViteConfig(null, baseOptions)).toThrow('themeMetadata with name');
  });

  it('should return a config object with resolve aliases', () => {
    const result = createThemeViteConfig(baseThemeMetadata, baseOptions);

    expect(result).toBeDefined();
    expect(result.resolve.alias['@theme']).toContain('test-theme');
  });

  describe('codeHighlighting reaches the prism plugin', () => {
    it('passes mergedConfig.codeHighlighting (user override) to prismThemePlugin', async () => {
      const { prismThemePlugin } = await import('../plugins/prism-theme.mjs');
      const userCodeHighlighting = { prismTheme: 'prism-okaidia', diffHighlight: false };

      createThemeViteConfig(
        { name: 'test-theme', config: { codeHighlighting: { prismTheme: 'prism-tomorrow' } } },
        { ...baseOptions, mergedConfig: { codeHighlighting: userCodeHighlighting } },
      );

      expect(prismThemePlugin).toHaveBeenCalledWith(userCodeHighlighting);
    });

    it('falls back to themeMetadata.config.codeHighlighting when no mergedConfig', async () => {
      const { prismThemePlugin } = await import('../plugins/prism-theme.mjs');
      const themeCodeHighlighting = { prismTheme: 'prism-tomorrow', diffHighlight: true };

      createThemeViteConfig(
        { name: 'test-theme', config: { codeHighlighting: themeCodeHighlighting } },
        baseOptions,
      );

      expect(prismThemePlugin).toHaveBeenCalledWith(themeCodeHighlighting);
    });
  });

  describe('mergeThemeBuildHints — prototype pollution guard', () => {
    it('should not pollute Object.prototype via __proto__ key in themeBuild', () => {
      const before = Object.prototype.polluted;

      // Use a plain object with __proto__ as a string key in build config
      const themeMetadata = {
        name: 'test-theme',
        build: JSON.parse('{"__proto__": {"polluted": true}, "purgeCSS": {}}'),
      };

      createThemeViteConfig(themeMetadata, {
        ...baseOptions,
        optimizations: { purgeCSS: true },
      });

      expect(Object.prototype.polluted).toBe(before);
    });

    it('should not apply constructor key from themeBuild', () => {
      const themeMetadata = {
        name: 'test-theme',
        build: { constructor: { evil: true } },
      };

      expect(() =>
        createThemeViteConfig(themeMetadata, {
          ...baseOptions,
          optimizations: { purgeCSS: true },
        }),
      ).not.toThrow();
    });

    it('should apply safe plugin keys and create optimization plugin', () => {
      let capturedConfig;
      deepMergeViteConfig.mockImplementation((base) => {
        capturedConfig = base;
        return base;
      });

      const themeMetadata = {
        name: 'test-theme',
        build: { purgeCSS: { safelist: { standard: ['theme-color'] } } },
      };

      createThemeViteConfig(themeMetadata, {
        ...baseOptions,
        optimizations: { purgeCSS: true },
      });

      const hasOptimizationPlugin = capturedConfig.plugins.some(
        (p) => p?.name === 'eleventy-themes-optimization',
      );
      expect(hasOptimizationPlugin).toBe(true);
    });
  });

  describe('mergeThemeBuildHints — option precedence', () => {
    async function mergedOptions(build, optimizations) {
      let capturedConfig;
      deepMergeViteConfig.mockImplementation((base) => {
        capturedConfig = base;
        return base;
      });
      createThemeViteConfig({ name: 'test-theme', build }, { ...baseOptions, optimizations });
      const plugin = capturedConfig.plugins.find((p) => p?.name === 'eleventy-themes-optimization');
      plugin.configResolved({ build: { outDir: 'out' } });
      await plugin.closeBundle();
      return vi.mocked(runOptimizations).mock.calls[0][0];
    }

    it('site value wins over theme value for the same plain option', async () => {
      const result = await mergedOptions(
        { purgeCSS: { rejected: false } },
        { purgeCSS: { rejected: true } },
      );
      expect(result.purgeCSS.rejected).toBe(true);
    });

    it('keeps an option that only the theme sets when neither side has a safelist', async () => {
      const result = await mergedOptions(
        { purgeCSS: { variables: true } },
        { purgeCSS: { rejected: true } },
      );
      expect(result.purgeCSS).toEqual({ variables: true, rejected: true });
    });

    it('keeps other theme options when the theme has a safelist and the site has none', async () => {
      const result = await mergedOptions(
        { purgeCSS: { safelist: { standard: ['a'] }, variables: true } },
        { purgeCSS: { rejected: true } },
      );
      expect(result.purgeCSS.variables).toBe(true);
      expect(result.purgeCSS.safelist.standard).toEqual(['a']);
    });

    it('site value wins for a plain option when the theme has a safelist', async () => {
      const result = await mergedOptions(
        { purgeCSS: { safelist: { standard: ['a'] }, variables: false } },
        { purgeCSS: { variables: true } },
      );
      expect(result.purgeCSS.variables).toBe(true);
    });

    it('keeps other theme options when only the site has a safelist', async () => {
      const result = await mergedOptions(
        { purgeCSS: { variables: true } },
        { purgeCSS: { safelist: { standard: ['b'] } } },
      );
      expect(result.purgeCSS.variables).toBe(true);
      expect(result.purgeCSS.safelist.standard).toEqual(['b']);
    });

    it('joins safelist lists with theme entries first and no repeats', async () => {
      const result = await mergedOptions(
        { purgeCSS: { safelist: { standard: ['a', 'b'], deep: ['d'] } } },
        { purgeCSS: { safelist: { standard: ['b', 'c'], greedy: ['g'] } } },
      );
      expect(result.purgeCSS.safelist).toEqual({
        standard: ['a', 'b', 'c'],
        deep: ['d'],
        greedy: ['g'],
      });
    });

    const themePatterns = { criticalCSS: { allowRulePatterns: ['^:where'] } };

    it('gives the theme patterns to a site that turns criticalCSS on', async () => {
      const result = await mergedOptions(themePatterns, { criticalCSS: true });
      expect(result.criticalCSS.allowRulePatterns).toEqual(['^:where']);
    });

    it('joins theme and site patterns with the theme first and no repeats', async () => {
      const result = await mergedOptions(themePatterns, {
        criticalCSS: { allowRulePatterns: ['^:is', '^:where'], allowRules: ['.x'] },
      });
      expect(result.criticalCSS.allowRulePatterns).toEqual(['^:where', '^:is']);
      expect(result.criticalCSS.allowRules).toEqual(['.x']);
    });

    it('keeps the theme patterns when the site sets other options', async () => {
      const result = await mergedOptions(themePatterns, { criticalCSS: { inlineThreshold: 1 } });
      expect(result.criticalCSS.allowRulePatterns).toEqual(['^:where']);
      expect(result.criticalCSS.inlineThreshold).toBe(1);
    });

    it('keeps the site patterns when the theme has none', async () => {
      const result = await mergedOptions(
        { criticalCSS: { preload: 'swap' } },
        { criticalCSS: { allowRulePatterns: ['^:is'] } },
      );
      expect(result.criticalCSS.allowRulePatterns).toEqual(['^:is']);
    });
  });
});
