import { createAssetServer } from 'remix/assets'

import * as fs from 'node:fs'
import * as path from 'node:path'

const rootDir = process.cwd()

// Worktrees junction node_modules to the main checkout; the compiler realpath-resolves
// bare imports, so the allow glob must cover the real directory, not just `<rootDir>/node_modules`.
// In a normal checkout realpath(cwd/node_modules) === cwd/node_modules and this is a no-op.
const realNodeModulesDir = fs.realpathSync(path.join(rootDir, 'node_modules')).replace(/\\/g, '/')

/**
 * `@remix-run/assets` watches the filesystem by default (chokidar). That is correct for a
 * long-lived `npm run start` / `npm run dev` process, but HTML renders in `node --test` call
 * `assetServer.getHref`, which registers StatWatchers and prevents the runner from exiting
 * after assertions complete. Disable watch under the test runner and in production.
 * See `@remix-run/assets` README "File watching" and `assetServer.close()`.
 *
 * Detection note: with `--test-isolation=process`, worker processes do not see `--test` in
 * `process.argv` / `execArgv`. Node sets `NODE_TEST_CONTEXT` instead.
 */
function resolveAssetWatch(): boolean {
  if (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'production') {
    return false
  }
  if (process.env.NODE_TEST_CONTEXT) {
    return false
  }
  return true
}

export const assetServer = createAssetServer({
  basePath: '/assets',
  rootDir,
  mounts: {
    app: 'app',
    node_modules: 'node_modules',
  },
  allowPackages: [
    'remix',
    '@remix-run/ui',
    'framer-motion',
    'lenis',
    'lucide',
    'mdast-util-from-markdown',
    'mdast-util-gfm',
    'micromark-extension-gfm',
  ],
  allowFiles: [
    'app/assets/**',
    'app/actions/**',
    'app/ui/**',
    'app/utils/**',
    'app/routes.ts',
    'node_modules/**',
    `${realNodeModulesDir}/**`,
  ],
  denyFiles: ['app/**/*.server.*'],
  watch: resolveAssetWatch(),
  sourceMaps: process.env.NODE_ENV === 'development' ? 'external' : undefined,
  scripts: {
    define: {
      'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'development'),
    },
  },
})
