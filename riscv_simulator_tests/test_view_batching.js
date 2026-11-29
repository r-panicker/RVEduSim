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
    w.__CM6_DISABLE_CDN = true;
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
  win.batchViews(() => {
    win.setStatus('intermediate');
    win.afterViewLayout('one', () => { order.push('stale'); return () => {}; });
    win.batchViews(() => {
      win.setStatus('final status');
      win.afterViewLayout('one', () => {
        assert.match(doc.getElementById('statusBar').textContent, /final status/);
        order.push('read one'); return () => order.push('write one');
      });
      win.afterViewLayout('two', () => { order.push('read two'); return () => order.push('write two'); });
      win.afterViewFlush('done', () => order.push('done'));
      assert.deepEqual(order, []);
    });
  });
  assert.deepEqual(order, ['read one', 'read two', 'write one', 'write two', 'done']);
  assert.throws(() => win.batchViews(() => { win.setStatus('after failure'); throw Error('expected'); }), /expected/);
  assert.match(doc.getElementById('statusBar').textContent, /after failure/);

  win.clearLog();
  const revision = win.viewRev.console;
  for (let i=0;i<1000;i++) win.log('line ' + i);
  assert.equal(win.consoleLines.length, 1000);
  assert.equal(win.viewRev.console, revision, 'a burst does not render each line');
  assert.equal(doc.getElementById('console').children.length, 0);
  win.flushViews();
  assert.equal(win.viewRev.console, revision + 1);
  assert.equal(doc.getElementById('console').children.length, 1000);
  win.log('queued'); win.clearLog();
  await new Promise(r => setTimeout(r, 40));
  assert.equal(doc.getElementById('console').children.length, 0, 'Clear discards a pending render');
  win.log('new session');
  await new Promise(r => setTimeout(r, 40));
  assert.equal(doc.getElementById('console').textContent, 'new session');

  win.clearLog();
  for (let i=0;i<win.CONSOLE_LIMIT+20;i++) win.log('retained ' + i);
  win.flushViews();
  assert.equal(win.consoleLines.length, win.CONSOLE_LIMIT);
  assert.equal(win.consoleDropped, 20);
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
  assert.ok(content.endsWith('retained ' + (win.CONSOLE_LIMIT + 19)));
  win.clearLog();
  assert.equal(win.consoleDropped, 0);
  assert.equal(doc.querySelector('.console-notice'), null);

  win.memGo('data');
  const block = doc.querySelector('#memView .mem-hex-block');
  let reads = 0;
  block.getBoundingClientRect = () => { reads++; return { width: 120, top:0,bottom:0,left:0,right:120,height:20 }; };
  win.invalidateMemHexNatural();
  win.updateMemoryView();
  const initialReads = reads;
  assert.ok(initialReads > 0);
  win.updateMemoryView();
  assert.equal(reads, initialReads, 'ordinary updates reuse the natural width');
  win.setMemViewMode('bytes');
  assert.ok(reads > initialReads, 'byte/word mode invalidates the measurement');
  const beforeResize = reads;
  win.dispatchEvent(new win.Event('resize'));
  assert.ok(reads > beforeResize, 'viewport changes invalidate the measurement');
  console.log('PASS: nested/throwing view batches, read/write ordering, queued logs, retention/export, Clear and width cache invalidation');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => {
  win.editorState.cm?.destroy(); dom.window.close();
});
