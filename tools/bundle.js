// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Outputs the application bundle. Runs in a child process because page.js has
// a synchronous API and the Svelte plugin requires asynchronous esbuild calls.
const { build } = require('esbuild');
const { bundleOptions } = require('./bundle-options');

build(bundleOptions({
  minify: process.argv.includes('--minify'),
  testApi: process.argv.includes('--test-api'),
})).then(r => {
  process.stdout.write(r.outputFiles[0].text);
}, () => {
  process.exitCode = 1;
});
