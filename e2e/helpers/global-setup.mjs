/**
 * Vitest globalSetup for the e2e node-env suites.
 *
 * Builds every positive fixture once, in parallel, before any test runs. Tests
 * then only read the resulting `_site/`. `full-optims` is first built without
 * `minifyHTML`, for the test that compares its pages. NODE_ENV=production exercises the
 * production-gated paths (cssnano, Nunjucks template caching); the default
 * (non-`--serve`) Eleventy run mode is `build`, so drafts are excluded.
 */

import fs from 'fs';

import { buildFixture, unminifiedSite } from './buildFixture.mjs';

const POSITIVE_FIXTURES = ['minimal', 'full-optims', 'overrides', 'drafts'];

export async function setup() {
  const env = { NODE_ENV: 'production' };
  const { site } = await buildFixture('full-optims', { env: { ...env, E2E_SKIP_MINIFY: '1' } });
  fs.rmSync(unminifiedSite, { recursive: true, force: true });
  fs.renameSync(site, unminifiedSite);

  await Promise.all(POSITIVE_FIXTURES.map((name) => buildFixture(name, { env })));
}
