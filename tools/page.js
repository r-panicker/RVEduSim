// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Builds the HTML shell in src/index.html, shared styles in src/styles
// (in order.json order), and the TypeScript/Svelte application in src/ts.
//
// The selected entry point is bundled into one script by tools/bundle.js.
// Test pages explicitly request testApi; production includes no inspection API.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { transformSync } = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const read = f => fs.readFileSync(f, 'utf8');

function buildPage({ minify = true, testApi = false } = {}) {
  const js = execFileSync(process.execPath, [path.join(__dirname, 'bundle.js')].concat(minify ? ['--minify'] : [], testApi ? ['--test-api'] : []),
    { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'inherit'] });
  const order = JSON.parse(read(path.join(SRC, 'styles', 'order.json')));
  const cssSrc = order.map(f => read(path.join(SRC, 'styles', f))).join('\n');
  const css = minify ? transformSync(cssSrc, { loader: 'css', minify: true }).code : cssSrc;
  const html = read(path.join(SRC, 'index.html'));
  return { html, js, css };
}

// The page as one file, with its styles and script inline, for jsdom.
function inlinePage(opts) {
  const { html, js, css } = buildPage(Object.assign({ minify: false }, opts));
  return html
    .replace('<link rel="stylesheet" href="app.css">', () => '<style>\n' + css + '</style>')
    .replace('<script src="app.js"></script>', () => '<script>\n' + js + '</script>');
}

// dist/: the page, with app.js and app.css named by a hash of their content
// in the links so that a browser never runs a cached copy of an older build.
function writeDist({ minify = true, testApi = false, dir = path.join(ROOT, 'dist') } = {}) {
  const { html, js, css } = buildPage({ minify, testApi });
  const v = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'app.js'), js);
  fs.writeFileSync(path.join(dir, 'app.css'), css);
  fs.writeFileSync(path.join(dir, 'index.html'), html
    .replace('href="app.css"', 'href="app.css?v=' + v(css) + '"')
    .replace('src="app.js"', 'src="app.js?v=' + v(js) + '"'));
  return { dir, bytes: { html: html.length, js: js.length, css: css.length } };
}

module.exports = { buildPage, inlinePage, writeDist, ROOT };
