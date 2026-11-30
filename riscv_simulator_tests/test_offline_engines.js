// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Real browser regression: the CDN is unavailable, and the page lives
// below a path prefix, as on GitHub Pages. No private RTL is needed.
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
    const result = await page.evaluate(async () => {
      await window.rvsimTest.loadExample('dip_led');
      window.rvsimTest.setSimEngineMode('hdl');
      await window.rvsimTest.hdlLoadPrebuiltProcessor();
      window.rvsimTest.board.dip = 0x1234;
      const trace = await window.rvsimTest.hdlWithBusy(() => window.rvsimTest.hdlStartTrace(100));
      if (trace) window.rvsimTest.hdlSeek(trace.steps.length);
      if (!trace) throw new Error(document.querySelector('#console').textContent);
      const run = await window.rvsimTest.loadYosysEngine();
      const files = await run(['-p', 'read_verilog top.v; synth -top top; write_verilog out.v'],
        { 'top.v': 'module top(input a, b, output y); assign y = a & b; endmodule' },
        { stdout() {}, stderr() {} });
      return { steps: trace.steps.length, leds: window.rvsimTest.board.leds, worker: !!window.rvsimTest.hdlWorker, netlist: files['out.v'] };
    });
    assert.ok(result.steps > 0);
    assert.equal(result.leds, 0x34);
    assert.equal(result.worker, true, 'Icarus must run in the worker with an absolute local URL');
    assert.match(result.netlist, /module top/);
    console.log('PASS: real offline Icarus simulation and Yosys synthesis under /sim/, without CDN or private RTL');
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
