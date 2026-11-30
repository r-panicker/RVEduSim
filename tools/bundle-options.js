// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Shared bundler settings for production, test pages and architecture checks.
const path = require('path');
const sveltePlugin = require('esbuild-svelte');
const { readVersion } = require('./version');

function bundleOptions({ minify = false, testApi = false, metafile = false } = {}) {
  return {
    absWorkingDir: path.resolve(__dirname, '..'),
    entryPoints: [path.resolve(__dirname, '..', 'src', 'ts', ...(testApi ? ['testing', 'main.ts'] : ['main.ts']))],
    bundle: true, format: 'iife', minify, metafile, legalComments: 'none', write: false,
    conditions: ['svelte', 'browser'],
    define: { __RVSIM_VERSION__: JSON.stringify(readVersion()) },
    loader: { '.svg': 'text', '.asm': 'text', '.c': 'text' },
    // Shared styles are app.css; Svelte injects scoped component styles.
    plugins: [sveltePlugin({ compilerOptions: { css: 'injected' } })],
    logLevel: 'error',
  };
}

module.exports = { bundleOptions };
