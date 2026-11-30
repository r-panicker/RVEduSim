// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Rendering boundaries, post-render geometry and bounded console output.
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
const doc = win.document;

(async () => {
  await new Promise(r => setTimeout(r, 500));
  const order = [];
  win.rvsimTest.batchViews(() => {
    win.rvsimTest.setStatus('intermediate');
    win.rvsimTest.afterViewLayout('one', () => { order.push('stale'); return () => {}; });
    win.rvsimTest.batchViews(() => {
      win.rvsimTest.setStatus('final status');
      win.rvsimTest.afterViewLayout('one', () => {
        assert.match(doc.getElementById('statusBar').textContent, /final status/);
        order.push('read one'); return () => order.push('write one');
      });
      win.rvsimTest.afterViewLayout('two', () => { order.push('read two'); return () => order.push('write two'); });
      win.rvsimTest.afterViewFlush('done', () => order.push('done'));
      assert.deepEqual(order, []);
    });
  });
  assert.deepEqual(order, ['read one', 'read two', 'write one', 'write two', 'done']);
  assert.throws(() => win.rvsimTest.batchViews(() => { win.rvsimTest.setStatus('after failure'); throw Error('expected'); }), /expected/);
  assert.match(doc.getElementById('statusBar').textContent, /after failure/);

  win.rvsimTest.clearLog();
  const revision = win.rvsimTest.viewRev.console;
  for (let i=0;i<1000;i++) win.rvsimTest.log('line ' + i);
  assert.equal(win.rvsimTest.consoleLines.length, 1000);
  assert.equal(win.rvsimTest.viewRev.console, revision, 'a burst does not render each line');
  assert.equal(doc.getElementById('console').children.length, 0);
  win.rvsimTest.flushViews();
  assert.equal(win.rvsimTest.viewRev.console, revision + 1);
  assert.equal(doc.getElementById('console').children.length, 1000);
  win.rvsimTest.log('queued'); win.rvsimTest.clearLog();
  await new Promise(r => setTimeout(r, 40));
  assert.equal(doc.getElementById('console').children.length, 0, 'Clear discards a pending render');
  win.rvsimTest.log('new session');
  await new Promise(r => setTimeout(r, 40));
  assert.equal(doc.getElementById('console').textContent, 'new session');

  win.rvsimTest.clearLog();
  for (let i=0;i<win.rvsimTest.CONSOLE_LIMIT+20;i++) win.rvsimTest.log('retained ' + i);
  win.rvsimTest.flushViews();
  assert.equal(win.rvsimTest.consoleLines.length, win.rvsimTest.CONSOLE_LIMIT);
  assert.equal(win.rvsimTest.consoleDropped, 20);
  assert.equal(doc.getElementById('console').children[0].textContent, 'retained 20');
  assert.match(doc.querySelector('.console-notice').textContent, /20 earlier messages discarded/);
  let blob, download;
  win.URL.createObjectURL = value => { blob = value; return 'blob:test'; };
  win.URL.revokeObjectURL = () => {};
  win.HTMLAnchorElement.prototype.click = function () { download = this.download; };
  doc.querySelector('.console-notice button').click();
  const content = await new Promise(resolve => {
    const reader = new win.FileReader(); reader.onload = () => resolve(reader.result); reader.readAsText(blob);
  });
  assert.equal(download, 'rvedusim-console.log');
  assert.match(content, /^20 earlier messages were discarded\.\nretained 20\n/);
  assert.ok(content.endsWith('retained ' + (win.rvsimTest.CONSOLE_LIMIT + 19)));
  win.rvsimTest.clearLog();
  assert.equal(win.rvsimTest.consoleDropped, 0);
  assert.equal(doc.querySelector('.console-notice'), null);

  win.rvsimTest.memGo('data');
  const block = doc.querySelector('#memView .mem-hex-block');
  let reads = 0;
  block.getBoundingClientRect = () => { reads++; return { width: 120, top:0,bottom:0,left:0,right:120,height:20 }; };
  win.rvsimTest.invalidateMemHexNatural();
  win.rvsimTest.updateMemoryView();
  const initialReads = reads;
  assert.ok(initialReads > 0);
  win.rvsimTest.updateMemoryView();
  assert.equal(reads, initialReads, 'ordinary updates reuse the natural width');
  win.rvsimTest.setMemViewMode('bytes');
  assert.ok(reads > initialReads, 'byte/word mode invalidates the measurement');
  const beforeResize = reads;
  win.dispatchEvent(new win.Event('resize'));
  assert.ok(reads > beforeResize, 'viewport changes invalidate the measurement');
  console.log('PASS: nested/throwing view batches, read/write ordering, queued logs, retention/export, Clear and width cache invalidation');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => {
  win.rvsimTest.editorState.cm?.destroy(); dom.window.close();
});
