// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Minimal mounted application for boundary and cycle-accounting regressions.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { inlinePage } = require('../tools/page');
const { installExamplesFetch } = require('./examples_fetch');
const CM6 = fs.readFileSync(path.resolve(__dirname, 'cm6_bundle.min.js'), 'utf8');

async function createPage({ testApi = true } = {}) {
  const errors = [];
  const dom = new JSDOM(inlinePage({ testApi, minify: process.env.RVSIM_TEST_MINIFIED === '1' }), {
    runScripts: 'dangerously', url: 'http://localhost/index.html',
    beforeParse(w) {
      w.addEventListener('error', e => errors.push(e.error || Error(e.message)));
      w.__RVSIM_EXTERNAL_CM6 = true;
      w.addEventListener('DOMContentLoaded', () => w.eval(CM6));
      w.requestAnimationFrame = cb => w.setTimeout(cb, 16);
      w.cancelAnimationFrame = id => w.clearTimeout(id);
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      for (const proto of [w.Range.prototype, w.Element.prototype]) {
        proto.getClientRects = () => [];
        proto.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
      }
      w.HTMLCanvasElement.prototype.getContext = () => ({
        createImageData: (a, b) => ({ data: new Uint8Array(a * b * 4) }),
        putImageData() {}, fillRect() {}, clearRect() {},
        getImageData: (x, y, a, b) => ({ data: new Uint8Array(a * b * 4) }),
        drawImage() {}, save() {}, restore() {}, beginPath() {}, arc() {},
        fill() {}, stroke() {}, moveTo() {}, lineTo() {}, closePath() {},
        fillText() {}, measureText: () => ({ width: 0 }),
        setTransform() {}, translate() {}, scale() {},
      });
      installExamplesFetch(w);
    },
  });
  try {
    const deadline = Date.now() + 10000;
    while (dom.window.document.body?.dataset.booted !== '1') {
      if (errors.length) throw errors[0];
      if (Date.now() >= deadline) throw Error('Application did not boot');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    if (errors.length) throw errors[0];
    return { dom, win: dom.window, doc: dom.window.document, api: dom.window.rvsimTest };
  } catch (e) { dom.window.close(); throw e; }
}

module.exports = { createPage };
