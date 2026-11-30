// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// A stale network response must not replace a newer editor or machine state.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = require('./page').html();
const CM6 = fs.readFileSync(path.resolve(__dirname, 'cm6_bundle.min.js'), 'utf8');

const dom = new JSDOM(html, {
  runScripts: 'dangerously', resources: 'usable',
  url: 'http://localhost:8080/index.html',
  beforeParse(w) {
    w.__RVSIM_EXTERNAL_CM6 = true;
    w.addEventListener('DOMContentLoaded', () => {
      try { w.eval(CM6); } catch (e) { console.error('CM6 inject failed:', e.message); }
    });
    w.requestAnimationFrame = cb => setTimeout(cb, 16);
    w.cancelAnimationFrame = id => clearTimeout(id);
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    for (const P of [w.Range.prototype, w.Element.prototype]) {
      P.getClientRects = () => [];
      P.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
    }
    if (w.HTMLCanvasElement) {
      w.HTMLCanvasElement.prototype.getContext = () => ({
        createImageData: (a, b) => ({ data: new Uint8Array(a * b * 4) }),
        putImageData() {}, fillRect() {}, clearRect() {},
        getImageData: (x, y, a, b) => ({ data: new Uint8Array(a * b * 4) }),
        drawImage() {}, save() {}, restore() {}, beginPath() {}, arc() {},
        fill() {}, stroke() {}, moveTo() {}, lineTo() {}, closePath() {},
        fillText() {}, measureText: () => ({ width: 0 }),
        setTransform() {}, translate() {}, scale() {},
      });
    }
  }
});
const win = dom.window;

(async () => {
  await new Promise(resolve => setTimeout(resolve, 500));
  const source = n => `int main() { return ${n}; }`;
  const response = n => ({ ok: true, json: async () => ({ code: 0, asm: [
    { text: 'main:', source: { line: 1 } },
    { text: `li a0, ${n}`, source: { line: 1 } },
    { text: 'ret', source: { line: 1 } },
  ] }) });
  let pending = [];
  // Deliberately ignores abort: the generation check must protect the
  // state even when a response/body is already in flight.
  win.fetch = (_url, options) => new Promise((resolve, reject) => pending.push({ resolve, reject, signal: options.signal }));
  win.rvsimTest.setLanguageMode('c');
  win.rvsimTest.editor.value = source(1);
  const first = win.rvsimTest.assembleOnly();
  win.rvsimTest.editor.value = source(2);
  const second = win.rvsimTest.assembleOnly();
  assert.ok(pending[0].signal.aborted);
  pending[1].resolve(response(2));
  await second;
  const currentCode = win.rvsimTest.cProgram.generatedAsm;
  pending[0].resolve(response(1));
  assert.equal(await first, null);
  assert.equal(win.rvsimTest.cProgram.source, source(2));
  assert.equal(win.rvsimTest.cProgram.generatedAsm, currentCode);
  assert.equal(win.rvsimTest.program.assembled, true);

  // Editing away and back still invalidates the old request, even though
  // the final fingerprint matches again.
  pending = [];
  const edit = win.rvsimTest.assembleOnly();
  win.rvsimTest.editor.value = source(3);
  win.rvsimTest.editor.value = source(2);
  pending[0].resolve(response(2));
  assert.equal(await edit, null);
  assert.equal(win.rvsimTest.program.assembled, false);

  for (const [label, change] of [
    ['reset', () => win.rvsimTest.resetAll()],
    ['language', () => win.rvsimTest.setLanguageMode('asm')],
    ['settings', () => { win.rvsimTest.compilerConfig.opt = '-O2'; win.rvsimTest.invalidateCompiledProgram('Compiler settings'); }],
    ['layout', () => { win.rvsimTest.layout.stackBase += 16; }],
  ]) {
    win.rvsimTest.setLanguageMode('c');
    win.rvsimTest.editor.value = source(4);
    pending = [];
    const compile = win.rvsimTest.assembleOnly();
    change();
    const afterChange = win.rvsimTest.program.machineCode;
    pending[0].resolve(response(4));
    assert.equal(await compile, null, label + ' discards stale compile');
    assert.equal(win.rvsimTest.program.machineCode, afterChange, label + ' preserves current program');
  }

  // A stale failure must not clear a successful newer compilation.
  win.rvsimTest.setLanguageMode('c');
  win.rvsimTest.editor.value = source(5);
  pending = [];
  const failure = win.rvsimTest.assembleOnly(), success = win.rvsimTest.assembleOnly();
  pending[1].resolve(response(5)); await success;
  pending[0].reject(new Error('old network failure')); await failure;
  assert.equal(win.rvsimTest.program.assembled, true);
  assert.equal(win.rvsimTest.cProgram.source, source(5));
  console.log('PASS: superseded, edited, reset, language, settings, layout and failed C requests cannot overwrite newer state');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => {
  win.rvsimTest.editorState.cm?.destroy();
  dom.window.close();
});
