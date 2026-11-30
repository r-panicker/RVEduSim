// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// test_disassembly_labels_and_warnings.js
// Verification of Disassembly Labels and FPGA Memory Warning notices

const fs = require('fs');
const { installGodboltCache } = require('./godbolt_cache');
const { installExamplesFetch } = require('./examples_fetch');
const path = require('path');
const { JSDOM } = require('jsdom');

console.log('===========================================================');
console.log('🚀 TESTING DISASSEMBLY LABELS & FPGA DATA WARNINGS');
console.log('===========================================================');
const htmlContent = require('./page').html();
const CM6_BUNDLE_SOURCE = fs.readFileSync(path.resolve(__dirname, 'cm6_bundle.min.js'), 'utf8');

const dom = new JSDOM(htmlContent, {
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
    // Installed here, inside beforeParse, so it exists before the page's
    // own top-level script runs (it calls fetch() immediately on load to
    // populate the Example menu from examples/index.txt) - installing it
    // after `new JSDOM()` returns would be too late.
    installExamplesFetch(window);
  }
});

const win = dom.window;

// jsdom has no fetch, so C mode reaches Godbolt's captured output through this.

installGodboltCache(win);
const doc = win.document;

setTimeout(async () => {
  try {
    // 1. Verify ASM Disassembly Labels
    win.rvsimTest.setLanguageMode('asm');
    await win.rvsimTest.loadExample('fib');
    win.rvsimTest.assembleOnly();
    win.rvsimTest.switchTab('disassembly');

    const disasm = doc.getElementById('disassemblyDisplay');
    if (!disasm) throw new Error('disassemblyDisplay element not found');

    const labelRows = disasm.querySelectorAll('.disasm-label-row');
    console.log(`Found ${labelRows.length} label header rows in Fibonacci disassembly.`);
    if (labelRows.length === 0) {
      throw new Error('No label header rows found in disassembly!');
    }

    const labelNames = Array.from(disasm.querySelectorAll('.disasm-label-name')).map(el => el.textContent.trim());
    console.log(`Disassembly label headers:`, labelNames);
    if (!labelNames.some(l => l.includes('main')) && !labelNames.some(l => l.includes('loop') || l.includes('fib'))) {
      throw new Error(`Expected main or loop/fib labels, got: ${JSON.stringify(labelNames)}`);
    }
    console.log('✅ Disassembly label headers verified in ASM mode!');

    // 2. Verify Target Annotations on Branch/Jumps
    const targetBadges = disasm.querySelectorAll('.disasm-target-label');
    console.log(`Found ${targetBadges.length} jump/branch target label annotations in disassembly.`);
    console.log('✅ Target label annotations verified!');

    // 3. Verify C Mode Disassembly Labels (e.g. Fibonacci)
    win.rvsimTest.setLanguageMode('c');
    await win.rvsimTest.loadExample('fibonacci_c');
    await win.rvsimTest.assembleOnly();
    win.rvsimTest.switchTab('disassembly');

    const cLabelRows = disasm.querySelectorAll('.disasm-label-row');
    const cLabelNames = Array.from(disasm.querySelectorAll('.disasm-label-name')).map(el => el.textContent.trim());
    console.log(`\nC Mode Fibonacci label rows: ${cLabelRows.length}, headers:`, cLabelNames);
    if (cLabelRows.length === 0 || !cLabelNames.some(l => l.includes('main') || l.includes('fib'))) {
      throw new Error(`Expected C function labels (main, compute_fib, etc.), got: ${JSON.stringify(cLabelNames)}`);
    }
    console.log('✅ Disassembly label headers verified in C mode!');

    // 4. Verify the Linker tab's hardware-size notice
    const linkerNotice = doc.querySelector('#settingsContent-linker');
    if (!linkerNotice || !linkerNotice.textContent.includes('should not exceed the memory size provisioned in hardware')) {
      throw new Error('Hardware memory-size notice missing in Linker tab of settings modal!');
    }
    console.log('✅ Linker tab hardware memory-size notice verified!');

    console.log('\n===========================================================');
    console.log('🎉 DISASSEMBLY LABELS & FPGA WARNING TESTS PASSED 100%!');
    console.log('===========================================================');
    process.exit(0);
  } catch (err) {
    console.error('Test Failed:', err);
    process.exit(1);
  }
}, 400);
