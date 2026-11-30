// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Real browser regressions for action batching, scrolling, layout and logs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { buildPage } = require('../tools/page');
const ROOT = path.resolve(__dirname, '..');

(async () => {
  const built = buildPage({ testApi: true, minify: true });
  const assets = { '/sim/index.html': [built.html, 'text/html'], '/sim/app.js': [built.js, 'text/javascript'], '/sim/app.css': [built.css, 'text/css'] };
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://local').pathname;
    if (assets[name]) {
      res.writeHead(200, { 'Content-Type': assets[name][1] }); res.end(assets[name][0]); return;
    }
    const relative = name.replace(/^\/sim\//, '');
    const file = path.resolve(ROOT, relative);
    if (!/^(vendor|examples)\//.test(relative) || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404); res.end(); return;
    }
    const type = { '.js': 'text/javascript', '.wasm': 'application/wasm' }[path.extname(file)] || 'text/plain';
    res.writeHead(200, { 'Content-Type': type }); fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    const executablePath = process.env.CHROME_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
    browser = await chromium.launch(executablePath ? { executablePath } : { channel: process.env.CHROME_CHANNEL || 'chrome' });
    const page = await browser.newPage();
    await page.route('https://**/*', route => route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}/sim/index.html`);
    await page.waitForFunction(() => window.rvsimTest.editorState?.cm);
    // The assertions below use the real layout engine, not jsdom geometry.
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.evaluate(() => {
      window.rvsimTest.layout.codeSize = 0x10000;
      window.rvsimTest.editor.value = '.text\nj target\n' + 'addi x5, x5, 1\n'.repeat(500) + '\ntarget:\naddi x5, x5, 1\nhalt: j halt\n';
      window.rvsimTest.assembleOnly();
      for (const name of ['memory', 'registers', 'disassembly']) window.rvsimTest.setPanelVisible(name, true);
    });
    const current = () => page.evaluate(() => {
      const row = document.querySelector('#disassemblyDisplay .current-native');
      const body = row.closest('.panel-body');
      const r = row.getBoundingClientRect(), b = body.getBoundingClientRect();
      const header = document.querySelector('#disassemblyDisplay thead').getBoundingClientRect();
      return { pc: window.rvsimTest.cpu.pc, base: window.rvsimTest.layout.baseAddress, target: window.rvsimTest.program.labels.target, visible: r.top >= b.top + header.height - 2 && r.bottom <= b.bottom + 2 };
    });
    await page.click('#btnStep');
    let c = await current();
    assert.equal(c.pc, c.target); assert.ok(c.visible, 'jump target scrolls into view after the final DOM render');
    await page.click('#btnBack');
    c = await current();
    assert.equal(c.pc, c.base); assert.ok(c.visible, 'Back scrolls the restored PC into view');
    await page.focus('#memAddr');
    await page.evaluate(() => window.rvsimTest.stepOnce());
    assert.equal(await page.evaluate(() => document.activeElement.id), 'memAddr', 'view batch preserves input focus');
    await page.evaluate(() => window.rvsimTest.stepBack());

    const width = await page.evaluate(() => {
      window.rvsimTest.setMemViewMode('word');
      const before = window.rvsimTest.memHexNaturalW;
      for (let i=0;i<3;i++) window.rvsimTest.updateMemoryView();
      const stable = window.rvsimTest.memHexNaturalW;
      window.rvsimTest.setMemViewMode('bytes');
      const bytes = window.rvsimTest.memHexNaturalW;
      const block = document.querySelector('#memView .mem-hex-block');
      block.style.fontSize = '26px';
      document.fonts.dispatchEvent(new Event('loadingdone'));
      return { before, stable, bytes, enlarged: window.rvsimTest.memHexNaturalW };
    });
    assert.ok(width.before > 0); assert.equal(width.stable, width.before);
    assert.notEqual(width.bytes, width.before, 'mode change remeasures the natural width');
    assert.ok(width.enlarged > width.bytes, 'font loading invalidates cached geometry');
    await page.setViewportSize({ width: 412, height: 860 });
    await page.evaluate(() => window.rvsimTest.switchTab('memory'));
    assert.ok(await page.isVisible('#memAddr'));
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.evaluate(() => { window.rvsimTest.setMemViewMode('word'); window.rvsimTest.stepOnce(); });
    c = await current();
    assert.equal(c.pc, c.target); assert.ok(c.visible, 'layout and autoscroll survive mobile/desktop transitions');

    await page.evaluate(() => {
      const a = window.rvsimTest;
      window.__runRenderingArch = a.pipeline.arch;
      a.setJsArch('pipe');
      a.setRunPace('real'); a.setClkDivBits(20);
      a.toggleRunPause();
      a.editorState.cm.scrollDOM.scrollTop = 600;
    });
    await page.waitForTimeout(80);
    const runningScroll = await page.evaluate(() => window.rvsimTest.editorState.cm.scrollDOM.scrollTop);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.rvsimTest.run.running), true);
    assert.ok(await page.evaluate(() => window.rvsimTest.cpu.totalCycles > 0));
    assert.equal(await page.locator('.cm-execLine').count(), 0, 'Run hides the execution marker');
    assert.equal(await page.locator('.cm-pipe-stage').count(), 0, 'Run hides pipeline stage labels');
    assert.ok(Math.abs(await page.evaluate(() => window.rvsimTest.editorState.cm.scrollDOM.scrollTop) - runningScroll) < 2,
      'running snapshots preserve the reader\'s editor scroll position');
    await page.evaluate(() => window.rvsimTest.toggleRunPause());
    assert.equal(await page.locator('.cm-execLine').count(), 1, 'Pause restores the execution marker');
    assert.ok(await page.locator('.cm-pipe-stage').count() > 0, 'Pause restores the pipeline stage labels');
    assert.ok(await page.evaluate(() => window.rvsimTest.editorState.cm.scrollDOM.scrollTop) > runningScroll,
      'Pause brings the stopped instruction into view');
    await page.evaluate(() => { const a = window.rvsimTest; a.setRunPace('max'); a.setClkDivBits(5); a.setJsArch(window.__runRenderingArch); });

    await page.evaluate(() => window.rvsimTest.setPanelVisible('peripherals', true));
    const periphHeader = page.locator('.periph-title').first();
    const expanded = await periphHeader.getAttribute('aria-expanded');
    await periphHeader.focus();
    await periphHeader.press('Enter');
    assert.notEqual(await periphHeader.getAttribute('aria-expanded'), expanded);
    if ((await periphHeader.getAttribute('aria-expanded')) === 'false') await periphHeader.press('Space');
    const dip = page.locator('#dip0');
    const dipBefore = await dip.getAttribute('aria-checked');
    await dip.focus();
    await dip.press('Space');
    assert.notEqual(await dip.getAttribute('aria-checked'), dipBefore, 'DIP keyboard activation updates its state');

    const queued = await page.evaluate(() => {
      window.rvsimTest.clearLog(); for (let i=0;i<1000;i++) window.rvsimTest.log('browser line ' + i);
      return { model:window.rvsimTest.consoleLines.length, dom:document.querySelector('#console').children.length };
    });
    assert.equal(queued.model, 1000); assert.equal(queued.dom, 0);
    await page.waitForFunction(() => document.querySelector('#console').children.length === 1000);
    await page.evaluate(() => { window.rvsimTest.log('will be cleared'); window.rvsimTest.clearLog(); });
    await page.waitForTimeout(50);
    assert.equal(await page.locator('#console').textContent(), '');
    await page.evaluate(() => { for (let i=0;i<window.rvsimTest.CONSOLE_LIMIT;i++) window.rvsimTest.log('capacity ' + i); });
    await page.waitForFunction(() => document.querySelector('#console').children.length === window.rvsimTest.CONSOLE_LIMIT);
    await page.evaluate(() => { document.querySelector('#console').scrollTop = 0; window.rvsimTest.log('latest at capacity'); });
    await page.waitForFunction(() => document.querySelector('#console').lastElementChild.textContent === 'latest at capacity');
    const capped = await page.evaluate(() => {
      const el = document.querySelector('#console');
      return { count:el.children.length, dropped:window.rvsimTest.consoleDropped, atBottom:el.scrollTop + el.clientHeight >= el.scrollHeight - 2 };
    });
    assert.equal(capped.count, 5000); assert.equal(capped.dropped, 1);
    assert.ok(capped.atBottom, 'the console still follows output when retained count stays constant');
    assert.deepEqual(errors, []);
    console.log('PASS: paused execution/stage markers and editor scroll, Step/Back autoscroll, focus, font/layout invalidation and deferred/Clear logs');
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
