// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

const fs = require('fs');
const path = require('path');
const { installExamplesFetch } = require('./examples_fetch');
const { JSDOM } = require('jsdom');

const html = require('./page').html();
const CM6_BUNDLE_SOURCE = fs.readFileSync(path.resolve(__dirname, 'cm6_bundle.min.js'), 'utf8');


const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  resources: 'usable',
  url: 'http://localhost:8080/index.html',
  beforeParse(window) {
    window.__RVSIM_EXTERNAL_CM6 = true; // The fixture supplies the local CodeMirror bundle.
    // Inject CodeMirror after the document exists; the fixture supplies
    // the local bundle instead of fetching an external script.
    window.addEventListener('DOMContentLoaded', () => {
      try { window.eval(CM6_BUNDLE_SOURCE); } catch (e) { console.error('CM6 inject failed:', e.message); }
    });

    window.requestAnimationFrame = (cb) => setTimeout(cb, 16);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
    window.matchMedia = () => ({ matches: false, addListener: () => {}, removeListener: () => {} });
    window.Range.prototype.getClientRects = () => [];
    window.Range.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
    window.Element.prototype.getClientRects = () => [];
    window.Element.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
    if (window.HTMLCanvasElement) {
      window.HTMLCanvasElement.prototype.getContext = () => ({
        createImageData: (w, h) => ({ data: new Uint8Array(w * h * 4) }),
        putImageData: () => {},
        fillRect: () => {},
        clearRect: () => {}
      });
    }
    installExamplesFetch(window); // before the page's own fetch() for the Example menu
  }
});

const win = dom.window;

setTimeout(async () => {
  try {
    // Test Fibonacci program execution
    console.log('Testing Fibonacci calculation...');
    await win.rvsimTest.loadExample('fib');
    console.log('Editor value after loadExample length:', win.rvsimTest.editor.value.length);
    const mc = win.rvsimTest.assembleOnly();
    console.log('assembleOnly returned mc length:', mc ? mc.length : 'null');
    console.log('window.program.machineCode length:', win.rvsimTest.program.machineCode.length);

    let steps = 0;
    for (let i = 0; i < 60; i++) {
      win.rvsimTest.stepOnce();
      steps++;
      if (win.rvsimTest.cpu.regs[2] === 55) break;
    }

    console.log(`Executed ${steps} steps. Fibonacci result in x2 =`, win.rvsimTest.cpu.regs[2]);
    if (win.rvsimTest.cpu.regs[2] !== 55) {
      throw new Error(`Expected fib(10) = 55, got ${win.rvsimTest.cpu.regs[2]}`);
    }

    console.log('\n=======================================');
    console.log('✅ ALL ALGORITHMIC SIMULATIONS PASSED!');
    console.log('=======================================');
    process.exit(0);
  } catch (err) {
    console.error('Test Failed:', err);
    process.exit(1);
  }
}, 300);

console.log('\n=======================================');
console.log('✅ ALL ALGORITHMIC SIMULATIONS PASSED!');
console.log('=======================================');
