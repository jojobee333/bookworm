import { defineConfig } from 'vitest/config'
import { resolve, dirname } from 'path'
import { existsSync } from 'fs'

/**
 * Vitest resolves TypeScript source files, but our code uses ESM-style .js
 * imports (required for Electron's Node.js ESM runtime). This plugin maps
 * explicit .js imports to their absolute .ts counterparts at test time only.
 */
const resolveJsToTs = {
  name: 'vitest:resolve-js-to-ts',
  enforce: 'pre' as const,
  resolveId(id: string, importer?: string) {
    if (id.endsWith('.js') && !id.includes('node_modules') && id.startsWith('.') && importer) {
      for (const extension of ['.ts', '.tsx']) {
        const absolutePath = resolve(dirname(importer), id.slice(0, -3) + extension)
        if (existsSync(absolutePath)) {
          return absolutePath
        }
      }
    }
    return null
  }
}

export default defineConfig({
  plugins: [resolveJsToTs],
  test: {
    environment: 'node',
    environmentMatchGlobs: [['tests/renderer/**', 'jsdom']],
    globals: true,
    setupFiles: ['tests/renderer/setup.ts'],
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts', 'tests/renderer/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      thresholds: {
        lines: 90,
        branches: 85
      },
      include: ['electron/main/**/*.ts'],
      exclude: ['electron/main/index.ts']
    }
  },
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/types')
    }
  }
})
