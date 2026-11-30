// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Actual Icarus/WASM runs: first Step, rendering, input latency and cancellation.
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
    if (assets[name]) { res.writeHead(200, { 'Content-Type': assets[name][1] }); res.end(assets[name][0]); return; }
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
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://**/*', route => route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}/sim/index.html`);
    await page.waitForFunction(() => document.body.dataset.booted === '1');
    await page.evaluate(async () => {
      const a = window.rvsimTest;
      await a.loadExample('dip_led');
      a.setSimEngineMode('hdl');
      await a.hdlLoadPrebuiltProcessor();
      a.setHdlWaveTop(false);
      a.closeSettingsModal();
      if (!document.body.classList.contains('wave-open')) a.toggleWaveDock();
      a.stepOnce();
    });
    await page.waitForFunction(() => !window.rvsimTest.hdlActivity.running && window.rvsimTest.hdlRec.idx === 1);
    const first = await page.evaluate(() => {
      const a = window.rvsimTest, c = document.querySelector('#waveCanvas'), rect = c.getBoundingClientRect();
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const colors = new Set();
      for (let i = 0; i < data.length; i += 4 * 53) colors.add(data[i] + ',' + data[i+1] + ',' + data[i+2]);
      return { cycles: a.cpu.totalCycles, count: a.cpu.instructionCount, width: c.width, cssWidth: rect.width,
        dpr: devicePixelRatio, colors: colors.size, budget: a.hdlRec.trace.budget };
    });
    assert.equal(first.cycles, 1);
    assert.equal(first.count, 1);
    assert.equal(await page.locator('.cm-execLine').count(), 1, 'Step shows the paused instruction');
    assert.ok(first.budget <= 512, 'first Step records a small lookahead');
    assert.ok(first.width > 100 && Math.abs(first.width - first.cssWidth * first.dpr) < 2,
      'first draw measures the visible canvas rather than stretching a one-pixel bitmap');
    assert.ok(first.colors > 3, 'first waveform contains signals rather than a solid cursor color');
    await page.screenshot({ path: path.join(process.env.SHOT_DIR || '/tmp', 'rvedusim-hdl-first-step.png') });

    await page.evaluate(() => { const a = window.rvsimTest; a.resetAll(); a.run.statementStepping = true; a.stepOnce(); });
    await page.waitForFunction(() => !window.rvsimTest.hdlActivity.running && window.rvsimTest.hdlRec.idx === 2);
    await page.evaluate(() => window.rvsimTest.stepBack());
    assert.equal(await page.evaluate(() => window.rvsimTest.cpu.totalCycles), 0, 'Back undoes the complete first statement');
    await page.evaluate(() => {
      const a = window.rvsimTest;
      a.run.statementStepping = false;
      a.setClkDivBits(24); a.setRunPace('real'); a.setHdlCycles('4');
      window.__hdlRun = a.runHdlSimulation();
    });
    await page.waitForFunction(() => window.rvsimTest.hdlRec.trace?.budget === 4 && !!window.rvsimTest.hdlActivity.play);
    assert.equal(await page.evaluate(() => window.rvsimTest.hdlActivity.running), true,
      'recording the final chunk does not release ownership while its real-time playback is active');
    assert.equal(await page.locator('.cm-execLine').count(), 0, 'real-time HDL playback hides the editor marker');
    await page.evaluate(() => window.rvsimTest.toggleRunPause());
    await page.evaluate(() => window.__hdlRun);
    assert.equal(await page.locator('.cm-execLine').count(), 1, 'Pause restores the current instruction');

    await page.evaluate(() => {
      const a = window.rvsimTest;
      a.setRunPace('max'); a.setClkDivBits(5);
      a.setHdlCycles('50000');
      a.setDipSwitches(0xad);
      window.__hdlRun = a.runHdlSimulation();
    });
    await page.waitForFunction(() => window.rvsimTest.hdlActivity.chunked && window.rvsimTest.hdlRec.trace?.budget >= 1000);
    assert.equal(await page.locator('.cm-execLine').count(), 0, 'chunked Run leaves the editor marker hidden');
    const seeking = await page.evaluate(() => {
      const a = window.rvsimTest, cycle = a.hdlCurrentCycle(), idx = a.hdlRec.idx;
      return { accepted: a.waveGotoCycle('0'), before: cycle, after: a.hdlCurrentCycle(),
        idx, afterIdx: a.hdlRec.idx, disabled: document.querySelector('#waveCycleInput').disabled };
    });
    assert.equal(seeking.accepted, false);
    assert.equal(seeking.after, seeking.before);
    assert.equal(seeking.afterIdx, seeking.idx);
    assert.equal(seeking.disabled, true);
    await page.locator('#waveCanvas').click({ position: { x: 8, y: 28 } });
    assert.ok(await page.evaluate(c => window.rvsimTest.hdlCurrentCycle() >= c, seeking.before),
      'pointer clicks cannot rewind an active run');

    const changedAt = Date.now();
    await page.evaluate(() => window.rvsimTest.setDipSwitches(0x72));
    await page.waitForFunction(() => window.rvsimTest.getLedState() === 0x72 && !!window.rvsimTest.hdlActivity.chunked, null, { timeout: 3000 });
    const latency = Date.now() - changedAt;
    assert.equal(await page.evaluate(() => {
      const a = window.rvsimTest;
      return [...document.querySelectorAll('#regBody tr')].every((row, i) => {
        const hex = row.children[2].textContent;
        return hex === 'xxxxxxxx' || hex === (a.cpu.regs[i] >>> 0).toString(16).padStart(8, '0');
      });
    }), true, 'visible registers follow the same live state as the peripherals');
    await page.evaluate(() => window.rvsimTest.toggleRunPause());
    await page.evaluate(() => window.__hdlRun);
    await page.waitForFunction(() => !window.rvsimTest.hdlActivity.running);
    assert.equal(await page.locator('.cm-execLine').count(), 1, 'stopping chunked Run restores the marker');
    const stopped = await page.evaluate(() => ({ idx: window.rvsimTest.hdlRec.idx, cycle: window.rvsimTest.hdlCurrentCycle(), budget: window.rvsimTest.hdlRec.trace.budget }));
    assert.ok(stopped.budget < 50000, 'Pause cancels the in-flight chunk');

    await page.evaluate(() => {
      const a = window.rvsimTest;
      a.setDipSwitches(1); a.setDipSwitches(2); a.setDipSwitches(3);
      a.resetAll();
      a.stepOnce();
    });
    await page.waitForFunction(() => !window.rvsimTest.hdlActivity.running && window.rvsimTest.hdlRec.idx === 1);
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => window.rvsimTest.hdlRec.idx), 1,
      'cancelled input replays cannot restart themselves after Reset and Step');

    await page.evaluate(() => { window.__hdlRun = window.rvsimTest.runHdlSimulation(); });
    await page.waitForFunction(() => window.rvsimTest.hdlActivity.chunked && window.rvsimTest.hdlRec.trace?.budget > 1000);
    const resetAt = Date.now();
    await page.evaluate(() => window.rvsimTest.resetAll());
    await page.evaluate(() => window.__hdlRun);
    assert.ok(Date.now() - resetAt < 1500, 'Reset cancels the worker without waiting for the whole run');
    await page.waitForTimeout(150);
    assert.deepEqual(await page.evaluate(() => ({ trace: !!window.rvsimTest.hdlRec.trace,
      vcd: !!window.rvsimTest.hdlBuild.lastVcd, busy: window.rvsimTest.hdlActivity.running, cycles: window.rvsimTest.cpu.totalCycles })),
    { trace: false, vcd: false, busy: false, cycles: 0 });

    await page.evaluate(() => { const a = window.rvsimTest; a.setHdlWaveTop(true); a.stepOnce(); });
    await page.waitForFunction(() => !window.rvsimTest.hdlActivity.running && window.rvsimTest.hdlRec.idx === 1);
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.booted === '1');
    assert.deepEqual(await page.evaluate(() => ({ trace: !!window.rvsimTest.hdlRec.trace,
      vcd: !!window.rvsimTest.hdlBuild.lastVcd, cycles: window.rvsimTest.cpu.totalCycles, waveTop: window.rvsimTest.hdlConfig.waveTop })),
    { trace: false, vcd: false, cycles: 0, waveTop: true });
    assert.deepEqual(errors, []);
    console.log(`PASS: Icarus first Step/render, live seek lock, input response (${latency} ms), Pause/Reset and fresh reload with saved preferences`);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
